// Storefront shots: the city at the default (home) view, mid zoom, close-ups of storefronts, day + night, phone.
//   BASE_URL=http://localhost:3901 OUT=docs/holo/stores [TIMES=night,day] [CLOSE=slug1,slug2] [ONLY=desk|phone] node e2e/store-shots.mjs
// Writes JPGs (<device>-<time>-<view>.jpg) + stats.json (draw calls per view, page errors).
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3901";
const OUT = process.env.OUT ?? "docs/holo/stores";
const Q = process.env.QUALITY ?? "high";
const TIMES = (process.env.TIMES ?? "night,day").split(",");
const ONLY = process.env.ONLY ?? "";
const NCLOSE = +(process.env.NCLOSE ?? 6);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const stats = [];
const world = await (await fetch(`${BASE}/api/world`)).json();
const rooms = Array.isArray(world) ? world : world.rooms;
const close = (process.env.CLOSE ? process.env.CLOSE.split(",") : rooms.map((r) => r.slug)).slice(0, NCLOSE);

async function open(ctx, name, time) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text().slice(0, 300)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}&time=${time}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(5000);
  return page;
}
const calls = (page) => page.evaluate(() => window.__vt3d?.stats?.drawCalls ?? -1);
const mpp = (page) => page.evaluate(() => window.__vt3d?.ctx?.scene?.getObjectByName("holo-blocks:labels")?.material?.uniforms?.uFocusDist?.value ?? -1);
async function shot(page, file, extra = {}) {
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  stats.push({ file: path.basename(file), calls: await calls(page), mpp: Math.round(await mpp(page)), ...extra });
}
async function wheel(page, vp, dy, n, wait = 2200) {
  for (let i = 0; i < n; i++) {
    await page.mouse.move(vp.width / 2, vp.height / 2);
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(110);
  }
  await page.waitForTimeout(wait);
}

const devices = [
  { name: "desk", vp: { width: 1440, height: 900 }, dpr: 1, touch: false },
  { name: "phone", vp: { width: 390, height: 844 }, dpr: 2, touch: true },
].filter((d) => !ONLY || d.name === ONLY);

for (const d of devices) {
  for (const time of TIMES) {
    const ctx = await browser.newContext({ viewport: d.vp, deviceScaleFactor: d.dpr, hasTouch: d.touch, isMobile: d.touch });
    const page = await open(ctx, `${d.name}-${time}`, time);
    await shot(page, path.join(OUT, `${d.name}-${time}-home.jpg`), { view: "home" });
    if (d.name === "desk") {
      // mid zoom: two wheel steps in toward the centre
      await wheel(page, d.vp, -300, +(process.env.MIDSTEPS ?? 2));
      await shot(page, path.join(OUT, `${d.name}-${time}-mid.jpg`), { view: "mid" });
      // close-ups: fly to each storefront (3/4 view from the front, i.e. the home heading)
      await page.mouse.move(d.vp.width / 2, 22); // over the top bar: no building hover
      for (const slug of close) {
        await page.evaluate(async (a) => {
          const s = a.slug;
          const b = window.__vt3d.blocks();
          const i = b.info(s);
          if (!i) return;
          void b.flyToBrand(s); // marks the brand as the spot (its shopfront stays clear), then our own framing
          // aim at the shopfront (fascia height, front face), from the home heading at the steepest 3/4 tilt
          await window.__vt3d.camera3.flyTo({ x: i.base.x, y: i.base.y + 12, z: i.base.z + i.d / 2 }, { distance: a.dist, tilt: 1, ms: 700 });
        }, { slug, dist: +(process.env.CLOSEDIST ?? 150) });
        await page.waitForTimeout(1800);
        await shot(page, path.join(OUT, `${d.name}-${time}-close-${slug}.jpg`), { view: "close", slug });
      }
    }
    await ctx.close();
  }
}
fs.writeFileSync(path.join(OUT, "stats.json"), JSON.stringify({ stats, errors }, null, 2));
console.log(JSON.stringify({ stats: stats.map((s) => `${s.file}: ${s.calls}`), errors: errors.slice(0, 20) }, null, 1));
await browser.close();
