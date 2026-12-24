import { describe, expect, test } from "vitest";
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
} from "../src/chain.ts";

const add = (payments: { amount: number }[]) => payments.reduce((sum, p) => sum + p.amount, 0);

test("a payment is counted once it is in a block", () => {
  let chain = pay(createChain(10), 5);
  expect(balance(chain)).toBe(0);
  chain = mine(chain);
  expect(balance(chain)).toBe(5);
  expect(chain.counted).toBe(5);
});

test("breaking off blocks gives their payments back, oldest first", () => {
  let chain = mine(pay(createChain(10), 1));
  chain = mine(pay(chain, 2));
  chain = pay(chain, 3);
  chain = breakOff(chain, chain.blocks.at(-2)!.id);
  expect(chain.waiting.map((p) => p.amount)).toEqual([1, 2, 3]);
  expect(chain.blocks).toHaveLength(10);
  expect(balance(chain)).toBe(0);
});

test("only the ledger that never looks back counts a payment twice", () => {
  let chain = mine(pay(createChain(10), 5));
  chain = mine(breakOff(chain, chain.blocks.at(-1)!.id));
  expect(balance(chain)).toBe(5);
  expect(chain.counted).toBe(10);
});

test("a final block stays", () => {
  const chain = createChain(10);
  const final = chain.blocks.at(-FINAL)!;
  expect(confirmations(chain, final.id)).toBe(FINAL);
  expect(breakOff(chain, final.id)).toBe(chain);
  expect(breakOff(chain, chain.blocks.at(-FINAL + 1)!.id).blocks).toHaveLength(10 - FINAL + 1);
});

test("a final block is still final after the blocks on top of it are gone", () => {
  let chain = createChain(10);
  const final = chain.blocks.at(-FINAL)!;
  chain = breakOff(chain, chain.blocks.at(-FINAL + 1)!.id);
  expect(confirmations(chain, final.id)).toBe(1);
  expect(breakOff(chain, final.id)).toBe(chain);
});

describe("two branches", () => {
  const amounts = (payments: { amount: number }[]) => payments.map((p) => p.amount);
  const ids = (blocks: { id: number }[]) => blocks.map((b) => b.id);
  /** Payments of 1, 2 and 3 in the newest block. The other miner has only heard of the 1. */
  const forked = () => fork(mine(pay(pay(pay(createChain(10), 1), 2), 3)), (p) => p.amount === 1);

  test("start equally long, and nothing changes for the shop", () => {
    const chain = forked();
    expect(chain.rival.map((b) => b.height)).toEqual([chain.blocks.at(-1)!.height]);
    expect(chain.rival[0]!.id).not.toBe(chain.blocks.at(-1)!.id);
    expect(amounts(chain.rival[0]!.payments)).toEqual([1]);
    expect(confirmations(chain, chain.rival[0]!.id)).toBe(0);
    expect(balance(chain)).toBe(6);
    expect(chain.waiting).toEqual([]);
  });

  test("the longer one becomes the chain, and only what it left out goes back to waiting", () => {
    const before = forked();
    const after = mineRival(before, () => false);
    expect(ids(after.blocks.slice(-2))).toEqual([before.rival[0]!.id, before.nextId]);
    expect(after.blocks).toHaveLength(before.blocks.length + 1);
    expect(balance(after)).toBe(1);
    expect(amounts(after.waiting)).toEqual([2, 3]);
    expect(after.counted).toBe(6 + 1);
    expect(ids(after.rival)).toEqual(ids(before.blocks.slice(-1)));
  });

  test("a payment that was still waiting leaves the line if the winning branch has it", () => {
    let chain = pay(forked(), 4);
    chain = mineRival(chain, (p) => p.amount === 4);
    expect(balance(chain)).toBe(5);
    expect(amounts(chain.waiting)).toEqual([2, 3]);
  });

  test("the lead can change back", () => {
    const before = forked();
    let chain = mineRival(before);
    expect(chain.rival).toHaveLength(1);
    chain = mineRival(chain); // Equally long again: the current chain stays.
    expect(chain.blocks.at(-2)!.id).toBe(before.rival[0]!.id);
    chain = mineRival(chain);
    expect(chain.blocks.at(-3)!.id).toBe(before.blocks.at(-1)!.id);
    expect(balance(chain)).toBe(6);
  });

  test("the shorter one is thrown away when it is two blocks behind", () => {
    let chain = mine(forked());
    expect(chain.rival).toHaveLength(1);
    chain = mine(chain);
    expect(chain.rival).toEqual([]);
    expect(balance(chain)).toBe(6);
    expect(mineRival(chain)).toBe(chain);
  });

  test("a race can't go on past a final block", () => {
    let chain = forked();
    const first = [chain.blocks.at(-1)!.id, chain.rival[0]!.id];
    let blocks = 1;
    while (chain.rival.length) {
      chain = mineRival(mine(chain));
      expect(++blocks).toBeLessThanOrEqual(FINAL);
    }
    expect(blocks).toBe(FINAL);
    expect(first.filter((id) => isFinal(chain, id))).toHaveLength(1);
  });

  test("breaking the chain above the fork lets the other branch take over", () => {
    const before = mine(forked());
    const same = breakOff(before, before.blocks.at(-1)!.id);
    expect(ids(same.rival)).toEqual(ids(before.rival));
    expect(balance(same)).toBe(6);

    const after = breakOff(before, before.blocks.at(-2)!.id);
    expect(after.blocks.at(-1)!.id).toBe(before.rival[0]!.id);
    expect(after.rival).toEqual([]);
    expect(amounts(after.waiting)).toEqual([2, 3]);
  });

  test("breaking the chain below the fork takes both branches off", () => {
    const before = forked();
    const after = breakOff(before, before.blocks.at(-2)!.id);
    expect(ids(after.blocks)).toEqual(ids(before.blocks.slice(0, -2)));
    expect(after.rival).toEqual([]);
    expect(amounts(after.waiting)).toEqual([1, 2, 3]);
  });

  test("breaking the other branch changes nothing for the shop", () => {
    const before = forked();
    const after = breakOff(before, before.rival[0]!.id);
    expect(after).toEqual({ ...before, rival: [] });
  });

  test("there is no fork in place of a final block, and never a third branch", () => {
    let chain = createChain(10);
    chain = breakOff(chain, chain.blocks.at(-FINAL + 1)!.id);
    expect(fork(chain)).toBe(chain);
    chain = forked();
    expect(fork(chain)).toBe(chain);
  });
});

test("no payment is ever lost or duplicated, whatever happens", () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let races = 0;
  for (let run = 0; run < 50; run++) {
    let chain: Chain = createChain(12);
    let paid = 0;
    for (let i = 0; i < 300; i++) {
      const what = random(8);
      const final = chain.blocks.filter((b) => isFinal(chain, b.id)).at(-1)!.id;
      if (what < 2) {
        const amount = 1 + random(9);
        chain = pay(chain, amount);
        paid += amount;
      } else if (what < 4) chain = mine(chain);
      else if (what < 5) {
        const all = [...chain.blocks, ...chain.rival];
        chain = breakOff(chain, all.at(-1 - random(all.length))!.id);
      } else if (what < 6) chain = fork(chain, () => random(3) > 0);
      else chain = mineRival(chain, () => random(3) > 0);

      expect(balance(chain) + add(chain.waiting)).toBe(paid);
      expect(chain.counted).toBeGreaterThanOrEqual(balance(chain));
      const heights = chain.blocks.map((b) => b.height);
      expect(heights).toEqual(heights.map((_, k) => heights[0]! + k));

      const known = [...chain.blocks.flatMap((b) => b.payments), ...chain.waiting].map((p) => p.id);
      expect(new Set(known).size).toBe(known.length);
      expect(isFinal(chain, final) && confirmations(chain, final) > 0).toBe(true);
      if (chain.rival.length) {
        races++;
        const copies = chain.rival.flatMap((b) => b.payments.map((p) => p.id));
        expect(new Set(copies).size).toBe(copies.length);
        expect(known).toEqual(expect.arrayContaining(copies));
        expect(chain.rival.map((b) => b.height)).toEqual(chain.rival.map((_, k) => chain.rival[0]!.height + k));
        expect(heights).toContain(chain.rival[0]!.height - 1);
        expect(chain.rival.at(-1)!.height).toBeLessThanOrEqual(heights.at(-1)!);
      }
    }
  }
  expect(races).toBeGreaterThan(1000);
});
