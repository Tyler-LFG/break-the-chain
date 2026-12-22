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
