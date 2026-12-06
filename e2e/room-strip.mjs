// C-3: frame strip of the room transition (click -> fly -> open -> dive -> inside -> back), desktop + phone.
//   BASE_URL=http://localhost:3303 OUT=dir SLUG=tommyyipxyz node e2e/room-strip.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3303";
const OUT = process.env.OUT ?? "e2e/artifacts/room";
const SLUG = process.env.SLUG ?? "tommyyipxyz";
const QUALITY = process.env.QUALITY ?? ""; // low | medium | high
// the transition runs SLOW x slower (?roomslow=) so screenshots catch every phase; labels are in real-time ms
const SLOW = +(process.env.SLOW ?? 4);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const OPEN_T = [0, 300, 600, 900, 1200, 1500, 1800, 2100, 2400, 2800];
const BACK_T = [0, 250, 500, 750, 1000, 1300, 1700, 2200];

async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  await page.goto(`${BASE}/?world=holo&boot=0&roomslow=${SLOW}${process.env.SPACE ? "&roomspace=demo" : ""}${QUALITY ? `&quality=${QUALITY}` : ""}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(5200);
  const ov = page.locator(`.vt-tile-overlay[data-slug="${SLUG}"]`).first();
  const b = await ov.boundingBox();
  if (!b) throw new Error("no overlay for " + SLUG);
  const frames = [];
  const grab = async (label) => {
    const file = path.join(OUT, `${name}-${String(frames.length).padStart(2, "0")}-${label}.png`);
    await page.screenshot({ path: file });
    frames.push({ file, label });
  };
  await grab("map");
  // click a point of the building the visitor can SEE (the map's own pick names this room; no HUD on top)
  const vp = page.viewportSize();
  const pt = await page.evaluate(
    ({ b, slug, w, h }) => {
      const pick = window.__vt3d?.pick;
      for (let j = 1; j < 12; j++)
        for (let i = 1; i < 8; i++) {
          const x = b.x + (i / 8) * b.width;
          const y = b.y + (j / 12) * b.height;
          if (x < 8 || y < 8 || x > w - 8 || y > h - 8) continue;
          if (!document.elementFromPoint(x, y)?.matches?.("canvas")) continue;
          if (!pick || pick(x, y) === slug) return [x, y];
        }
      return [b.x + b.width / 2, b.y + b.height * 0.7];
    },
    { b, slug: SLUG, w: vp.width, h: vp.height },
  );
  await page.mouse.click(pt[0], pt[1]);
  // the city may answer a click with its owner card first ("Open room"): open the room from there
  const openBtn = page.getByRole("button", { name: /^open room(?! list)/i }).first();
  if (await openBtn.waitFor({ state: "visible", timeout: 900 }).then(() => true, () => false)) {
    await grab("owner-card");
    await openBtn.click();
  }
  const t0 = Date.now();
  for (const t of OPEN_T) {
    const wait = t0 + t * SLOW - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await grab(`open-${t}ms`);
  }
  await page.waitForTimeout(800 * SLOW);
  const hs = page.locator(`button.vt-hotspot`).first();
  const anchored = await page.evaluate(() => !!document.querySelector(".hw-hotspot.is-anchored"));
  await grab("inside");
  if (await hs.isVisible().catch(() => false)) {
    await hs.click();
    await page.waitForTimeout(1300);
    await grab("profile");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }
  const t1 = Date.now();
  await page.getByRole("button", { name: /back to map/i }).first().click();
  for (const t of BACK_T) {
    const wait = t1 + t * SLOW - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await grab(`back-${t}ms`);
  }
  // share link: straight into the room with the profile
  await page.goto(`${BASE}/p/${SLUG}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(2500);
  await grab("share-link");
  const s = await page.evaluate(() => ({ calls: window.__vt3d?.stats?.drawCalls, frames: window.__vt3d?.stats?.frames }));
  console.log(name, SLUG, "hotspot anchored:", anchored, JSON.stringify(s));
  // the strip: one sheet of all frames
  const cols = phone ? 6 : 4;
  const w = phone ? 260 : 480;
  const html = `<html><body style="margin:0;background:#10151D;font:12px monospace;color:#F4F1E9;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:6px;padding:6px">${frames
    .map((f) => `<figure style="margin:0"><img style="width:${w}px;display:block" src="data:image/png;base64,${fs.readFileSync(f.file).toString("base64")}"><figcaption>${f.label}</figcaption></figure>`)
    .join("")}</body></html>`;
  const sheet = await browser.newPage({ viewport: { width: cols * (w + 6) + 6, height: 400 } });
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  await sheet.screenshot({ path: path.join(OUT, `${name}-strip.png`), fullPage: true });
  await sheet.close();
  await ctx.close();
}
const only = process.env.ONLY;
if (!only || only === "desktop") await run("desktop", { width: 1440, height: 900 }, false);
if (!only || only === "phone") await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.slice(0, 10).join("\n") : "no console errors");
