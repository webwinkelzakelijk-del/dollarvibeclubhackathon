// R-3: the brand-space door on C-3's first room view (desktop + 390 px phone), plus the judge path check
// (mainframe button + Back to map still clickable with the door mounted).
//   BASE_URL=http://localhost:3403 SLUG=vestige node e2e/live-room-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3403";
const SLUG = process.env.SLUG ?? "vestige";
const OUT = process.env.OUT ?? "docs/live";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`${BASE}/?world=holo&boot=0`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(5000);
  const ov = page.locator(`.vt-tile-overlay[data-slug="${SLUG}"]`).first();
  const b = await ov.boundingBox();
  if (!b) throw new Error("no overlay for " + SLUG);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7);
  await page.waitForTimeout(4200);
  const door = page.getByTestId("live-room-door");
  await door.waitFor({ timeout: 15000 });
  if (phone) {
    await page.screenshot({ path: path.join(OUT, `room-door-${name}-chip.png`) });
    await page.getByTestId("live-room-door-chip").click();
    await page.waitForTimeout(600);
  }
  await page.getByTestId("live-door").waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `room-door-${name}.png`) });
  // judge path still works: mainframe -> profile -> close -> back to map
  if (phone) await page.getByRole("button", { name: "Close" }).first().click().catch(() => {});
  const hs = page.locator("button.vt-hotspot").first();
  await hs.click({ timeout: 5000 });
  await page.waitForTimeout(1200);
  const prof = await page.evaluate(() => !!document.querySelector('[role="dialog"], .vt-profile, .holo-profile'));
  console.log(name, "profile opened:", prof, "door hidden with profile:", !(await door.isVisible().catch(() => false)));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /back to map/i }).first().click();
  await page.waitForTimeout(1500);
  console.log(name, "door gone after back:", !(await door.isVisible().catch(() => false)));
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.join("\n") : "no page errors");
