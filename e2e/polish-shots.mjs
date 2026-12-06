// City polish screens (JPG): soft map edges at far zoom + tilted toward an edge (desktop + phone), the entry above
// the clouds after the home dive, flags at the home zoom and close up.
//   BASE_URL=http://localhost:3902 OUT=docs/holo/polish node e2e/polish-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3902";
const OUT = process.env.OUT ?? "docs/holo/polish";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const log = [];

const ctxFor = (phone) =>
  browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: phone ? 2 : 1,
    hasTouch: phone,
    isMobile: phone,
  });
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.jpg`), type: "jpeg", quality: 82 });
const camY = (page) => page.evaluate(() => Math.round(window.__vt3d?.clouds?.()?.state?.camY ?? -1));
const cloudsOn = (page) => page.evaluate(() => !!window.__vt3d?.clouds?.()?.state?.visible);

async function map(name, phone) {
  const ctx = await ctxFor(phone);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=high`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 180000 });
  await page.waitForFunction(() => !!window.__vtFlags, null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  await shot(page, `${name}-flags-home`);
  const pose = (p) => page.evaluate((q) => window.__vtFlags.pose(q), p);
  // far zoom (whole district)
  await pose({ x: 0, z: 0, dist: 6400, heading: 0 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-far`);
  await pose({ x: 0, z: 0, dist: 6400, heading: 45 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-far-corner`);
  // looking out over an edge (3/4 view)
  await pose({ x: 0, z: -1850, dist: 2600, heading: 0 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-north`);
  await pose({ x: 1850, z: 600, dist: 2600, heading: 90 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-east`);
  // tilted toward an edge / a corner (mid zoom, 3/4 view)
  await pose({ x: 1500, z: -1300, dist: 1700, heading: 30 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-tilted`);
  await pose({ x: -1700, z: 400, dist: 900, heading: -70 });
  await page.waitForTimeout(2500);
  await shot(page, `${name}-edges-tilted-low`);
  if (!phone) {
    // a flag close up
    const slug = await page.evaluate(() => window.__vtFlags.audit().flags.find((f) => f.alpha > 0.5)?.slug ?? null);
    await pose({ x: 0, z: 0, dist: 2000, heading: 0 });
    await page.waitForTimeout(1500);
    if (slug) {
      await page.evaluate((s) => window.__vtFlags.look(s, 260), slug);
      await page.waitForTimeout(3000);
      await shot(page, `${name}-flags-close`);
    }
  }
  await ctx.close();
}

async function entry(name, phone) {
  const ctx = await ctxFor(phone);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&quality=high`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".holo-boot", { timeout: 90000 });
  // boot -> home (the short boot hands over by itself), then Enter dives into the active frame: THE DISTRICT
  await page.waitForSelector(".vt-home", { timeout: 90000 });
  await page.waitForTimeout(3500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(6500);
  const y = await camY(page);
  const on = await cloudsOn(page);
  log.push(`${name}: entry camera altitude ${y} m, clouds drawn ${on}`);
  await shot(page, `${name}-entry-above-clouds`);
  await ctx.close();
}

const ONLY = process.env.ONLY ?? "";
if (!ONLY || ONLY === "entry") {
  await entry("desk", false);
  await entry("phone", true);
}
if (!ONLY || ONLY === "map") {
  await map("desk", false);
  await map("phone", true);
}
await browser.close();
console.log(log.join("\n"));
if (errors.length) console.log("errors:\n" + errors.join("\n"));
