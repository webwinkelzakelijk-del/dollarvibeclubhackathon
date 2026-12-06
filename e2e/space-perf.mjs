// R-1: fps inside the walk-in space while walking (quality=low, 4x CPU throttle by default).
//   BASE_URL=http://localhost:3401 SLUG=hey-quad CPU=4 QUALITY=low node e2e/space-perf.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3401";
const SLUG = process.env.SLUG ?? "hey-quad";
const CPU = Number(process.env.CPU ?? 4);
const QUALITY = process.env.QUALITY ?? "low";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}/p/${SLUG}?world=holo&quality=${QUALITY}&live=0${process.env.QS ?? ""}`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
await page.waitForTimeout(2500);
await page.keyboard.press("Escape");
await page.waitForTimeout(500);
await page.evaluate(() => window.__vtSpace.enterSpace(undefined, { instant: true }));
await page.waitForTimeout(1500);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
await page.keyboard.down("w");
const r = await page.evaluate(
  () =>
    new Promise((res) => {
      const ts = [];
      let last = performance.now();
      const t0 = last;
      const f = (t) => {
        ts.push(t - last);
        last = t;
        if (t - t0 < 4000) requestAnimationFrame(f);
        else {
          ts.sort((a, b) => a - b);
          res({ frames: ts.length, avgFps: Math.round((ts.length / (t - t0)) * 1000), p95ms: Math.round(ts[Math.floor(ts.length * 0.95)] * 10) / 10, drawCalls: window.__vt3d.stats.drawCalls, tris: window.__vt3d.stats.triangles, tier: document.documentElement.dataset.holoTier });
        }
      };
      requestAnimationFrame(f);
    }),
);
await page.keyboard.up("w");
console.log(SLUG, `cpu x${CPU}`, QUALITY, JSON.stringify(r));
await browser.close();
