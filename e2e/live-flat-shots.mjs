// R-3: the brand-space door on the 2D FlatWorld room view (?engine=2d), desktop + 390 px phone, plus the judge path
// (mainframe -> profile -> close -> Back to map) with the door mounted, and the ring flow from the flat room view.
//   BASE_URL=http://localhost:3403 SLUG=vestige node e2e/live-flat-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3403";
const SLUG = process.env.SLUG ?? "vestige";
const OUT = process.env.OUT ?? "docs/live";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
let fail = 0;
const check = (name, ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${what}`);
  if (!ok) fail++;
};
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`${BASE}/?engine=2d&boot=0`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(`.hf-room[data-slug="${SLUG}"]`, { timeout: 90000 });
  await page.waitForTimeout(1500);
  // skip the how-to / entry if shown
  const enter = page.getByRole("button", { name: /enter|start|explore/i }).first();
  if (await enter.isVisible().catch(() => false)) await enter.click().catch(() => {});
  await page.locator(`.hf-room[data-slug="${SLUG}"]`).first().click({ force: true });
  await page.waitForTimeout(1500);
  if (!(await page.locator(".hf-roomview").isVisible().catch(() => false))) {
    await page.locator(`.hf-room[data-slug="${SLUG}"]`).first().click({ force: true });
    await page.waitForTimeout(1500);
  }
  const door = page.getByTestId("live-room-door");
  await door.waitFor({ timeout: 15000 });
  if (phone) {
    await page.screenshot({ path: path.join(OUT, `flat-room-door-${name}-chip.png`) });
    await page.getByTestId("live-room-door-chip").click();
    await page.waitForTimeout(500);
  }
  await page.getByTestId("live-door").waitFor();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, `flat-room-door-${name}.png`) });
  if (phone) await page.getByRole("button", { name: "Close brand space door" }).click();
  await page.locator("button.vt-hotspot").first().click({ timeout: 5000 });
  await page.waitForTimeout(1200);
  check(name, !(await door.isVisible().catch(() => false)), "door hidden while the profile is open");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(900);
  check(name, await door.isVisible().catch(() => false), "door back after closing the profile");
  await page.getByRole("button", { name: /back to (world )?map/i }).first().click();
  await page.waitForTimeout(1200);
  check(name, !(await door.isVisible().catch(() => false)), "door gone after Back to map");
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.join("\n") : "no page errors");
process.exit(fail ? 1 : 0);
