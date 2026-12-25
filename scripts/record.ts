// Records the pictures in docs/ and public/. Run: pnpm record (needs img2webp, from libwebp)
// The page's clock is stepped by hand, one frame at a time, so the result is smooth on any computer.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build, preview } from "vite";

const FRAME = 50;
/** Decides who wins the race. With this one the second branch overtakes the chain, and the race is short. */
const SEED = 12;
const size = { width: 1200, height: 750 };
const shots = mkdtempSync(join(tmpdir(), "break-the-chain-"));
mkdirSync("docs", { recursive: true });

await build({ logLevel: "error" });
const server = await preview({ preview: { port: 4190, strictPort: true } });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });

async function record(lang: string) {
  const page = await browser.newPage({ viewport: size });
  await page.addInitScript((start) => {
    let seed = start;
    Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  }, SEED);
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(`http://localhost:4190/?lang=${lang}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.body.insertAdjacentHTML(
      "beforeend",
      `<svg id="hand" width="30" height="30" viewBox="0 0 24 24" style="position:fixed;left:0;top:0;pointer-events:none"><path d="M4 2l15 11.5-6.6.9L16 21.6l-3 1.4-3.5-7.3L4 20z" fill="#12211f" stroke="#fff" stroke-width="1.6"/></svg>`,
    );
  });

  let count = 0;
  let at = { x: 640, y: 690 };
  const frame = async () => {
    await page.evaluate(({ x, y }) => {
      document.getElementById("hand")!.style.transform = `translate(${x - 5}px, ${y - 2}px)`;
    }, at);
    await page.clock.runFor(FRAME);
    await page.screenshot({ path: join(shots, `${lang}-${String(count++).padStart(4, "0")}.png`) });
  };
  const wait = async (frames: number) => {
    for (let i = 0; i < frames; i++) await frame();
  };
  const move = async (to: { x: number; y: number }, frames: number) => {
    const from = at;
    for (let i = 1; i <= frames; i++) {
      const t = i / frames;
      const eased = t * t * (3 - 2 * t);
      at = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
      await page.mouse.move(at.x, at.y);
      await frame();
    }
  };
  const stage = (await page.locator("canvas").boundingBox())!;
  const block = (fromBottom: number) => ({ x: stage.width * 0.68 + 20, y: stage.height * 0.7 - 31 - 88 * (fromBottom - 1) });

  const news = page.getByRole("status");
  /** Goes on until screen readers are told something that matches. */
  const waitFor = async (what: RegExp) => {
    for (let i = 0; i < 160; i++) {
      if (what.test(await news.innerText())) return;
      await frame();
    }
    throw new Error(`The ${lang} recording never got to ${what}`);
  };

  await page.clock.runFor(600);
  await wait(6);
  await move(block(3), 14);
  await page.mouse.down();
  await move({ x: block(3).x - 150, y: block(3).y + 300 }, 26);
  await page.screenshot({ path: join(shots, `card-${lang}.png`) });
  await wait(5);
  await page.mouse.up();
  await wait(46);

  const button = (await page.getByRole("button", { name: /Start a fork|制造分叉/ }).boundingBox())!;
  await move({ x: button.x + button.width / 2, y: button.y + button.height / 2 }, 14);
  await page.mouse.down();
  await page.mouse.up();
  await waitFor(/got longer|变得更长/);
  await waitFor(/thrown away|作废了/);
  await wait(26);
  if (!(await page.locator(".wrong").count())) throw new Error(`Nothing broke in the ${lang} recording`);
  await page.close();

  const frames = Array.from({ length: count }, (_, i) => join(shots, `${lang}-${String(i).padStart(4, "0")}.png`));
  execFileSync("img2webp", ["-loop", "0", "-lossy", "-q", "62", "-m", "4", "-d", String(FRAME), ...frames, "-o", `docs/play-${lang}.webp`]);
}

await Promise.all(["en", "zh"].map(record));
copyFileSync(join(shots, "card-en.png"), "public/card.png");
await browser.close();
await server.close();
rmSync(shots, { recursive: true });
