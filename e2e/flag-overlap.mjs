// FLAGS "never blocks anything" check: scripted cameras over every live room (home view, three zooms per brand,
// two headings, the /p/<slug> share-link camera with its room view, phone), and after every settle the flags
// layer's audit: visible flags (alpha >= 0.5) touching a rooftop sign, a name label, a billboard screen or another
// flag must be 0. A flag entirely BEHIND an opaque sign plate is covered by the sign, not covering it, so it counts
// as clear. Room views must hide every flag.
//   BASE_URL=http://localhost:3701 [QUALITY=high] [OUT=dir] node e2e/flag-overlap.mjs   (exit 1 on any overlap)
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3701";
const Q = process.env.QUALITY ?? "high";
const OUT = process.env.OUT ?? "";
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const rows = [];
const errors = [];
let bad = 0;

async function open(viewport, phone, url = `/?world=holo&boot=0&quality=${Q}`) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(BASE + url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 180000 });
  await page.waitForFunction(() => !!window.__vtFlags, null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  return { ctx, page };
}
const audit = (page) =>
  page.evaluate(() => {
    const a = window.__vtFlags.audit();
    const s = window.__vtFlags.stats();
    return { overlaps: a.overlaps, visible: s.visible, faded: s.faded, sim: s.sim, obstacles: a.obstacles.length, focused: !!document.querySelector(".hw-root.is-room, [data-room-view='1']"), maxAlpha: Math.max(0, ...a.flags.map((f) => f.alpha)) };
  });
async function record(page, name, view, expectHidden = false) {
  const a = await audit(page);
  const fail = a.overlaps.length > 0 || (expectHidden && a.maxAlpha > 0.05);
  if (fail) bad++;
  rows.push({ view: name, cam: view, overlaps: a.overlaps.length, visible: a.visible, faded: a.faded, sim: a.sim, obstacles: a.obstacles, hidden: expectHidden ? a.maxAlpha <= 0.05 : undefined, fail, detail: a.overlaps.slice(0, 3) });
  if (fail && OUT) await page.screenshot({ path: path.join(OUT, `fail-${name}-${view}.png`.replace(/[^\w.-]+/g, "_")) });
}

for (const [dev, viewport, phone] of [
  ["desk", { width: 1440, height: 900 }, false],
  ["phone", { width: 390, height: 844 }, true],
]) {
  const { ctx, page } = await open(viewport, phone);
  await record(page, dev, "home");
  const slugs = await page.evaluate(() => window.__vtFlags.audit().flags.map((f) => f.slug));
  for (const slug of slugs) {
    for (const d of phone ? [700, 320] : [900, 520, 300, 190]) {
      await page.evaluate(([s, dd]) => window.__vtFlags.look(s, dd), [slug, d]);
      await page.waitForTimeout(1300);
      await record(page, dev, `${slug}@${d}`);
    }
  }
  if (!phone) {
    // other headings over the brand ring
    for (const heading of [35, -40, 90]) {
      for (const dist of [1400, 600]) {
        await page.evaluate(([h, dd]) => window.__vtFlags.pose({ x: 0, z: 0, dist: dd, heading: h }), [heading, dist]);
        await page.waitForTimeout(2600);
        await record(page, dev, `ring h${heading} d${dist}`);
      }
    }
  }
  await ctx.close();
  // share-link camera: room view (flags hidden), then back to the map at the same spot
  for (const slug of slugs.slice(0, phone ? 2 : 4)) {
    const s = await open(viewport, phone, `/p/${slug}?quality=${Q}`);
    await s.page.waitForTimeout(2500);
    await record(s.page, dev, `/p/${slug} room view`, true);
    await s.page.keyboard.press("Escape");
    await s.page.waitForTimeout(800);
    const back = s.page.getByRole("button", { name: /back to (the )?map|close room|back/i }).first();
    if (await back.isVisible().catch(() => false)) await back.click().catch(() => {});
    await s.page.waitForTimeout(3500);
    await record(s.page, dev, `/p/${slug} after close`);
    await s.ctx.close();
  }
}
await browser.close();
const pad = (v, n) => String(v ?? "").padEnd(n);
console.log(pad("device", 7) + pad("camera", 34) + pad("overlaps", 9) + pad("visible", 8) + pad("faded", 6) + pad("sim", 4) + "obstacles");
for (const r of rows) console.log(pad(r.view, 7) + pad(r.cam, 34) + pad(r.overlaps + (r.hidden === false ? " NOT HIDDEN" : ""), 9) + pad(r.visible, 8) + pad(r.faded, 6) + pad(r.sim, 4) + r.obstacles + (r.fail ? "  FAIL " + JSON.stringify(r.detail) : ""));
const tot = rows.reduce((a, r) => ({ v: a.v + r.visible, f: a.f + r.faded }), { v: 0, f: 0 });
console.log(`\n${rows.length} cameras · ${bad} with overlaps · flags visible ${tot.v} / faded ${tot.f} over all cameras`);
if (errors.length) console.log("page errors:\n" + errors.slice(0, 5).join("\n"));
if (OUT) fs.writeFileSync(path.join(OUT, "flag-overlap.json"), JSON.stringify(rows, null, 1));
process.exit(bad ? 1 : 0);
