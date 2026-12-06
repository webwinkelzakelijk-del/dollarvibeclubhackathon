// C-8: frame strip of a zoom-in through the cloud layer (far -> in the clouds -> below), desktop + phone.
//   BASE_URL=http://localhost:3308 OUT=dir [QUALITY=high|medium|low] [ONLY=desk|phone] node e2e/cloud-shots.mjs
// Writes <name>-NN-y<altitude>.png per step and <name>-strip.png (5 frames picked across the pass) + stats.
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3308";
const OUT = process.env.OUT ?? "e2e/artifacts/clouds";
const Q = process.env.QUALITY ?? "high";
const ONLY = process.env.ONLY ?? "";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const report = {};
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text().slice(0, 400)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(5000);
  const probe = () =>
    page.evaluate(() => {
      const c = window.__vt3d?.clouds?.()?.state;
      const s = window.__vt3d?.stats;
      return { camY: Math.round(c?.camY ?? -1), inside: +(c?.inside ?? 0).toFixed(2), clouds: !!c?.visible, calls: s?.drawCalls ?? -1 };
    });
  const vp = page.viewportSize();
  const wheel = async (dy, n, wait = 1600) => {
    for (let i = 0; i < n; i++) {
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(110);
    }
    await page.waitForTimeout(wait);
  };
  const frames = [];
  // full-rate fps while forcing a draw every frame (clouds drawn at the far view, hidden at home)
  const fps = () =>
    page.evaluate(async () => {
      const rr = window.__vt3d.ctx.requestRender;
      let n = 0;
      const t0 = performance.now();
      await new Promise((res) => {
        const f = () => {
          rr();
          n++;
          if (performance.now() - t0 < 2500) requestAnimationFrame(f);
          else res();
        };
        requestAnimationFrame(f);
      });
      return Math.round((n / ((performance.now() - t0) / 1000)) * 10) / 10;
    });
  const fpsReport = {};
  const shot = async (tag) => {
    const p = await probe();
    const file = path.join(OUT, `${name}-${String(frames.length).padStart(2, "0")}-${tag}-y${p.camY}.png`);
    await page.screenshot({ path: file });
    frames.push({ file, ...p, tag });
  };
  await shot("home");
  fpsReport.home = await fps();
  await wheel(400, 14, 2600);
  await shot("far");
  fpsReport.far = await fps();
  // zoom in step by step through the layer
  for (let i = 0; i < 18; i++) {
    // mid-motion frame (the camera eases toward the wheel goal), then the settled one
    await wheel(-110, 1, 140);
    await shot("move");
    await page.waitForTimeout(1100);
    const p = await probe();
    await shot("in");
    if (p.camY < 900) break;
  }
  report[name] = { fps: fpsReport, frames: frames.map(({ file, ...r }) => ({ file: path.basename(file), ...r })) };
  // strip: far, two frames inside the layer (or the closest to it), the first clear frame below
  const zoom = frames.filter((f) => f.tag !== "home");
  const above = zoom.filter((f) => f.camY > 2300);
  const mist = zoom.filter((f) => f.camY <= 2300 && f.camY > 1300);
  const below = zoom.filter((f) => f.camY <= 1100 && f.tag === "in");
  const pick = [above[0], above[above.length - 1], mist[Math.floor(mist.length * 0.25)], mist[Math.floor(mist.length * 0.6)], mist[mist.length - 1], below[0]].filter(Boolean);
  const uniq = [...new Map(pick.map((f) => [f.file, f])).values()];
  const imgs = uniq.map((f) => ({ src: "data:image/png;base64," + fs.readFileSync(f.file).toString("base64"), label: `${f.tag} · y ${f.camY} m${f.inside ? ` · inside ${f.inside}` : ""}` }));
  const W = phone ? 260 : 480;
  const H = Math.round((W * vp.height) / vp.width);
  const sp = await ctx.newPage();
  await sp.setViewportSize({ width: imgs.length * (W + 8) + 8, height: H + 40 });
  await sp.setContent(
    `<body style="margin:0;background:#07090D;display:flex;gap:8px;padding:8px;font:12px monospace;color:#F4F1E9">${imgs
      .map((i) => `<figure style="margin:0"><img src="${i.src}" style="width:${W}px;height:${H}px;display:block"><figcaption>${i.label}</figcaption></figure>`)
      .join("")}</body>`,
  );
  await sp.screenshot({ path: path.join(OUT, `${name}-strip.png`) });
  await ctx.close();
}
if (!ONLY || ONLY.includes("desk")) await run("desk", { width: 1440, height: 900 }, false);
if (!ONLY || ONLY.includes("phone")) await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(JSON.stringify(report, null, 1));
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
