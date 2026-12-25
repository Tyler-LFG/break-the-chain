import { describe, expect, test } from "vitest";
import { GAP, HEIGHT, PITCH, World, pullNeeded, setLink, type Body } from "../src/physics.ts";

function hang(blocks = 14) {
  const world = new World();
  world.sway = false;
  world.place(500, 600, 900);
  world.fill(Array.from({ length: blocks }, (_, i) => i));
  world.chain.forEach((b, i) => setLink(b, blocks - i, blocks - i > 6));
  const snapped: Body[][] = [];
  world.onSnap = (pieces) => snapped.push(pieces);
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) world.step(1 / 60);
  };
  run(1);
  return { world, snapped, run };
}

/** Pulls straight down, slowly, and returns the distance at which something gave way. */
function pullDown(confirmations: number, limit: number): number | null {
  const { world, snapped } = hang();
  const body = world.chain.at(-confirmations)!;
  world.hold(body, 0.5, body.top.x, body.top.y + HEIGHT / 2);
  const start = world.grab!.y;
  for (let pull = 0; pull < limit; pull += 1.5) {
    world.grab!.y = start + pull;
    world.step(1 / 60);
    if (snapped.length) {
      expect(snapped[0]).toHaveLength(confirmations);
      return pull;
    }
  }
  return null;
}

test("hangs still, with the blocks evenly spaced", () => {
  const { world } = hang();
  world.chain.forEach((b, i) => {
    expect(b.bottom.y - b.top.y).toBeCloseTo(HEIGHT, 0);
    expect(b.top.x).toBeCloseTo(500, 1);
    if (i) expect(Math.abs(b.top.y - world.chain[i - 1]!.top.y - PITCH)).toBeLessThan(14);
  });
});

describe("pulling", () => {
  test("the deeper the block, the further you have to pull", () => {
    const pulls = [1, 2, 3, 4, 5, 6].map((c) => pullDown(c, 700));
    expect(pulls).not.toContain(null);
    for (let i = 1; i < pulls.length; i++) expect(pulls[i]!).toBeGreaterThan(pulls[i - 1]!);
    // The pointer travels a bit more than the nominal pull, because the links stretch too.
    expect(pulls[0]!).toBeGreaterThan(pullNeeded(1) * 0.8);
    expect(pulls[0]!).toBeLessThan(pullNeeded(1) * 2);
  });

  test("a final block doesn't come off, however far you pull", () => {
    expect(pullDown(7, 2000)).toBeNull();
  });

  test("letting go before it breaks changes nothing", () => {
    const { world, snapped, run } = hang();
    const body = world.chain.at(-3)!;
    world.hold(body, 0.5, body.top.x, body.top.y);
    world.grab!.y += 60;
    run(0.5);
    world.grab = null;
    run(2);
    expect(snapped).toEqual([]);
    expect(world.chain).toHaveLength(14);
  });

  test("a piece stays in your hand until you let go, then falls away", () => {
    const { world, snapped, run } = hang();
    const body = world.chain.at(-2)!;
    world.hold(body, 0.5, body.top.x, body.top.y);
    world.grab!.y += 260;
    run(0.6);
    expect(snapped).toHaveLength(1);
    expect(world.loose).toHaveLength(1);
    run(2);
    expect(world.loose).toHaveLength(1);
    world.grab = null;
    run(2);
    expect(world.loose).toHaveLength(0);
  });
});

test("a new block is reeled in without breaking anything", () => {
  const { world, snapped, run } = hang();
  world.add(99, 760, 660);
  run(2.5);
  expect(snapped).toEqual([]);
  const [above, last] = world.chain.slice(-2) as [Body, Body];
  expect(last.id).toBe(99);
  expect(last.top.y - above.bottom.y).toBeLessThan(GAP + 14);
  expect(last.bottom.y).toBeGreaterThan(580);
  expect(last.bottom.y).toBeLessThan(660);
});

test("stays finite when shaken as hard as a hand can", () => {
  const { world, run } = hang();
  world.chain.forEach((b) => setLink(b, 1, true));
  const body = world.chain.at(-2)!;
  world.hold(body, 0.2, body.top.x, body.top.y);
  for (let i = 0; i < 600; i++) {
    world.grab!.x = 500 + (i % 2 ? 900 : -900);
    world.grab!.y = 300 + (i % 3) * 400;
    world.step(1 / 30);
  }
  world.grab = null;
  run(6);
  for (const b of world.chain) {
    expect(Number.isFinite(b.top.x + b.bottom.y)).toBe(true);
    expect(Math.abs(b.bottom.x - 500)).toBeLessThan(120);
  }
});

describe("two branches", () => {
  /** Hangs `rivals` blocks next to the newest `own` ones. */
  function forked(own = 2, rivals = 2) {
    const hung = hang();
    const { world, run } = hung;
    world.addRival(100, 700, 700);
    for (let i = 1; i < own; i++) world.add(50 + i, 500, 750);
    for (let i = 1; i < rivals; i++) world.addRival(100 + i, 700, 800);
    const relink = () => {
      world.chain.forEach((b, i) => setLink(b, world.chain.length - i, world.chain.length - i > 6));
      world.rival.forEach((b, i) => setLink(b, world.rival.length - i, false));
    };
    relink();
    run(8);
    return hung;
  }

  test("hang side by side, and the block they share stays in the middle", () => {
    for (const [own, rivals] of [[1, 1], [2, 1], [3, 2]] as const) {
      const { world, snapped } = forked(own, rivals);
      expect(snapped).toEqual([]);
      expect(world.rival).toHaveLength(rivals);
      expect(Math.abs(world.parent!.bottom.x - 500)).toBeLessThan(12);
      for (const b of world.chain.slice(-own)) expect(Math.abs(b.bottom.x - 397)).toBeLessThan(20);
      for (const b of world.rival) expect(Math.abs(b.bottom.x - 603)).toBeLessThan(20);
      for (const b of [...world.chain, ...world.rival]) expect(b.bottom.y - b.top.y).toBeGreaterThan(HEIGHT * 0.99);
      // The new end of the chain is where the old one was.
      expect(Math.abs(world.chain.at(-1)!.bottom.y - 600)).toBeLessThan(25);
    }
  });

  test("either one can be pulled off, and the deeper block takes a longer pull", () => {
    for (const branch of ["chain", "rival"] as const) {
      const pulls = [1, 2].map((depth) => {
        const { world, snapped } = forked();
        const body = world[branch].at(-depth)!;
        const kept = branch === "chain" ? world.rival : world.chain;
        const others = kept.length;
        world.hold(body, 0.5, (body.top.x + body.bottom.x) / 2, (body.top.y + body.bottom.y) / 2);
        const from = world.grab!.y;
        for (let pull = 0; pull < 500; pull += 1.5) {
          world.grab!.y = from + pull;
          world.step(1 / 60);
          if (!snapped.length) continue;
          expect(snapped[0]).toHaveLength(depth);
          expect(kept).toHaveLength(others);
          return pull;
        }
        return Infinity;
      });
      expect(pulls[0]!).toBeGreaterThan(pullNeeded(1) * 0.6);
      expect(pulls[1]!).toBeGreaterThan(pulls[0]!);
      expect(pulls[1]!).toBeLessThan(500);
    }
  });

  test("taking hold of a branch doesn't break it", () => {
    const { world, snapped, run } = forked(3, 3);
    for (const body of [...world.rival, ...world.chain.slice(-3)]) {
      world.hold(body, 0.5, (body.top.x + body.bottom.x) / 2, (body.top.y + body.bottom.y) / 2);
      run(1);
      world.grab = null;
      run(1);
    }
    expect(snapped).toEqual([]);
  });

  test("a branch in your hand goes where you move it, even across the other one", () => {
    const { world, run } = forked(1, 1);
    const body = world.rival[0]!;
    world.hold(body, 0.5, (body.top.x + body.bottom.x) / 2, (body.top.y + body.bottom.y) / 2);
    world.grab!.x = 500;
    run(1);
    expect(Math.abs((body.top.x + body.bottom.x) / 2 - 500)).toBeLessThan(15);
    // It doesn't push the rest of the chain out of the way.
    expect(Math.abs(world.parent!.bottom.x - 500)).toBeLessThan(30);
  });

  test("breaking the block they share drops both", () => {
    const { world } = forked();
    world.cut(world.parent!);
    expect(world.rival).toEqual([]);
    expect(world.parent).toBeNull();
    expect(world.loose.map((piece) => piece.length).sort()).toEqual([2, 3]);
  });

  test("when they change places nothing jumps, and the one left over straightens out", () => {
    const { world, run } = forked(1, 2);
    const places = () => new Map([...world.chain, ...world.rival].map((b) => [b.id, { ...b.top }]));
    const before = places();
    const [own, rival] = [world.chain.slice(-1), [...world.rival]];
    world.swap();
    expect(world.chain.slice(-2)).toEqual(rival);
    expect(world.rival).toEqual(own);
    expect(places()).toEqual(before);
    run(2);
    expect(world.chain.at(-1)!.bottom.x).toBeGreaterThan(580);

    world.dropRival();
    run(8);
    for (const b of world.chain) expect(Math.abs(b.bottom.x - 500)).toBeLessThan(5);
    expect(world.loose).toEqual([]);
  });

  test("stay finite when shaken", () => {
    const { world, run } = forked();
    for (const b of [...world.chain, ...world.rival]) setLink(b, 1, true);
    const body = world.rival.at(-1)!;
    world.hold(body, 0.2, body.top.x, body.top.y);
    for (let i = 0; i < 600; i++) {
      world.grab!.x = 500 + (i % 2 ? 900 : -900);
      world.grab!.y = 300 + (i % 3) * 400;
      world.step(1 / 30);
    }
    world.grab = null;
    run(6);
    for (const b of [...world.chain, ...world.rival]) expect(Math.abs(b.bottom.x - 500)).toBeLessThan(200);
  });
});
