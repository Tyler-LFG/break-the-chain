/** The blockchain, with no physics and no pixels. Every function returns a new chain. */

export type Payment = { id: number; amount: number; yours: boolean };
export type Block = { id: number; height: number; payments: Payment[] };
export type Chain = {
  /** Oldest first. Very old blocks are dropped, and their total moves to `settled`. */
  blocks: Block[];
  waiting: Payment[];
  /** Height of the newest final block. It only ever goes up: what is final stays final. */
  final: number;
  settled: number;
  /** What a ledger ends up with if it adds every payment it sees and never looks back. */
  counted: number;
  nextId: number;
};

export const BLOCK_SIZE = 3;
/** A block that once had this many confirmations can never be pulled off. */
export const FINAL = 7;
const KEEP = 30;

const total = (payments: Payment[]) => payments.reduce((sum, p) => sum + p.amount, 0);

export function createChain(length: number, height = 1200): Chain {
  const blocks = Array.from({ length }, (_, i) => ({ id: i + 1, height: height + i, payments: [] }));
  return { blocks, waiting: [], final: height + length - FINAL, settled: 0, counted: 0, nextId: length + 1 };
}

/** 1 for the newest block. 0 if the block isn't on the chain. */
export function confirmations(chain: Chain, blockId: number): number {
  const index = chain.blocks.findIndex((b) => b.id === blockId);
  return index < 0 ? 0 : chain.blocks.length - index;
}

export const isFinal = (chain: Chain, blockId: number) =>
  (chain.blocks.find((b) => b.id === blockId)?.height ?? Infinity) <= chain.final;

/** The right way: add up the blocks that are there now. */
export const balance = (chain: Chain) => chain.settled + chain.blocks.reduce((sum, b) => sum + total(b.payments), 0);

export function pay(chain: Chain, amount: number, yours = false): Chain {
  const payment = { id: chain.nextId, amount, yours };
  return { ...chain, waiting: [...chain.waiting, payment], nextId: chain.nextId + 1 };
}

export function mine(chain: Chain): Chain {
  const payments = chain.waiting.slice(0, BLOCK_SIZE);
  const height = chain.blocks.at(-1)!.height + 1;
  const blocks = [...chain.blocks, { id: chain.nextId, height, payments }];
  const old = blocks.splice(0, Math.max(0, blocks.length - KEEP));
  return {
    blocks,
    waiting: chain.waiting.slice(BLOCK_SIZE),
    final: Math.max(chain.final, height - FINAL + 1),
    settled: chain.settled + old.reduce((sum, b) => sum + total(b.payments), 0),
    counted: chain.counted + total(payments),
    nextId: chain.nextId + 1,
  };
}

/** Removes a block and everything after it. The payments go back to waiting, ahead of newer ones. */
export function breakOff(chain: Chain, blockId: number): Chain {
  const depth = confirmations(chain, blockId);
  if (depth === 0 || isFinal(chain, blockId)) return chain;
  const kept = chain.blocks.slice(0, -depth);
  const lost = chain.blocks.slice(-depth);
  return { ...chain, blocks: kept, waiting: [...lost.flatMap((b) => b.payments), ...chain.waiting] };
}
