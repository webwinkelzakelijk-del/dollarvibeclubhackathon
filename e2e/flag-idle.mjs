// FLAGS render-on-demand check: frames drawn per second with nothing moving (home view and a close-up), flags on
// vs ?flags=0, at a quality, over 6 s from 4 s after ready. Low: must be 0 (no ambient loop); other tiers: no more
// than the same page without flags (the ambient loop).   BASE_URL=... [QUALITY=low] node e2e/flag-idle.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3701";
const Q = process.env.QUALITY ?? "low";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const out = {};
let bad = false;
for (const flags of ["1", "0"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}&flags=${flags}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 180000 });
  const idle = async () => {
    await page.mouse.move(5, 450); // pointer off the buildings (no hover)
    await page.waitForTimeout(4000);
    const f0 = await page.evaluate(() => window.__vt3d.stats.frames);
    await page.waitForTimeout(6000);
    const f1 = await page.evaluate(() => window.__vt3d.stats.frames);
    return Math.round(((f1 - f0) / 6) * 10) / 10;
  };
  const r = { home: await idle() };
  if (flags === "1") {
    const slug = await page.evaluate(() => window.__vtFlags.audit().flags[0].slug);
    await page.evaluate((s) => window.__vtFlags.look(s, 260), slug);
    r.close = await idle();
  }
  out[`flags=${flags}`] = r;
  await ctx.close();
}
// low: no frames at all while idle (close-up included), and never more than the same page without flags
const on = out["flags=1"], off = out["flags=0"];
if (Q === "low" && (on.home > 0 || on.close > 0)) bad = true;
if (on.home > off.home + (Q === "low" ? 0 : 1.5)) bad = true;
await browser.close();
console.log(`idle fps at quality=${Q}:`, JSON.stringify(out));
process.exit(bad ? 1 : 0);
