# Break the chain

**English** | [简体中文](README.zh-CN.md)

A blockchain you can pull apart. Grab a block, drag it down until the link snaps, and see what happens to the money
that was in it.

**[Play with it](https://tyler-lfg.github.io/break-the-chain/)** (works with a mouse, a finger or a keyboard)

![Blocks hang from the top of the page like an iron chain. A hand pulls three of them off, their payments spill out, and new blocks pick the payments up again. Then the chain forks: two branches hang side by side, the second one overtakes the first, and the first one falls.](docs/play-en.webp)

## What it shows

New blocks sometimes disappear. Two people add a block at the same moment, one branch wins, and the other is thrown
away. That's a reorg, and it's why shops wait for confirmations.

- The newest block comes off with a light tug. Every confirmation makes the link above it stronger, and the seventh
  makes it final. That number is made up for this page. Each real chain has its own rule.
- "Start a fork" shows the race itself. Two branches grow side by side, and either can win. The longer one is the chain.
  The other can still catch up, until it is two blocks behind and falls.
- Payments from the lost blocks go back to waiting, and the winning branch picks them up again.
- The shop keeps two ledgers. One adds every payment it sees, so it counts some of them twice. The other adds up the
  blocks that are still there, and is right again by itself.

I use the second kind of ledger in [Session-key vault](https://github.com/Tyler-LFG/session-key-vault), a full payment
system with a contract, a server and a web app.

## How it's made

React draws the text and the buttons. The chain is a canvas with a small physics engine written for this page. Apart
from React and a font, nothing else is installed to run it.

| File | What it does |
| --- | --- |
| [`src/chain.ts`](src/chain.ts) | The blockchain and the ledgers: pure functions, no pixels |
| [`src/physics.ts`](src/physics.ts) | The hanging chain: blocks, links, and when a link breaks |
| [`src/game.ts`](src/game.ts) | Ties the two together and keeps time |
| [`src/draw.ts`](src/draw.ts) | Draws one frame |
| [`src/stage.tsx`](src/stage.tsx) | Mouse, touch, screen size and the frame loop |

**Why a link breaks when it does.** The engine uses [XPBD](https://matthias-research.github.io/pages/publications/XPBD.pdf),
a way to simulate springs that also tells you how much force each one took. A link breaks when that force passes its
strength, so nothing about the break is scripted. Twelve small steps per frame keep it steady even if you shake it.

**Touch.** A finger on a block pulls the block. A finger anywhere else scrolls the page.

**Without a mouse.** "Break it for me" does the same as pulling. Screen readers read out every break, and how each race starts and ends. If your
system asks for less motion, the chain stops swaying.

## Run it

You need [pnpm](https://pnpm.io/installation). It downloads the right Node.js version by itself.

```bash
git clone https://github.com/Tyler-LFG/break-the-chain.git
```
```bash
cd break-the-chain && pnpm install
```
```bash
pnpm dev
```

## Tests

```bash
pnpm test
```
```bash
pnpm exec playwright install chromium && pnpm test:e2e
```

The first command checks the chain and the physics, including that no payment is ever lost or duplicated in thousands of
random steps. The second one drags blocks in a real browser. It moves the page's clock by hand, so a pull gives the same
result on a slow computer as on a fast one.

## License

[MIT](LICENSE)
