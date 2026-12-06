// C-2: screenshots of the city (home, far, mid, close, hover card, phone) + draw calls per shot.
//   BASE_URL=http://localhost:3302 OUT=dir [QUALITY=high|low] node e2e/city-map-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3302";
const OUT = process.env.OUT ?? "e2e/artifacts/city";
const Q = process.env.QUALITY ?? "high";
const ONLY = process.env.ONLY ?? "";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const stats = {};
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text().slice(0, 400)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  const shot = async (n) => {
    await page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) });
    stats[`${name}-${n}`] = await page.evaluate(() => {
      const s = window.__vt3d?.stats;
      return s ? { calls: s.drawCalls, tris: s.triangles } : null;
    });
  };
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}${process.env.STREAMS ? "&streams=demo" : ""}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(5500);
  await shot("1-home");
  const vp = page.viewportSize();
  const wheel = async (dy, n) => {
    for (let i = 0; i < n; i++) {
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(1800);
  };
  if (!phone) {
    await wheel(400, 2);
    await shot("2-mid");
    await wheel(400, 10);
    await shot("3-far");
    await page.evaluate(() => document.querySelector('[aria-label="Recentre the map"]')?.click());
    await page.waitForTimeout(2200);
    await wheel(-200, 1);
    await shot("4-close");
    const ov = page.locator(".vt-tile-overlay[data-slug=tommyyipxyz]").first();
    const b = await ov.boundingBox().catch(() => null);
    if (b) {
      await page.mouse.move(b.x + b.width / 2 - 20, b.y + b.height * 0.75);
      await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7, { steps: 4 });
    }
    await page.waitForTimeout(900);
    await shot("5-hover");
  } else {
    await wheel(400, 6);
    await shot("2-far");
  }
  await ctx.close();
}
if (!ONLY || ONLY.includes("desk")) await run("desk", { width: 1440, height: 900 }, false);
if (!ONLY || ONLY.includes("phone")) await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(JSON.stringify(stats, null, 1));
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
