// C-4 (city round): screenshots of the REAL flow from the default URL (no ?world, no cookies = a first visit):
// CRT intro -> match-cut into the map -> city far / mid / close -> hover owner card -> room transition strip ->
// inside the room -> profile; then the same on a 390 px phone. Bursts of frames are taken during the intro and the
// room transition and stitched into strips, so the script keeps working while the lanes change those sequences.
//   BASE_URL=http://localhost:3304 OUT=e2e/artifacts/city node e2e/city-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";

const BASE = process.env.BASE_URL ?? "http://localhost:3304";
const OUT = process.env.OUT ?? "e2e/artifacts/city";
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
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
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
      const go = page.getByRole("button", { name: /enter the map/i }).first();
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
    if (phone) {
      for (let i = 0; i < steps; i++) {
        const btn = page.getByRole("button", { name: /zoom in/i }).first();
        if (await btn.isVisible().catch(() => false)) await btn.click();
        await page.waitForTimeout(350);
      }
    } else {
      await page.mouse.move(vp.width / 2, vp.height / 2);
      for (let i = 0; i < steps; i++) {
        await page.mouse.wheel(0, -260);
        await page.waitForTimeout(160);
      }
    }
    await page.waitForTimeout(1300);
  };
  await zoom(2);
  await shot("3-city-mid");
  await zoom(2);
  await shot("4-city-close");

  // 3. hover owner card (desktop: mouse; phone: none, skip)
  const overlays = page.locator(".vt-tile-overlay");
  const n = await overlays.count();
  let target = null;
  for (let i = 0; i < n; i++) {
    const b = await overlays.nth(i).boundingBox();
    if (b && b.x > 40 && b.y > 60 && b.x + b.width < vp.width - 40 && b.y + b.height < vp.height - 60) {
      target = { b, slug: await overlays.nth(i).getAttribute("data-slug") };
      break;
    }
  }
  if (!target && n) target = { b: await overlays.first().boundingBox(), slug: await overlays.first().getAttribute("data-slug") };
  summary[`${name}.room`] = target?.slug ?? null;
  if (!target?.b) {
    errors.push(`${name}: no room overlay on screen`);
    await ctx.close();
    return;
  }
  const px = target.b.x + target.b.width / 2;
  const py = target.b.y + target.b.height * 0.7;
  if (!phone) {
    await page.mouse.move(px - 20, py - 20);
    await page.mouse.move(px, py, { steps: 4 });
    await page.waitForTimeout(700);
    await shot("5-hover-owner");
  }

  // 4. room transition burst -> strip, then inside the room
  const trFrames = [];
  if (phone) await page.touchscreen.tap(px, py);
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
    await page.waitForTimeout(1500);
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
