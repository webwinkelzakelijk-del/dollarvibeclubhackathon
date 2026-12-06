// C-6: map HUD at 1440 and 390 px (+ the menu, which holds the districts on narrow screens).
//   BASE_URL=http://localhost:3306 OUT=e2e/artifacts/hud node e2e/hud-shots.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3306";
const OUT = process.env.OUT ?? "e2e/artifacts/hud";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
for (const [name, vp, phone] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?boot=0`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${OUT}/${name}-map.png` });
  await page.getByRole("button", { name: /^menu$/i }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-menu.png` });
  await ctx.close();
}
await browser.close();
