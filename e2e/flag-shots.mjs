// FLAGS: screenshots of the rooftop brand flags (overview, close-up frame strip, day + night) and the stats probe.
//   BASE_URL=http://localhost:3701 OUT=docs/holo/flags [QUALITY=high|medium|low] [TIME=night|day] [ONLY=overview,close,strip,phone] node e2e/flag-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3701";
const OUT = process.env.OUT ?? "e2e/artifacts/flags";
const Q = process.env.QUALITY ?? "high";
const TIME = process.env.TIME ?? "";
const ONLY = (process.env.ONLY ?? "overview,close,strip").split(",");
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const report = {};

async function open(viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text().slice(0, 300)}`));
  await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}${TIME ? `&time=${TIME}` : ""}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 180000 });
  await page.waitForTimeout(4500);
  return { ctx, page };
}
const tag = TIME || "default";

const { ctx, page } = await open({ width: 1440, height: 900 }, false);
if (ONLY.includes("overview")) {
  await page.screenshot({ path: path.join(OUT, `overview-home-${tag}.png`) });
  report.home = await page.evaluate(() => ({ stats: window.__vtFlags?.stats(), calls: window.__vt3d?.stats?.drawCalls, overlaps: window.__vtFlags?.audit().overlaps }));
  // a mid zoom over the brand ring
  const first = await page.evaluate(() => window.__vtFlags?.audit().flags.map((f) => f.slug) ?? []);
  await page.evaluate((s) => window.__vtFlags?.look?.(s, 700), process.env.MID_SLUG ?? first[2]);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, `overview-mid-${tag}.png`) });
  report.mid = await page.evaluate(() => ({ stats: window.__vtFlags?.stats(), overlaps: window.__vtFlags?.audit().overlaps }));
}
if (ONLY.includes("close") || ONLY.includes("strip")) {
  const slugs = await page.evaluate(() => window.__vtFlags?.audit().flags.map((f) => f.slug) ?? []);
  const slug = process.env.SLUG ?? slugs[0];
  await page.evaluate(([s, d]) => window.__vtFlags?.look?.(s, d), [slug, Number(process.env.DIST ?? 300)]);
  await page.waitForTimeout(3200);
  await page.screenshot({ path: path.join(OUT, `close-${slug}-${tag}.png`) });
  report.close = await page.evaluate(() => ({ stats: window.__vtFlags?.stats(), overlaps: window.__vtFlags?.audit().overlaps }));
  if (ONLY.includes("strip")) {
    // frame strip: the flag's screen box, 6 frames 160 ms apart
    const box = await page.evaluate((s) => window.__vtFlags?.audit().flags.find((f) => f.slug === s)?.rect ?? null, slug);
    const frames = [];
    for (let i = 0; i < 6; i++) {
      const f = path.join(OUT, `strip-${i}.png`);
      const pad = 30;
      const clip = box
        ? { x: Math.max(0, box.x0 - pad), y: Math.max(0, box.y0 - pad), width: Math.min(1440, box.x1 - box.x0 + pad * 2), height: Math.min(900, box.y1 - box.y0 + pad * 2) }
        : { x: 520, y: 250, width: 400, height: 300 };
      await page.screenshot({ path: f, clip });
      frames.push(f);
      await page.waitForTimeout(160);
    }
    const imgs = frames.map((f) => "data:image/png;base64," + fs.readFileSync(f).toString("base64"));
    const sp = await ctx.newPage();
    await sp.setViewportSize({ width: 1500, height: 420 });
    await sp.setContent(`<body style="margin:0;background:#07090D;display:flex;gap:6px;padding:6px;flex-wrap:wrap">${imgs.map((s) => `<img src="${s}" style="height:190px">`).join("")}</body>`);
    await sp.screenshot({ path: path.join(OUT, `close-strip-${tag}.png`), fullPage: true });
    for (const f of frames) fs.unlinkSync(f);
  }
}
await ctx.close();
if (ONLY.includes("phone")) {
  const p = await open({ width: 390, height: 844 }, true);
  await p.page.screenshot({ path: path.join(OUT, `phone-home-${tag}.png`) });
  report.phone = await p.page.evaluate(() => ({ stats: window.__vtFlags?.stats(), overlaps: window.__vtFlags?.audit().overlaps }));
  await p.ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
