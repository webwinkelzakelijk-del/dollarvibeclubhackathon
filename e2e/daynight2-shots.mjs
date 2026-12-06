// D-1: maquette by day / neon by night. Frames: day + night (home, close, far), the sweep (DAY -> NIGHT tap, frames
// while it runs + the reverse), the scrubber, phone. Shader / console errors are collected and printed.
//   BASE_URL=http://localhost:3501 OUT=dir [QUALITY=high|low] [ONLY=desk|phone|sweep] node e2e/daynight2-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3501";
const OUT = process.env.OUT ?? "e2e/artifacts/daynight2";
const Q = process.env.QUALITY ?? "high";
const ONLY = (process.env.ONLY ?? "desk,sweep,phone").split(",");
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const report = {};

async function open(ctx, name, time) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => (m.type() === "error" || /THREE\.WebGLProgram|shader/i.test(m.text())) && errors.push(`${name}: ${m.text().slice(0, 600)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}&time=${time}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(5000);
  return page;
}
const probe = (page) =>
  page.evaluate(() => {
    const d = window.__vt3d?.daynight?.()?.state;
    const s = window.__vt3d?.stats;
    return { hour: +(d?.hour ?? -1).toFixed(2), night: +(d?.night ?? -1).toFixed(2), shadow: d?.shadow, shadowRenders: d?.shadowRenders, calls: s?.drawCalls ?? -1 };
  });
const wheel = async (page, vp, dy, n, wait = 1800) => {
  for (let i = 0; i < n; i++) {
    await page.mouse.move(vp.width / 2, vp.height / 2);
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(110);
  }
  await page.waitForTimeout(wait);
};
async function shot(page, file) {
  await page.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 82 });
  report[file] = await probe(page);
}

if (ONLY.includes("desk")) {
  const vp = { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  for (const time of ["day", "night"]) {
    const page = await open(ctx, `desk-${time}`, time);
    await shot(page, `desk-${time}-home.jpg`);
    await wheel(page, vp, -400, 6, 2500);
    await shot(page, `desk-${time}-close.jpg`);
    await wheel(page, vp, 400, 16, 2800);
    await shot(page, `desk-${time}-far.jpg`);
    await page.close();
  }
  // time of day by shadow + light colour only: morning, noon, late afternoon
  for (const h of [8.5, 13, 17.5]) {
    const page = await open(ctx, `desk-h${h}`, String(h));
    await wheel(page, vp, -400, 5, 2500);
    await shot(page, `desk-hour-${h}.jpg`);
    await page.close();
  }
  await ctx.close();
}

if (ONLY.includes("sweep")) {
  const vp = { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await open(ctx, "sweep", "day");
  // the DAY -> NIGHT tap: frames while the terminator crosses the map
  await page.click(".dn-btn[title='Night']");
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(300);
    await shot(page, `sweep-dusk-${i}.jpg`);
  }
  await page.waitForTimeout(1200);
  await shot(page, `sweep-dusk-end.jpg`);
  // the scrubber: drag into the dusk sweep (19:15) -> half maquette, half neon, held
  await page.evaluate(() => window.__vt3d?.daynight?.()?.setHour(19.15, { instant: true }));
  await page.waitForTimeout(1500);
  await shot(page, `scrub-19-15.jpg`);
  const box = await page.locator(".dn-scrub").boundingBox();
  if (box) await page.screenshot({ path: path.join(OUT, "scrub-hud.jpg"), type: "jpeg", quality: 88, clip: { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 260), width: box.width + 40, height: box.height + 280 } });
  await page.evaluate(() => window.__vt3d?.daynight?.()?.setHour(6.5, { instant: true }));
  await page.waitForTimeout(1500);
  await shot(page, `scrub-06-30-dawn.jpg`);
  await page.close();
  await ctx.close();
}

if (ONLY.includes("phone")) {
  const vp = { width: 390, height: 844 };
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const time of ["day", "night", "19.2"]) {
    const page = await open(ctx, `phone-${time}`, time);
    await shot(page, `phone-${time}.jpg`);
    await page.close();
  }
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify({ report, errors }, null, 2));
console.log(JSON.stringify(report, null, 1));
if (errors.length) console.log("ERRORS:\n" + [...new Set(errors)].slice(0, 20).join("\n"));
