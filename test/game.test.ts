import { describe, expect, test } from "vitest";
import { FINAL } from "../src/chain.ts";
import { BLOCK_WIDTH, Game } from "../src/game.ts";

function start(seed = 5) {
  const game = new Game(() => (seed = (seed * 48271) % 2147483647) / 2147483647);
  game.layout(1300, 800);
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) game.advance(1 / 60);
  };
  const hanging = () => game.world.chain.map((b) => b.id);
  const onChain = () => game.chain.blocks.slice(-game.world.chain.length).map((b) => b.id);
  return { game, run, hanging, onChain };
}

test("the blocks on screen are always the blocks on the chain", () => {
  const { game, run, hanging, onChain } = start();
  for (let i = 0; i < 25; i++) {
    run(0.2 + (i % 5) * 0.6);
    game.breakOff(1 + (i % 6));
    expect(hanging()).toEqual(onChain());
    expect(game.world.chain.length).toBeGreaterThan(0);
  }
});

test("a longer branch replaces what came off", () => {
  const { game, run } = start();
  run(1);
  const height = game.chain.blocks.at(-1)!.height;
  game.breakOff(3);
  expect(game.chain.blocks.at(-1)!.height).toBe(height - 3);
  run(2.5);
  expect(game.chain.blocks.at(-1)!.height).toBeGreaterThan(height);
});

test("the two ledgers agree until something breaks", () => {
  const { game, run } = start();
  run(8);
  expect(game.view.counted).toBe(game.view.balance);
  const before = game.view.balance;
  game.breakOff(4);
  expect(game.view.balance).toBeLessThan(before);
  run(6);
  expect(game.view.balance).toBeGreaterThanOrEqual(before);
  expect(game.view.counted).toBeGreaterThan(game.view.balance);
});

test("your payment waits, gets confirmed, can be knocked out, and ends up final", () => {
  const { game, run } = start();
  game.sendPayment();
  expect(game.view.yours.state).toBe("waiting");
  run(6);
  expect(game.view.yours.state).toBe("mined");
  game.breakOff(FINAL);
  expect(game.view.yours.state).toBe("waiting");
  run(30);
  expect(game.view.yours.state).toBe("final");
});

test("coins settle into their blocks", () => {
  const { game, run } = start();
  run(5);
  const newest = game.world.chain.at(-1)!;
  for (const p of game.chain.blocks.at(-1)!.payments) {
    const coin = game.coins.get(p.id)!;
    expect(Math.hypot(coin.x - newest.top.x, coin.y - newest.top.y)).toBeLessThan(400);
  }
  for (const block of game.chain.blocks.slice(-6, -2)) {
    for (const p of block.payments) expect(game.coins.get(p.id)!.docked).toBe(true);
  }
});

describe("two branches", () => {
  test("the screen follows both, whatever happens to them", () => {
    let races = 0;
    let takeovers = 0;
    let gaveUp = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { game, run, hanging, onChain } = start(seed);
      let dice = seed * 7919;
      const roll = (n: number) => (dice = (dice * 48271) % 2147483647) % n;
      for (let i = 0; i < 40; i++) {
        const { blocks, rival } = game.chain;
        const what = roll(8);
        if (what < 3) game.fork();
        else if (what === 3) game.breakOff(1 + roll(4));
        else if (what === 4) game.sendPayment();
        else run(roll(30) / 10);
        if (!rival.length && game.chain.rival.length) races++;
        if (rival.some((b) => game.chain.blocks.includes(b))) takeovers++;
        else if (rival.length && !game.chain.rival.length && game.chain.blocks.includes(blocks.at(-1)!)) gaveUp++;

        expect(hanging()).toEqual(onChain());
        expect(game.world.rival.map((b) => b.id)).toEqual(game.chain.rival.map((b) => b.id));
        const from = game.chain.rival[0]?.height;
        const parent = game.chain.blocks.find((b) => b.height + 1 === from);
        expect(game.world.parent?.id).toBe(parent?.id);
        const payments = [...game.chain.waiting, ...game.chain.blocks.flatMap((b) => b.payments)];
        for (const p of payments) expect(game.coins.has(p.id)).toBe(true);
      }
    }
    expect(races).toBeGreaterThan(20);
    expect(takeovers).toBeGreaterThan(5);
    expect(gaveUp).toBeGreaterThan(5);
  });

  test("a race ends by itself, either branch can win, and the losing one falls", () => {
    let takeovers = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { game, run } = start(seed);
      run(1);
      game.fork();
      expect(game.world.rival).toHaveLength(1);
      run(60);
      expect(game.world.rival).toEqual([]);
      expect(game.world.loose).toEqual([]);
      if (game.view.deepest) takeovers++;
    }
    expect(takeovers).toBeGreaterThan(0);
    expect(takeovers).toBeLessThan(20);
  });

  test("pulling off the chain's own branch hands the chain to the other one at once", () => {
    const { game, run } = start();
    game.fork();
    const [other] = game.chain.rival;
    const height = game.chain.blocks.at(-1)!.height;
    game.breakOff(1);
    expect(game.chain.blocks.at(-1)).toEqual(other);
    expect(game.chain.blocks.at(-1)!.height).toBe(height);
    expect(game.view.news).toMatchObject({ what: "pulled", blocks: 1, next: "other" });
    // Nothing is missing, so the next block takes its usual time.
    run(2);
    expect(game.chain.blocks.at(-1)!.height).toBe(height);
  });

  test("blocks that were still on their way don't come once the other branch has taken over", () => {
    const { game, run } = start();
    game.breakOff(3);
    run(0.3);
    game.fork();
    game.breakOff(1);
    const height = game.chain.blocks.at(-1)!.height;
    run(2);
    expect(game.chain.blocks.at(-1)!.height).toBe(height);
  });

  test("the page is told how the race stands, and how it ended", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const { game, run } = start(seed);
      expect(game.view).toMatchObject({ lead: null, canFork: true, news: null });
      game.fork();
      expect(game.view).toMatchObject({ lead: 0, canFork: false, news: { id: 1, what: "forked" } });
      for (let i = 0; i < 600 && game.view.lead !== null; i++) {
        const { news, deepest } = game.view;
        run(0.1);
        expect([null, 0, 1]).toContain(game.view.lead);
        if (game.view.news === news) continue;
        expect(game.view.news!.id).toBe(news!.id + 1);
        seen.add(game.view.news!.what);
        if (game.view.news!.what === "overtaken") expect(game.view.deepest).toBe(Math.max(deepest, game.view.news!.blocks));
      }
      expect(game.view).toMatchObject({ lead: null, canFork: true, news: { what: "ended" } });
    }
    expect([...seen].sort()).toEqual(["ended", "overtaken"]);
  });

  test("a pull says what comes next", () => {
    const { game } = start();
    game.breakOff(2);
    expect(game.view.news).toMatchObject({ what: "pulled", blocks: 2, next: "longer" });

    const race = start(3);
    race.game.fork();
    for (let i = 0; i < 600 && race.game.chain.blocks.at(-2)!.height < race.game.chain.rival[0]!.height; i++) race.run(0.1);
    expect(race.game.view.lead).toBe(1);
    race.game.breakOff(1);
    expect(race.game.view).toMatchObject({ lead: 0, news: { what: "pulled", blocks: 1, next: "race" } });
  });

  test("there is nothing to fork when only final blocks are left", () => {
    const { game, run } = start();
    game.breakOff(FINAL);
    expect(game.view.canFork).toBe(false);
    game.fork();
    expect(game.chain.rival).toEqual([]);
    run(1.5);
    expect(game.view.canFork).toBe(true);
  });

  test("both branches fit next to each other on a narrow screen", () => {
    const { game, run } = start();
    game.layout(460, 590);
    game.world.sway = false;
    game.fork();
    run(1.5);
    const xs = [game.world.chain, game.world.rival].map((b) => b.at(-1)!.bottom.x).sort((a, b) => a - b);
    expect(xs[0]! - BLOCK_WIDTH / 2).toBeGreaterThan(0);
    expect(xs[1]! - xs[0]!).toBeGreaterThan(BLOCK_WIDTH);
    expect(xs[1]! + BLOCK_WIDTH / 2).toBeLessThan(460);
  });

  test("pulling off the other branch costs the shop nothing", () => {
    const { game } = start();
    game.fork();
    const { balance, counted } = game.view;
    const body = game.world.rival[0]!;
    game.world.cut(body);
    game.world.onSnap([body]);
    expect(game.chain.rival).toEqual([]);
    expect(game.view).toMatchObject({ balance, counted, deepest: 0, lead: null, canFork: true, news: { what: "pulledOther", blocks: 1 } });
  });
});
