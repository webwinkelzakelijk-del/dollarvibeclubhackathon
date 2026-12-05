// Dev-only Playwright config for the judge test. Run through `npm run judge:e2e`, or directly:
//   BASE_URL=http://localhost:3000 ROOM_SLUG=vestige npx --prefix e2e playwright test -c e2e/playwright.config.mjs
// Uses the locally installed Google Chrome by default (PW_CHANNEL=chrome). Set PW_CHANNEL=chromium
// after `npx --prefix e2e playwright install chromium` on machines without Chrome.
import { defineConfig } from "@playwright/test";

const channel = process.env.PW_CHANNEL ?? "chrome";
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.mjs$/,
  outputDir: "./test-results",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: process.env.PW_JSON_OUT ?? "./artifacts/playwright-report.json" }]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    channel: channel === "chromium" ? undefined : channel,
    headless: process.env.HEADED ? false : true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  // ENGINES=2d,3d,mall (default "2d"): which world engines to test; WebGL projects persist the engine choice first.
  projects: (process.env.ENGINES ?? "2d").split(",").flatMap((engine) => {
    const tag = engine === "2d" ? "" : `-${engine}`;
    const metadata = { engine };
    return [
      { name: `desktop-1440x900${tag}`, metadata, use: { viewport: { width: 1440, height: 900 } } },
      { name: `phone-390x844${tag}`, metadata, use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true } },
    ];
  }),
});
