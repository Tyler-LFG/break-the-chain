import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 4180);

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.PW_CHANNEL,
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm build && pnpm preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
  },
});
