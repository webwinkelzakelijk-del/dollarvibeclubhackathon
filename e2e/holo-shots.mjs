// H-5: screenshots of the holo world (loader, how-to, map far/close, room view, profile, phone).
//   BASE_URL=http://localhost:3205 OUT=dir node e2e/holo-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3205";
const OUT = process.env.OUT ?? "e2e/artifacts/holo";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) });
  await page.goto(`${BASE}/?world=holo&boot=1`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1600);
  await shot("1-loader");
  await page.waitForSelector(".hw-root.is-ready", { timeout: 60000 });
  await page.waitForTimeout(2500);
  await shot("1b-loader-done");
  const howto = page.locator(".holo-howto, .hw-howto").first();
  for (let i = 0; i < 20 && !(await howto.isVisible().catch(() => false)); i++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
  }
  await page.waitForTimeout(1200);
  await shot("2-howto");
  const go = page.getByRole("button", { name: /enter the map/i });
  if (await go.isVisible().catch(() => false)) await go.click();
  await page.waitForTimeout(2500);
  await shot("3-map-far");
  const vp = page.viewportSize();
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(vp.width / 2, vp.height / 2);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(1200);
  await shot("4-map-close");
  const ov = page.locator(".vt-tile-overlay").first();
  const slug = await ov.getAttribute("data-slug");
  const b = await ov.boundingBox();
  if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7);
  await page.waitForTimeout(600);
  await shot("5-hover");
  if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7);
  await page.waitForTimeout(1800);
  await shot("6-room-view");
  const hs = page.locator("button.vt-hotspot").first();
  if (await hs.isVisible().catch(() => false)) {
    await hs.click();
    await page.waitForTimeout(1400);
    await shot("7-profile");
  }
  const s = await page.evaluate(() => ({ calls: window.__vt3d?.stats?.drawCalls, tris: window.__vt3d?.stats?.triangles, frames: window.__vt3d?.stats?.frames, standins: window.__vt3d?.standins }));
  console.log(name, slug, JSON.stringify(s));
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.slice(0, 10).join("\n") : "no console errors");
