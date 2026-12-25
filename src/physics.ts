/**
 * A hanging chain of blocks. Each block is two points joined by a rod, and each link is a stiff spring.
 * The solver is XPBD with many small steps, which has one property that matters here: every constraint
 * reports the force it needed, so a link can break when that force passes its strength.
 */

export const HEIGHT = 62;
export const GAP = 26;
export const PITCH = HEIGHT + GAP;

const GRAVITY = 2400;
const SUBSTEPS = 12;
const HAND = 900; // stiffness of the pull between the pointer and a block
const LINK = 5000; // stiffness of the newest link. Older ones are thicker
const WEIGHT = 2 * GRAVITY;
const BEND = 260; // how much the chain resists folding over itself
const APART = 3600; // how firmly two branches are kept side by side
const FORK_GAP = 60; // the links of a fork hang lower, to leave room to spread out
const CAP = 18; // blocks simulated. Older ones are off the top of the screen.

type Point = { x: number; y: number; px: number; py: number; vx: number; vy: number };
export type Body = {
  id: number;
  top: Point;
  bottom: Point;
  /** Rest length of the link above. It starts long and shortens, which reels a new block in. */
  rest: number;
  /** Force in the link above, smoothed, and the force that breaks it. */
  tension: number;
  strength: number;
  stiffness: number;
};
type Grab = { body: Body; along: number; dx: number; dy: number; x: number; y: number };

/** How far the pointer has to pull, in pixels, to break the link above a block with this many confirmations. */
export const pullNeeded = (confirmations: number) => 30 + 15 * confirmations + 6 * confirmations ** 2;
export const strengthOf = (confirmations: number) => WEIGHT * confirmations + HAND * pullNeeded(confirmations);

/** Links get thicker with every confirmation. A final one doesn't break at all. */
export function setLink(body: Body, confirmations: number, final: boolean) {
  body.strength = final ? Infinity : strengthOf(confirmations);
  body.stiffness = final ? 80 * LINK : LINK * confirmations;
}

const point = (x: number, y: number): Point => ({ x, y, px: x, py: y, vx: 0, vy: 0 });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function reeledIn(id: number, x: number, y: number, above: Body): Body {
  return {
    id,
    top: point(x, y - HEIGHT / 2),
    bottom: point(x, y + HEIGHT / 2),
    rest: Math.hypot(x - above.bottom.x, y - HEIGHT / 2 - above.bottom.y),
    tension: 0,
    strength: Infinity,
    stiffness: LINK,
  };
}

/** Moves two points towards `rest` apart, and returns the force that took. */
function hold(a: Point | null, b: Point, ax: number, ay: number, rest: number, stiffness: number, h: number): number {
  const dx = b.x - ax;
  const dy = b.y - ay;
  const d = Math.hypot(dx, dy) || 1e-6;
  const push = (rest - d) / ((a ? 2 : 1) + 1 / (stiffness * h * h));
  if (a) {
    a.x -= (dx / d) * push;
    a.y -= (dy / d) * push;
  }
  b.x += (dx / d) * push;
  b.y += (dy / d) * push;
  return -push / (h * h);
}

export class World {
  chain: Body[] = [];
  /** Pieces that came off. They fall, unless one is still in your hand. */
  loose: Body[][] = [];
  /** The second branch. It hangs from `parent`, a block on the chain, and is empty when there is no fork. */
  rival: Body[] = [];
  parent: Body | null = null;
  /** Which side the second branch is on: 1 is right, -1 is left. The chain's own branch takes the other. */
  side = 1;
  /** How far each branch moves out from the middle. */
  spread = 103;
  anchor = { x: 0, y: 0 };
  end = { x: 0, y: 0 };
  floor = 0;
  sway = true;
  grab: Grab | null = null;
  onSnap: (pieces: Body[]) => void = () => {};
  #time = 0;

  place(x: number, y: number, floor: number) {
    const dx = x - this.end.x;
    const dy = y - this.end.y;
    this.end = { x, y };
    this.floor = floor;
    this.anchor.x += dx;
    this.anchor.y += dy;
    for (const p of this.#points()) {
      p.x += dx;
      p.y += dy;
    }
  }

  /** Hangs up a whole chain at once, at rest. */
  fill(ids: number[]) {
    const shown = ids.slice(-CAP);
    this.anchor = { x: this.end.x, y: this.end.y - shown.length * PITCH };
    this.chain = shown.map((id, i) => {
      const y = this.anchor.y + GAP + i * PITCH;
      return { id, top: point(this.end.x, y), bottom: point(this.end.x, y + HEIGHT), rest: GAP, tension: 0, strength: Infinity, stiffness: 80 * LINK };
    });
  }

  /** Adds a block below the last one. It appears at (x, y) and is reeled in. */
  add(id: number, x: number, y: number) {
    const last = this.chain.at(-1)!;
    this.chain.push(reeledIn(id, x, y, last));
    if (this.chain.length > CAP) {
      const old = this.chain.shift()!;
      this.anchor = { x: old.bottom.x, y: old.bottom.y };
    }
  }

  /** Adds a block to the second branch. The first one starts the fork, next to the newest block. */
  addRival(id: number, x: number, y: number) {
    if (!this.rival.length) this.parent = this.chain.at(-2)!;
    this.rival.push(reeledIn(id, x, y, this.rival.at(-1) ?? this.parent!));
  }

  /** The second branch is now the chain, and what was the chain there is now the second branch. */
  swap() {
    if (!this.parent) return;
    const old = this.chain.splice(this.chain.indexOf(this.parent) + 1);
    this.chain.push(...this.rival);
    this.rival = old;
    this.side = -this.side;
    if (!old.length) this.parent = null;
  }

  /** Lets go of the second branch. */
  dropRival() {
    if (this.rival.length) this.loose.push(this.rival);
    this.rival = [];
    this.parent = null;
  }

  /** Takes a block off, with everything that hangs from it. */
  cut(body: Body): Body[] {
    const strand = this.rival.includes(body) ? this.rival : this.chain;
    const pieces = strand.splice(strand.indexOf(body));
    body.tension = 0;
    this.loose.push(pieces);
    if (!this.rival.length || !this.chain.includes(this.parent!)) this.dropRival();
    return pieces;
  }

  /** From a block up to the top: every link that carries its weight. */
  above(body: Body): Body[] {
    const onRival = this.rival.indexOf(body);
    if (onRival < 0) return this.chain.slice(0, this.chain.indexOf(body) + 1).reverse();
    return [...this.rival.slice(0, onRival + 1).reverse(), ...this.above(this.parent!)];
  }

  bodyAt(x: number, y: number, halfWidth: number, slop: number): { body: Body; along: number } | null {
    for (const body of [...this.loose.flat(), ...this.chain, ...this.rival]) {
      const ux = (body.bottom.x - body.top.x) / HEIGHT;
      const uy = (body.bottom.y - body.top.y) / HEIGHT;
      const rx = x - body.top.x;
      const ry = y - body.top.y;
      const down = rx * ux + ry * uy;
      const across = rx * uy - ry * ux;
      if (down > -slop && down < HEIGHT + slop && Math.abs(across) < halfWidth + slop) {
        return { body, along: Math.min(1, Math.max(0, down / HEIGHT)) };
      }
    }
    return null;
  }

  hold(body: Body, along: number, x: number, y: number) {
    // Remember where on the block you took hold of it, so that it doesn't jump to the pointer.
    const dx = x - mix(body.top.x, body.bottom.x, along);
    const dy = y - mix(body.top.y, body.bottom.y, along);
    this.grab = { body, along, dx, dy, x, y };
  }

  step(dt: number) {
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    this.anchor.x += (this.end.x - this.anchor.x) * ease(4);
    this.anchor.y += (this.end.y - this.chain.length * PITCH - (this.parent ? FORK_GAP - GAP : 0) - this.anchor.y) * ease(4);
    const spreading = [this.#ownBranch()[0], this.rival[0]];
    const forked = Math.hypot(this.spread, FORK_GAP);
    for (const body of [...this.chain, ...this.rival]) {
      body.rest += ((spreading.includes(body) ? forked : GAP) - body.rest) * ease(6);
    }

    const h = dt / SUBSTEPS;
    for (let i = 0; i < SUBSTEPS; i++) this.#substep(h);
    this.loose = this.loose.filter((piece) => piece.some((b) => Math.min(b.top.y, b.bottom.y) < this.floor + 80));
  }

  #substep(h: number) {
    this.#time += h;
    const wind = this.sway ? 52 * Math.sin(this.#time * 0.9) + 30 * Math.sin(this.#time * 2.3) : 0;
    const drag = Math.exp(-h * (this.sway ? 2.4 : 9));
    for (const p of this.#points()) {
      p.vx = (p.vx + wind * h) * drag;
      p.vy = (p.vy + GRAVITY * h) * drag;
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx * h;
      p.y += p.vy * h;
    }

    for (const strand of this.#strands()) {
      strand.forEach((body, i) => {
        const over = strand[i - 1] ?? (strand === this.rival ? this.parent : null);
        const above = over?.bottom ?? null;
        const from = above ?? (strand === this.chain ? this.anchor : null);
        if (from) {
          const length = Math.hypot(body.top.x - from.x, body.top.y - from.y);
          let force = 0;
          if (length > body.rest) force = hold(above, body.top, from.x, from.y, body.rest, body.stiffness, h);
          else if (length < GAP * 0.5) hold(above, body.top, from.x, from.y, GAP * 0.5, Infinity, h);
          body.tension += (force - body.tension) * (1 - Math.exp(-h / 0.04));
        }
        hold(body.top, body.bottom, body.top.x, body.top.y, HEIGHT, Infinity, h);

        // Keep the far ends of two neighbours apart, so that a whipping chain doesn't end up in a heap.
        const before = over?.top;
        const straight = 2 * HEIGHT + GAP;
        if (before && Math.hypot(body.bottom.x - before.x, body.bottom.y - before.y) < straight * 0.94) {
          hold(before, body.bottom, before.x, before.y, straight, BEND, h);
        }
      });
    }

    this.#spread(h);

    const g = this.grab;
    if (g) {
      const { top, bottom } = g.body;
      const wa = 1 - g.along;
      const wb = g.along;
      const give = wa * wa + wb * wb + 1 / (HAND * h * h);
      const pullX = (g.x - g.dx - mix(top.x, bottom.x, wb)) / give;
      const pullY = (g.y - g.dy - mix(top.y, bottom.y, wb)) / give;
      top.x += wa * pullX;
      top.y += wa * pullY;
      bottom.x += wb * pullX;
      bottom.y += wb * pullY;
    }

    const steady = g ? Math.exp(-h * 14) : 1;
    for (const p of this.#points()) {
      p.vx = (p.x - p.px) / h;
      p.vy = (p.y - p.py) / h;
    }
    if (g) {
      for (const p of [g.body.top, g.body.bottom]) {
        p.vx *= steady;
        p.vy *= steady;
      }
      this.#snap(g.body);
    }
  }

  /** The part of the chain that the second branch competes with. */
  #ownBranch() {
    return this.parent ? this.chain.slice(this.chain.indexOf(this.parent) + 1) : [];
  }

  /**
   * Pushes the two branches to either side of the block they grow from. That block is pushed back just as hard, so
   * the fork doesn't drag the whole chain sideways. The push is where the link is, at the top of each branch, so
   * the blocks still hang upright. A branch in your hand goes where you pull it.
   */
  #spread(h: number) {
    if (!this.parent) return;
    const from = this.parent.bottom;
    for (const [branch, side] of [[this.#ownBranch(), -this.side], [this.rival, this.side]] as const) {
      const first = branch[0]?.top;
      if (!first || (this.grab && branch.includes(this.grab.body))) continue;
      const push = (from.x + side * this.spread - first.x) / (2 + 1 / (APART * h * h));
      first.x += push;
      from.x -= push;
    }
  }

  #strands = () => [this.chain, this.rival, ...this.loose];

  /** Links only break while you pull. Otherwise a block that swings hard could fall off by itself. */
  #snap(held: Body) {
    if (!this.chain.includes(held) && !this.rival.includes(held)) return;
    for (const body of this.above(held)) {
      if (body === this.chain[0] || body.tension <= body.strength) continue;
      const pieces = this.cut(body);
      // The rest jumps up when the weight is gone. Take the edge off that.
      for (const { top, bottom } of this.chain) for (const p of [top, bottom]) p.vy *= 0.35;
      this.onSnap(pieces);
      return;
    }
  }

  *#points() {
    for (const strand of this.#strands()) {
      for (const body of strand) {
        yield body.top;
        yield body.bottom;
      }
    }
  }
}
