// C-10: day / dusk / night frames (home + far + flare close-up), an AUTO cycle strip, desktop + phone.
//   BASE_URL=http://localhost:3310 OUT=dir [QUALITY=high|medium|low] [ONLY=desk|phone] [TIMES=day,dusk,night] [CYCLE=1] node e2e/daynight-shots.mjs
// Writes <device>-<time>-<view>.png, <device>-strip.png (time x view grid), <device>-cycle-strip.png + stats JSON.
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3310";
const OUT = process.env.OUT ?? "e2e/artifacts/daynight";
const Q = process.env.QUALITY ?? "high";
const ONLY = process.env.ONLY ?? "";
const TIMES = (process.env.TIMES ?? "day,dusk,night").split(",");
const VIEWS = (process.env.VIEWS ?? "home,far,flare").split(",");
const CYCLE = process.env.CYCLE !== "0";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const report = {};

async function open(ctx, name, time) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text().slice(0, 400)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}&time=${time}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(4500);
  return page;
}
const probe = (page) =>
  page.evaluate(() => {
    const d = window.__vt3d?.daynight?.()?.state;
    const s = window.__vt3d?.stats;
    return { hour: +(d?.hour ?? -1).toFixed(2), day: +(d?.day ?? 0).toFixed(2), flare: +(d?.flare ?? 0).toFixed(2), sun: d?.sunNdc?.map((v) => +v.toFixed(2)), calls: s?.drawCalls ?? -1 };
  });

async function views(page, name, time, vp, out) {
  const wheel = async (dy, n, wait = 1800) => {
    for (let i = 0; i < n; i++) {
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(110);
    }
    await page.waitForTimeout(wait);
  };
  for (const v of VIEWS) {
    if (v === "far") await wheel(400, 10, 2600);
    if (v === "flare") {
      // back home, then zoom toward the upper left (where the sun sits) for a close-up of the flare
      await page.evaluate(() => window.__vt3d?.ctx && document.querySelector(".holo-hud") && null);
      await wheel(-400, 10, 2200);
      const s = await probe(page);
      const sx = ((s.sun?.[0] ?? -0.7) * 0.5 + 0.5) * vp.width;
      const sy = (0.5 - (s.sun?.[1] ?? 0.8) * 0.5) * vp.height;
      await page.mouse.move(sx, sy);
      await page.waitForTimeout(1200);
    }
    const p = await probe(page);
    const file = path.join(OUT, `${name}-${time}-${v}.png`);
    if (v === "flare") {
      const s = p.sun ?? [-0.7, 0.8];
      const cx = Math.max(0, Math.min(vp.width - 640, ((s[0] * 0.5 + 0.5) * vp.width) - 220));
      const cy = Math.max(0, Math.min(vp.height - 400, ((0.5 - s[1] * 0.5) * vp.height) - 120));
      await page.screenshot({ path: file, clip: { x: cx, y: cy, width: Math.min(640, vp.width), height: Math.min(400, vp.height) } });
    } else await page.screenshot({ path: file });
    out.push({ file, time, view: v, ...p });
  }
}

async function strip(_ctx, file, items, W, H, cols) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const imgs = items.map((f) => ({ src: "data:image/png;base64," + fs.readFileSync(f.file).toString("base64"), label: f.label }));
  const sp = await ctx.newPage();
  const rows = Math.ceil(imgs.length / cols);
  await sp.setViewportSize({ width: cols * (W + 8) + 8, height: rows * (H + 30) + 8 });
  await sp.setContent(
    `<body style="margin:0;background:#07090D;display:grid;grid-template-columns:repeat(${cols},${W}px);gap:8px;padding:8px;font:12px monospace;color:#F4F1E9">${imgs
      .map((i) => `<figure style="margin:0"><img src="${i.src}" style="width:${W}px;height:${H}px;object-fit:cover;display:block"><figcaption>${i.label}</figcaption></figure>`)
      .join("")}</body>`,
  );
  await sp.screenshot({ path: file, fullPage: true });
  await ctx.close();
}

async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const shots = [];
  for (const t of TIMES) {
    const page = await open(ctx, name, t);
    await views(page, name, t, viewport, shots);
    await page.close();
  }
  const W = phone ? 220 : 420;
  const H = Math.round((W * viewport.height) / viewport.width);
  const grid = shots.filter((s) => s.view !== "flare");
  if (grid.length) await strip(ctx, path.join(OUT, `${name}-strip.png`), grid.map((s) => ({ ...s, label: `${s.time} · ${s.view} · ${s.calls} calls` })), W, H, Math.max(1, VIEWS.filter((v) => v !== "flare").length));
  const cyc = [];
  if (CYCLE) {
    // AUTO cycle: hours across the day at the home view (the HUD's cycle runs the same clock)
    const page = await open(ctx, name, "6");
    for (const h of [6, 7.5, 10, 13, 16.5, 18, 18.75, 19.5, 21, 0]) {
      await page.evaluate((hh) => window.__vt3d?.daynight?.()?.setHour(hh, { instant: true }), h);
      await page.waitForTimeout(500);
      const file = path.join(OUT, `${name}-cycle-${String(h).replace(".", "_")}.png`);
      await page.screenshot({ path: file });
      cyc.push({ file, label: `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`, ...(await probe(page)) });
    }
    await page.close();
    await strip(ctx, path.join(OUT, `${name}-cycle-strip.png`), cyc, phone ? 160 : 300, Math.round(((phone ? 160 : 300) * viewport.height) / viewport.width), 5);
  }
  report[name] = { shots: shots.map(({ file, ...r }) => ({ file: path.basename(file), ...r })), cycle: cyc.map(({ file, ...r }) => ({ file: path.basename(file), ...r })) };
  await ctx.close();
}
if (!ONLY || ONLY.includes("desk")) await run("desk", { width: 1440, height: 900 }, false);
if (!ONLY || ONLY.includes("phone")) await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(JSON.stringify(report, null, 1));
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
