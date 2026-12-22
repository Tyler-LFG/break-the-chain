import {
  FINAL,
  balance,
  breakOff,
  confirmations,
  createChain,
  isFinal,
  mine,
  pay,
  type Chain,
} from "./chain.ts";
import { HEIGHT, PITCH, World, setLink, type Body } from "./physics.ts";

export const BLOCK_WIDTH = 196;
const SECONDS_PER_BLOCK = 2.8;
const STEP = 1 / 60;

/** A payment on screen: a coin that follows its place in a block or in the waiting line. */
export type Coin = { x: number; y: number; vx: number; vy: number; free: number; docked: boolean };
export type Sound = "attach" | "snap" | "coin";

/** What the page around the canvas needs to know. A new object only when something changed. */
export type View = {
  balance: number;
  counted: number;
  /** Most blocks pulled off at once. */
  deepest: number;
  yours: { state: "none" | "waiting" | "mined" | "final"; confirmations: number };
  /** Counts up with every break, so that a repeat of the same break is still announced. */
  breaks: number;
  lastBreak: number;
};

/** Ties the chain, the physics and the clock together. Knows nothing about React or the canvas. */
export class Game {
  chain: Chain = createChain(22);
  world = new World();
  coins = new Map<number, Coin>();
  view: View = {
    balance: 0,
    counted: 0,
    deepest: 0,
    yours: { state: "none", confirmations: 0 },
    breaks: 0,
    lastBreak: 0,
  };
  pool = { x: 0, y: 0 };
  onSound: (sound: Sound) => void = () => {};
  #listeners = new Set<() => void>();
  #random: () => number;
  #sinceBlock = 0;
  #sincePayment = 0;
  #rush: number[] = [];
  #carry = 0;
  #yours: number | null = null;

  constructor(random: () => number = Math.random) {
    this.#random = random;
    // Start with some money already on the chain, so that there is something to lose.
    for (let i = 0; i < 9; i++) {
      this.chain = pay(this.chain, this.#amount());
      if (i % 2) this.chain = pay(this.chain, this.#amount());
      this.chain = mine(this.chain);
    }
    this.world.onSnap = (pieces) => this.#snapped(pieces);
  }

  layout(width: number, height: number) {
    const wide = width >= 900;
    const x = wide ? width * 0.68 : width / 2;
    const y = wide ? height * 0.7 : height * 0.68;
    const first = this.world.chain.length === 0;
    this.world.place(x, y, height);
    this.pool = wide ? { x: x + BLOCK_WIDTH / 2 + 95, y: y + 40 } : { x: width / 2, y: height - 38 };
    if (first) {
      this.world.fill(this.chain.blocks.map((b) => b.id));
      this.#relink();
      this.#moveCoins(1);
      this.#publish();
    }
  }

  // ---------------------------------------------------------------- what you can do

  sendPayment() {
    if (this.view.yours.state === "waiting" || this.view.yours.state === "mined") return;
    this.chain = pay(this.chain, 5, true);
    this.#yours = this.chain.nextId - 1;
    this.#dropCoin(this.#yours);
    this.onSound("coin");
    this.#publish();
  }

  /** Does with a button what a pull does by hand: takes off up to `most` blocks. */
  breakOff(most: number) {
    const loose = this.chain.blocks.filter((b) => !isFinal(this.chain, b.id));
    const block = loose.at(-Math.min(most, loose.length));
    if (!block) return;
    const index = this.world.chain.findIndex((b) => b.id === block.id);
    const pieces = this.world.chain.splice(index);
    for (const p of [pieces[0]!.top, pieces[0]!.bottom]) p.vx += 240;
    this.world.loose.push(pieces);
    this.#snapped(pieces);
  }

  grab(x: number, y: number, slop: number) {
    const hit = this.world.bodyAt(x, y, BLOCK_WIDTH / 2, slop);
    if (hit) this.world.hold(hit.body, hit.along, x, y);
    return hit !== null;
  }
  drag(x: number, y: number) {
    if (this.world.grab) Object.assign(this.world.grab, { x, y });
  }
  release() {
    this.world.grab = null;
  }

  /** The block under the pointer or in your hand: how deep it is, and how close its link is to breaking. */
  strain(body: Body): { confirmations: number; final: boolean; amount: number } {
    const index = this.world.chain.indexOf(body);
    let amount = 0;
    for (let i = index; i > 0; i--) amount = Math.max(amount, this.world.chain[i]!.tension / this.world.chain[i]!.strength);
    return { confirmations: confirmations(this.chain, body.id), final: isFinal(this.chain, body.id), amount };
  }

  // ---------------------------------------------------------------- time passing

  advance(seconds: number) {
    this.#carry = Math.min(this.#carry + seconds, 0.1);
    while (this.#carry >= STEP) {
      this.#carry -= STEP;
      this.#tick();
    }
  }

  #tick() {
    this.world.step(STEP);
    this.#moveCoins(STEP);

    // The network waits politely while you are pulling.
    const pulling = this.world.grab && this.world.chain.includes(this.world.grab.body);
    if (pulling) return;

    if (this.#rush.length) {
      this.#rush[0]! -= STEP;
      if (this.#rush[0]! <= 0) {
        this.#rush.shift();
        this.#newBlock();
      }
    } else if ((this.#sinceBlock += STEP) > SECONDS_PER_BLOCK) this.#newBlock();

    if ((this.#sincePayment += STEP) > 1.7 && this.chain.waiting.length < 6) {
      this.#sincePayment = this.#random() * 0.8;
      this.chain = pay(this.chain, this.#amount());
      this.#dropCoin(this.chain.nextId - 1);
    }
  }

  #newBlock() {
    this.#sinceBlock = 0;
    this.chain = mine(this.chain);
    const block = this.chain.blocks.at(-1)!;
    const last = this.world.chain.at(-1)!.bottom;
    const fromSide = this.pool.x > last.x + 40;
    this.world.add(block.id, last.x + (fromSide ? 190 : 0), last.y + (fromSide ? 90 : PITCH + 60));
    for (const p of block.payments) this.coins.get(p.id)!.docked = false;
    this.#relink();
    this.onSound("attach");
    this.#publish();
  }

  #snapped(pieces: Body[]) {
    const lost = pieces.length;
    this.chain = breakOff(this.chain, pieces[0]!.id);
    for (const p of this.chain.waiting) {
      const coin = this.coins.get(p.id);
      if (!coin?.docked) continue;
      Object.assign(coin, { docked: false, free: 0.45, vx: (this.#random() - 0.35) * 700, vy: -350 - this.#random() * 350 });
    }
    // The branch that wins is longer than the one it replaces, and it already exists. So it arrives quickly.
    this.#rush = [0.9, ...Array<number>(lost).fill(0.34)];
    this.#sinceBlock = 0;
    this.#relink();
    this.view = {
      ...this.view,
      deepest: Math.max(this.view.deepest, lost),
      breaks: this.view.breaks + 1,
      lastBreak: lost,
    };
    this.onSound("snap");
    this.#publish();
  }

  #relink() {
    for (const body of this.world.chain) {
      setLink(body, Math.min(FINAL, confirmations(this.chain, body.id)), isFinal(this.chain, body.id));
    }
  }

  // ---------------------------------------------------------------- coins

  #dropCoin(id: number) {
    this.coins.set(id, { x: this.pool.x + 60, y: this.world.floor + 40, vx: -40, vy: -500, free: 0, docked: false });
  }

  #moveCoins(dt: number) {
    const seen = new Set<number>();
    const move = (id: number, x: number, y: number, inBlock: boolean) => {
      seen.add(id);
      const coin = this.coins.get(id);
      if (!coin) {
        this.coins.set(id, { x, y, vx: 0, vy: 0, free: 0, docked: inBlock });
        return;
      }
      if (coin.docked && inBlock) {
        coin.x = x;
        coin.y = y;
        return;
      }
      if (coin.free > 0) {
        coin.free -= dt;
        coin.vy += 1500 * dt;
      } else {
        const pull = inBlock ? 420 : 110;
        const drag = 2 * Math.sqrt(pull) * 0.75;
        coin.vx += ((x - coin.x) * pull - coin.vx * drag) * dt;
        coin.vy += ((y - coin.y) * pull - coin.vy * drag) * dt;
        if (inBlock && Math.hypot(x - coin.x, y - coin.y) < 5) coin.docked = true;
      }
      coin.x += coin.vx * dt;
      coin.y += coin.vy * dt;
    };

    const bodies = new Map(this.world.chain.map((b) => [b.id, b]));
    for (const block of this.chain.blocks) {
      const body = bodies.get(block.id);
      if (!body) continue;
      block.payments.forEach((p, i) => {
        const at = coinPlace(body, i, block.payments.length);
        move(p.id, at.x, at.y, true);
      });
    }
    this.chain.waiting.forEach((p, i) => {
      move(p.id, this.pool.x + ((i % 3) - 1) * 36, this.pool.y - Math.floor(i / 3) * 36, false);
    });
    for (const id of this.coins.keys()) if (!seen.has(id)) this.coins.delete(id);
  }

  // ---------------------------------------------------------------- telling the page

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  getView = () => this.view;

  #publish() {
    const id = this.#yours;
    const block = this.chain.blocks.find((b) => b.payments.some((p) => p.id === id));
    const state =
      id === null ? "none"
      : this.chain.waiting.some((p) => p.id === id) ? "waiting"
      : !block || isFinal(this.chain, block.id) ? "final"
      : "mined";
    this.view = {
      ...this.view,
      balance: balance(this.chain),
      counted: this.chain.counted,
      yours: { state, confirmations: block ? confirmations(this.chain, block.id) : 0 },
    };
    for (const listener of this.#listeners) listener();
  }

  #amount = () => 1 + Math.floor(this.#random() * 9);
}

/** Where the nth coin of a block sits, following the block as it swings. */
export function coinPlace(body: Body, index: number, count: number) {
  const across = BLOCK_WIDTH / 2 - 24 - (count - 1 - index) * 34;
  const ux = (body.bottom.x - body.top.x) / HEIGHT;
  const uy = (body.bottom.y - body.top.y) / HEIGHT;
  return {
    x: (body.top.x + body.bottom.x) / 2 + uy * across,
    y: (body.top.y + body.bottom.y) / 2 - ux * across,
  };
}
