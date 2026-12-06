// C-4 (city round): screenshots of the REAL flow from the default URL (no ?world, no cookies = a first visit):
// CRT intro -> match-cut into the map -> city far / mid / close -> hover owner card -> room transition strip ->
// inside the room -> profile; then the same on a 390 px phone. Bursts of frames are taken during the intro and the
// room transition and stitched into strips, so the script keeps working while the lanes change those sequences.
//   BASE_URL=http://localhost:3304 OUT=e2e/artifacts/city [REDUCED=1] [WEAK=1] node e2e/city-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";

const BASE = process.env.BASE_URL ?? "http://localhost:3304";
const OUT = process.env.OUT ?? "e2e/artifacts/city";
/** REDUCED=1: prefers-reduced-motion; WEAK=1: 2-core device (boot CSS fallback) */
const REDUCED = !!process.env.REDUCED;
const WEAK = !!process.env.WEAK;
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const summary = {};

/** stitch frames into one horizontal strip (each frame scaled to `h` px high) */
async function strip(files, out, h = 300) {
  if (!files.length) return;
  const imgs = await Promise.all(files.map((f) => sharp(f).resize({ height: h }).png().toBuffer({ resolveWithObject: true })));
  const width = imgs.reduce((s, i) => s + i.info.width + 4, 0);
  let x = 0;
  const comp = imgs.map((i) => {
    const c = { input: i.data, left: x, top: 0 };
    x += i.info.width + 4;
    return c;
  });
  await sharp({ create: { width, height: h, channels: 3, background: "#10151D" } }).composite(comp).png().toFile(out);
}

async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, reducedMotion: REDUCED ? "reduce" : "no-preference" });
  // WEAK=1: a 2-core device (the CRT boot's CSS fallback path, src/features/holo/ui/boot weakDevice())
  if (WEAK) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => 2 }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const file = (n) => path.join(OUT, `${name}-${n}.png`);
  const shot = (n) => page.screenshot({ path: file(n) });
  const t0 = Date.now();
  const { width: vpw, height: vph } = viewport;
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });

  // 1. intro burst: until the entry overlay is gone (Enter on any how-to step), then ~2.5 s more for the match-cut
  const introFrames = [];
  let endAt = 0;
  let readyFor = 0;
  for (let i = 0; i < 90; i++) {
    const f = file(`1-intro-${String(i).padStart(2, "0")}`);
    await page.screenshot({ path: f });
    introFrames.push(f);
    const state = await page.evaluate(() => {
      const root = document.querySelector(".hw-root");
      return { entry: !!root?.classList.contains("is-entry"), ready: !!root?.classList.contains("is-ready"), flat: !root };
    });
    if (state.flat) errors.push(`${name}: no .hw-root (2D fallback?)`);
    if (!state.entry && state.ready && !endAt) endAt = Date.now() + 2500;
    if (endAt && Date.now() > endAt) break;
    // like a visitor: let each entry screen play ~1.4 s, then press Enter / the "Enter the map" button
    if (state.entry && state.ready && ++readyFor % 4 === 0) {
      const go = page.getByRole("button", { name: /enter the map|enter the district/i }).first();
      if (await go.isVisible().catch(() => false)) await go.click().catch(() => {});
      else if (phone) await page.touchscreen.tap(vpw / 2, vph / 2).catch(() => {});
      else await page.keyboard.press("Enter");
    }
    await page.waitForTimeout(350);
  }
  summary[`${name}.introMs`] = Date.now() - t0;
  const pick = (arr, n) => (arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.round((i * (arr.length - 1)) / (n - 1))]));
  await strip(pick(introFrames, 8), file("1-intro-strip"), phone ? 360 : 240);
  await page.waitForTimeout(1500);

  // 2. city far / mid / close
  await shot("2-city-far");
  const vp = page.viewportSize();
  const zoom = async (steps) => {
    // wheel on both (the phone HUD has no zoom buttons; the map takes wheel events on touch devices too)
    await page.mouse.move(vp.width / 2, vp.height / 2);
    for (let i = 0; i < Math.abs(steps); i++) {
      await page.mouse.wheel(0, steps > 0 ? -260 : 260);
      await page.waitForTimeout(160);
    }
    await page.waitForTimeout(1300);
  };
  await zoom(1);
  await shot("3-city-mid");
  await zoom(1);
  await shot("4-city-close");

  // 3. hover owner card: find a brand building the visitor can SEE (canvas on top, the map's own pick names a brand)
  const findBrand = () =>
    page.evaluate(({ w, h }) => {
      const pick = window.__vt3d?.pick;
      if (!pick) return null;
      let best = null;
      for (let j = 2; j < 18; j++)
        for (let i = 2; i < 18; i++) {
          const x = (i / 20) * w;
          const y = (j / 20) * h;
          if (!document.elementFromPoint(x, y)?.matches?.("canvas")) continue;
          const s = pick(x, y);
          if (!s || s === "__hub") continue;
          const d = Math.hypot(x - w / 2, y - h / 2);
          if (!best || d < best.d) best = { x, y, slug: s, d };
        }
      return best;
    }, { w: vp.width, h: vp.height });
  let target = await findBrand();
  for (let i = 0; i < 4 && !target; i++) {
    await zoom(-1);
    target = await findBrand();
  }
  summary[`${name}.room`] = target?.slug ?? null;
  if (!target) {
    errors.push(`${name}: no brand building visible`);
    await ctx.close();
    return;
  }
  const px = target.x;
  const py = target.y;
  if (!phone) {
    await page.mouse.move(px - 20, py - 20);
    await page.mouse.move(px, py, { steps: 4 });
    await page.waitForTimeout(700);
    await shot("5-hover-owner");
  }

  // 4. room transition burst -> strip, then inside the room
  const trFrames = [];
  const onCanvas = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.matches?.("canvas"), { x: px, y: py });
  const openBtn = page.getByRole("button", { name: /open room/i }).first();
  if (phone) await page.touchscreen.tap(px, py);
  else if (!onCanvas && (await openBtn.isVisible().catch(() => false))) await openBtn.click(); // the owner card covers the building
  else await page.mouse.click(px, py);
  const tStart = Date.now();
  for (let i = 0; i < 14; i++) {
    const f = file(`6-transition-${String(i).padStart(2, "0")}`);
    await page.screenshot({ path: f });
    trFrames.push(f);
    if (Date.now() - tStart > 2600) break;
    await page.waitForTimeout(90);
  }
  await strip(pick(trFrames, 8), file("6-transition-strip"), phone ? 360 : 240);
  await page.waitForTimeout(1500);
  await shot("7-inside-room");

  // 5. profile via the mainframe
  const hs = page.locator("button.vt-hotspot").first();
  if (await hs.isVisible().catch(() => false)) {
    await hs.click();
    await page.waitForTimeout(3000); // the profile art reveals over ~2 s
    await shot("8-profile");
    summary[`${name}.profile`] = await page.locator('[role="dialog"][aria-label*="profile" i]').first().isVisible().catch(() => false);
  } else errors.push(`${name}: no mainframe hotspot visible in the room`);

  summary[`${name}.stats`] = await page.evaluate(() => ({ calls: window.__vt3d?.stats?.drawCalls, tris: window.__vt3d?.stats?.triangles }));
  for (const f of [...introFrames, ...trFrames]) fs.rmSync(f, { force: true });
  await ctx.close();
}

await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(JSON.stringify(summary, null, 1));
console.log(errors.length ? `ERRORS:\n${errors.slice(0, 15).join("\n")}` : "no console errors");
console.log(`shots in ${OUT}:\n${fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).join("\n")}`);
