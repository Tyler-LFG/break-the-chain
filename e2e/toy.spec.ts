import { expect, test, type Page } from "@playwright/test";

/** The page's clock only moves when a test says so. That makes the physics the same on every run. */
async function open(page: Page, path = "/?lang=en") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(path);
  await expect(page.locator("canvas")).toBeVisible();
  await page.clock.runFor(1200);
}

/** The middle of the nth block from the bottom. */
async function blockAt(page: Page, fromBottom: number) {
  const box = (await page.locator("canvas").boundingBox())!;
  const wide = box.width >= 900;
  return {
    x: box.x + box.width * (wide ? 0.68 : 0.5),
    y: box.y + box.height * (wide ? 0.7 : 0.68) - 31 - 88 * (fromBottom - 1),
  };
}

async function pull(page: Page, from: { x: number; y: number }, distance: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let moved = 0; moved <= distance; moved += 15) {
    await page.mouse.move(from.x, from.y + moved);
    await page.clock.runFor(32);
  }
}

const dollars = async (page: Page, id: string) => Number((await page.getByTestId(id).innerText()).slice(1));

test("pulling a block off makes one ledger wrong, and it stays wrong", async ({ page }) => {
  await open(page);
  const before = await dollars(page, "balance");
  expect(await dollars(page, "counted")).toBe(before);

  await pull(page, await blockAt(page, 2), 300);
  await expect(page.getByText("The most the chain has lost at once is 2 blocks.")).toBeVisible();
  expect(await dollars(page, "balance")).toBeLessThan(before);
  expect(await dollars(page, "counted")).toBe(before);

  await page.mouse.up();
  await page.clock.runFor(5000);
  const after = await dollars(page, "balance");
  expect(after).toBeGreaterThanOrEqual(before);
  expect(await dollars(page, "counted")).toBeGreaterThan(after);
});

test("a small tug doesn't break anything, and neither does pulling on a final block", async ({ page }) => {
  await open(page);
  await pull(page, await blockAt(page, 3), 60);
  await page.mouse.up();
  await expect(page.getByText("Break something and watch the two.")).toBeVisible();

  await page.clock.runFor(300);
  const box = (await page.locator("canvas").boundingBox())!;
  await pull(page, { x: box.width * 0.68, y: 12 }, 600);
  await page.mouse.up();
  await expect(page.getByText("Break something and watch the two.")).toBeVisible();
});

test("everything works from the keyboard, and is announced", async ({ page }) => {
  await open(page);
  const send = page.getByRole("button", { name: "Send $5" });
  await send.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Your $5 is waiting for a block.")).toBeVisible();
  await expect(send).toBeDisabled();

  await page.getByRole("button", { name: "Break it for me" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(/\d blocks? came off/);

  await page.clock.runFor(40_000);
  await expect(page.getByText("Your $5 is final.")).toBeVisible();
  await expect(send).toBeEnabled();
});

test("a fork can be started, followed and announced without seeing the canvas", async ({ page }) => {
  await open(page);
  const start = page.getByRole("button", { name: "Start a fork" });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Someone else found a block at the same height. Two branches are competing now.");
  await expect(page.getByText("Two branches, equally long.")).toBeVisible();
  await expect(start).toBeDisabled();

  await page.clock.runFor(60_000);
  await expect(page.getByRole("status")).toHaveText("The shorter branch fell too far behind and was thrown away.");
  await expect(page.getByText("Two branches, equally long.")).toBeHidden();
  await expect(start).toBeEnabled();
});

test("pulling the other branch doesn't touch the ledgers", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Start a fork" }).click();
  await page.clock.runFor(1000);
  const before = [await dollars(page, "balance"), await dollars(page, "counted")];
  const block = await blockAt(page, 1);
  await pull(page, { x: block.x + 103, y: block.y }, 200);
  await expect(page.getByRole("status")).toHaveText("1 block came off the other branch. Nothing changes for the shop.");
  expect([await dollars(page, "balance"), await dollars(page, "counted")]).toEqual(before);
});

test("speaks Chinese", async ({ page }) => {
  await open(page, "/?lang=zh");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("扯断区块链");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveTitle("Break the chain");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a finger on a block pulls it, a finger next to it scrolls", async ({ page }) => {
    await open(page);
    const touch = await page.context().newCDPSession(page);
    const swipe = async (x: number, y: number, by: number) => {
      const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
        touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: at }] });
      await send("touchStart", y);
      for (let i = 1; i <= 20; i++) {
        await send("touchMove", y + (by * i) / 20);
        await page.clock.runFor(32);
      }
      await send("touchEnd", y + by);
    };
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    const block = await blockAt(page, 1);
    await swipe(block.x, block.y, 260);
    await expect(page.getByText(/The most the chain has lost at once is \d/)).toBeAttached();
    expect(await page.evaluate(() => scrollY)).toBe(0);

    await page.getByRole("button", { name: "Start a fork" }).tap();
    await expect(page.getByText("Two branches, equally long.")).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.evaluate(() => scrollTo(0, 0));

    await swipe(30, 400, -250);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  });
});
