import { expect, test } from "vitest";
import { FINAL, balance, breakOff, confirmations, createChain, mine, pay, type Chain } from "../src/chain.ts";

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

test("no payment is ever lost or duplicated, whatever happens", () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 50; run++) {
    let chain: Chain = createChain(12);
    let paid = 0;
    for (let i = 0; i < 300; i++) {
      const what = random(5);
      if (what < 2) {
        const amount = 1 + random(9);
        chain = pay(chain, amount);
        paid += amount;
      } else if (what < 4) chain = mine(chain);
      else chain = breakOff(chain, chain.blocks.at(-1 - random(chain.blocks.length))!.id);

      expect(balance(chain) + add(chain.waiting)).toBe(paid);
      expect(chain.counted).toBeGreaterThanOrEqual(balance(chain));
      const heights = chain.blocks.map((b) => b.height);
      expect(heights).toEqual(heights.map((_, k) => heights[0]! + k));
    }
  }
});
