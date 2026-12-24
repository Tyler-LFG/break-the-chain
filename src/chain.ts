/** The blockchain, with no physics and no pixels. Every function returns a new chain. */

export type Payment = { id: number; amount: number; yours: boolean };
export type Block = { id: number; height: number; payments: Payment[] };
export type Chain = {
  /** Oldest first. Very old blocks are dropped, and their total moves to `settled`. */
  blocks: Block[];
  /**
   * A second branch, oldest first, or empty. It grows from the block just below its first one. Its payments are
   * only a copy: each of them is also in `blocks` or in `waiting`, and that is where it counts.
   */
  rival: Block[];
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
/** A branch this many blocks behind the other is thrown away. */
export const GIVE_UP = 2;
const KEEP = 30;

const total = (payments: Payment[]) => payments.reduce((sum, p) => sum + p.amount, 0);

export function createChain(length: number, height = 1200): Chain {
  const blocks = Array.from({ length }, (_, i) => ({ id: i + 1, height: height + i, payments: [] }));
  return { blocks, rival: [], waiting: [], final: height + length - FINAL, settled: 0, counted: 0, nextId: length + 1 };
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
  return settle({
    ...chain,
    blocks,
    waiting: chain.waiting.slice(BLOCK_SIZE),
    settled: chain.settled + old.reduce((sum, b) => sum + total(b.payments), 0),
    counted: chain.counted + total(payments),
    nextId: chain.nextId + 1,
  });
}

/**
 * Someone else finds a block at the same moment as the newest one, so now there are two branches. `heard` says
 * which payments have reached them: news travels slowly, so two miners rarely know about the same ones.
 */
export function fork(chain: Chain, heard: (payment: Payment) => boolean = () => true): Chain {
  const newest = chain.blocks.at(-1)!;
  if (chain.rival.length || chain.blocks.length < 2 || isFinal(chain, newest.id)) return chain;
  return extendRival(chain, newest.height, heard);
}

/** Adds a block to the second branch. If that makes it the longer one, it becomes the chain. */
export function mineRival(chain: Chain, heard: (payment: Payment) => boolean = () => true): Chain {
  const newest = chain.rival.at(-1);
  return newest ? extendRival(chain, newest.height + 1, heard) : chain;
}

function extendRival(chain: Chain, height: number, heard: (payment: Payment) => boolean): Chain {
  const used = idsIn(chain.rival);
  const from = chain.rival[0]?.height ?? height;
  const undecided = [...chain.blocks.filter((b) => b.height >= from).flatMap((b) => b.payments), ...chain.waiting];
  const payments = undecided.filter((p) => !used.has(p.id) && heard(p)).slice(0, BLOCK_SIZE);
  return settle({ ...chain, rival: [...chain.rival, { id: chain.nextId, height, payments }], nextId: chain.nextId + 1 });
}

/** Removes a block and everything after it. The payments go back to waiting, ahead of newer ones. */
export function breakOff(chain: Chain, blockId: number): Chain {
  const onRival = chain.rival.findIndex((b) => b.id === blockId);
  if (onRival >= 0) return settle({ ...chain, rival: chain.rival.slice(0, onRival) });

  const depth = confirmations(chain, blockId);
  if (depth === 0 || isFinal(chain, blockId)) return chain;
  const kept = chain.blocks.slice(0, -depth);
  const lost = chain.blocks.slice(-depth);
  // The second branch comes off too if the block it grows from does.
  const rival = chain.rival.length && chain.rival[0]!.height > lost[0]!.height ? [] : chain.rival;
  return settle({ ...chain, blocks: kept, rival, waiting: [...lost.flatMap((b) => b.payments), ...chain.waiting] });
}

const idsIn = (blocks: Block[]) => new Set(blocks.flatMap((b) => b.payments.map((p) => p.id)));

/**
 * Decides between the branches. The longer one is the chain. If they are equally long, the one that was already
 * the chain stays. The other is kept, because it can still catch up, until it is too far behind or the chain has
 * a final block in its place.
 */
function settle(chain: Chain): Chain {
  let { blocks, rival, waiting, counted } = chain;
  if (rival.length && rival.at(-1)!.height > blocks.at(-1)!.height) {
    const from = rival[0]!.height;
    const lost = blocks.filter((b) => b.height >= from);
    const won = idsIn(rival);
    waiting = [...lost.flatMap((b) => b.payments), ...waiting].filter((p) => !won.has(p.id));
    counted += rival.reduce((sum, b) => sum + total(b.payments), 0);
    blocks = [...blocks.filter((b) => b.height < from), ...rival];
    rival = lost;
  }
  const height = blocks.at(-1)!.height;
  const final = Math.max(chain.final, height - FINAL + 1);
  if (rival.length && (height - rival.at(-1)!.height >= GIVE_UP || rival[0]!.height <= final)) rival = [];
  return { ...chain, blocks, rival, waiting, counted, final };
}
