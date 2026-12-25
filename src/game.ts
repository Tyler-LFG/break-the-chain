import {
  FINAL,
  balance,
  breakOff,
  confirmations,
  createChain,
  fork,
  isFinal,
  mine,
  mineRival,
  pay,
  type Chain,
} from "./chain.ts";
import { HEIGHT, PITCH, World, setLink, type Body } from "./physics.ts";

export const BLOCK_WIDTH = 196;
const SECONDS_PER_BLOCK = 2.8;
const STEP = 1 / 60;
/** How likely a miner is to know about a payment while there are two branches. */
const HEARD = 0.6;

/** A payment on screen: a coin that follows its place in a block or in the waiting line. */
export type Coin = { x: number; y: number; vx: number; vy: number; free: number; docked: boolean };
export type Sound = "attach" | "snap" | "coin";

/** The last thing that happened to the blocks, for people who can't see it. */
export type News = {
  /** Counts up, so that the same thing happening twice is still announced twice. */
  id: number;
  /**
   * `pulled` and `pulledOther` were done by hand, on the chain or on the second branch. `overtaken` means that the
   * second branch got longer by itself, and `ended` that it was thrown away.
   */
  what: "pulled" | "pulledOther" | "forked" | "overtaken" | "ended";
  blocks: number;
  /** What replaces the blocks that were pulled off the chain. */
  next: "longer" | "other" | "race";
};

/** What the page around the canvas needs to know. A new object only when something changed. */
export type View = {
  balance: number;
  counted: number;
  /** Most blocks the chain has lost at once. */
  deepest: number;
  yours: { state: "none" | "waiting" | "mined" | "final"; confirmations: number };
  /** How many blocks the chain is ahead of the second branch, or null when there is no second branch. */
  lead: number | null;
  canFork: boolean;
  news: News | null;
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
    lead: null,
    canFork: true,
    news: null,
  };
  pool = { x: 0, y: 0 };
  /** Space for words on either side, measured from the middle of the chain. */
  room = { left: 0, right: 0 };
  onSound: (sound: Sound) => void = () => {};
  #listeners = new Set<() => void>();
  #poolY = 0;
  #random: () => number;
  #sinceBlock = 0;
  #sincePayment = 0;
  #rush: number[] = [];
  #carry = 0;
  #wide = true;
  #yours: number | null = null;

  constructor(random: () => number = Math.random) {
    this.#random = random;
    // Start with some money already on the chain, so that there is something to lose.
    for (let i = 0; i < 9; i++) {
      this.chain = pay(this.chain, this.#amount());
      if (i % 2) this.chain = pay(this.chain, this.#amount());
      this.chain = mine(this.chain);
    }
    this.world.onSnap = (pieces) => this.#snapped(pieces[0]!);
  }

  layout(width: number, height: number) {
    const wide = width >= 900;
    const x = wide ? width * 0.68 : width / 2;
    const y = wide ? height * 0.7 : height * 0.68;
    const first = this.world.chain.length === 0;
    this.world.place(x, y, height);
    this.world.spread = Math.min(103, (width - BLOCK_WIDTH) / 2 - 4);
    this.pool = wide ? { x: x + BLOCK_WIDTH / 2 + 95, y: y + 40 } : { x: width / 2, y: height - 38 };
    // On a wide screen the panel is on the left. These are its measurements from the style sheet.
    const panel = Math.min(56, width * 0.035) + Math.min(432, width * 0.4);
    this.room = { left: x - (wide ? panel : 8), right: width - x - 8 };
    this.#poolY = this.pool.y;
    this.#wide = wide;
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
    const body = this.world.chain.find((b) => b.id === block.id)!;
    this.world.cut(body);
    for (const p of [body.top, body.bottom]) p.vx += 240;
    this.#snapped(body);
  }

  /** Someone else finds a block at the same height as the newest one. From then on two branches compete. */
  fork() {
    const next = fork(this.chain, this.#heard);
    if (next === this.chain) return;
    this.#sinceBlock = 0;
    this.#hangUp(this.chain.nextId, true);
    this.#become(next);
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
    const amount = Math.max(0, ...this.world.above(body).slice(0, -1).map((b) => b.tension / b.strength));
    return { confirmations: this.depth(body), final: isFinal(this.chain, body.id), amount };
  }

  /** Confirmations, counted on the branch the block is on. */
  depth(body: Body) {
    const index = this.world.rival.indexOf(body);
    return index < 0 ? confirmations(this.chain, body.id) : this.world.rival.length - index;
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
    // Two branches need the room next to the chain, so the waiting line moves down a little.
    const poolY = this.#poolY + (this.#wide && this.world.parent ? 62 : 0);
    this.pool.y += (poolY - this.pool.y) * (1 - Math.exp(-STEP * 5));

    // The network waits politely while you are pulling.
    const held = this.world.grab?.body;
    if (held && (this.world.chain.includes(held) || this.world.rival.includes(held))) return;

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
    const onRival = this.chain.rival.length > 0 && this.#random() < 0.5;
    this.#hangUp(this.chain.nextId, onRival);
    this.#become(onRival ? mineRival(this.chain, this.#heard) : mine(this.chain));
  }

  /** Puts a new block on screen, at the end of one of the branches. */
  #hangUp(id: number, onRival: boolean) {
    const { chain, rival, parent } = this.world;
    const last = (onRival ? (rival.at(-1) ?? parent ?? chain.at(-2)!) : chain.at(-1)!).bottom;
    const fromSide = this.pool.x > last.x + 40;
    const x = last.x + (fromSide ? 190 : 0);
    const y = last.y + (fromSide ? 90 : PITCH + 60);
    if (onRival) this.world.addRival(id, x, y);
    else this.world.add(id, x, y);
    this.onSound("attach");
  }

  /** `body` has just come off, with everything below it. */
  #snapped(body: Body) {
    const before = this.chain;
    const next = breakOff(before, body.id);
    const newest = next.blocks.at(-1)!.id;
    if (before.rival.some((b) => b.id === newest)) this.#rush = [];
    else if (before.blocks.some((b) => b.id === body.id)) {
      // The branch that wins is longer than the one it replaces, and it already exists. So it arrives quickly.
      this.#rush = [0.9, ...Array<number>(before.blocks.length - next.blocks.length).fill(0.34)];
    }
    this.#sinceBlock = 0;
    this.onSound("snap");
    this.#become(next, true);
  }

  /** Moves on to the next state of the chain, and makes the blocks and coins on screen follow. */
  #become(next: Chain, byHand = false) {
    const before = this.chain;
    this.chain = next;
    if (this.world.rival.some((b) => b.id === next.blocks.at(-1)!.id)) this.world.swap();
    if (!next.rival.length) this.world.dropRival();
    this.#relink();

    const had = new Set(before.blocks.map((b) => b.id));
    for (const block of next.blocks) {
      if (!had.has(block.id)) for (const p of block.payments) this.coins.get(p.id)!.docked = false;
    }
    for (const p of next.waiting) {
      const coin = this.coins.get(p.id);
      if (!coin?.docked) continue;
      Object.assign(coin, { docked: false, free: 0.45, vx: (this.#random() - 0.35) * 700, vy: -350 - this.#random() * 350 });
    }

    // Blocks below the first one were dropped for being old, not lost.
    const has = new Set(next.blocks.map((b) => b.id));
    const lost = before.blocks.filter((b) => b.height >= next.blocks[0]!.height && !has.has(b.id)).length;
    if (lost) this.view = { ...this.view, deepest: Math.max(this.view.deepest, lost) };
    const tookOver = before.rival.some((b) => b.id === next.blocks.at(-1)!.id);
    const after = tookOver ? "other" : next.rival.length ? "race" : "longer";
    if (byHand && lost) this.#tell("pulled", lost, after);
    else if (byHand) this.#tell("pulledOther", before.rival.length - next.rival.length);
    else if (lost) this.#tell("overtaken", lost);
    else if (next.rival.length && !before.rival.length) this.#tell("forked");
    else if (before.rival.length && !next.rival.length) this.#tell("ended", before.rival.length);
    this.#publish();
  }

  #tell(what: News["what"], blocks = 0, next: News["next"] = "longer") {
    this.view = { ...this.view, news: { id: (this.view.news?.id ?? 0) + 1, what, blocks, next } };
  }

  #relink() {
    for (const body of this.world.chain) {
      setLink(body, Math.min(FINAL, confirmations(this.chain, body.id)), isFinal(this.chain, body.id));
    }
    for (const body of this.world.rival) setLink(body, Math.min(FINAL, this.depth(body)), false);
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
    const { blocks, rival } = this.chain;
    const newest = blocks.at(-1)!;
    this.view = {
      ...this.view,
      lead: rival.length ? newest.height - rival.at(-1)!.height : null,
      canFork: !rival.length && !isFinal(this.chain, newest.id),
      balance: balance(this.chain),
      counted: this.chain.counted,
      yours: { state, confirmations: block ? confirmations(this.chain, block.id) : 0 },
    };
    for (const listener of this.#listeners) listener();
  }

  #heard = () => this.#random() < HEARD;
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
