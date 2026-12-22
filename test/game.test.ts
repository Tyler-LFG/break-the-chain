import { expect, test } from "vitest";
import { FINAL } from "../src/chain.ts";
import { Game } from "../src/game.ts";

function start() {
  let seed = 5;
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
