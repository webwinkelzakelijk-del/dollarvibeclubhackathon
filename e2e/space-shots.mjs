// R-1: stills of the walk-in brand space for several brands (share link -> close profile -> enter instantly).
//   BASE_URL=http://localhost:3401 SLUGS=tommyyipxyz,vestige OUT=dir PHONE=1 QS="&space=classic" node e2e/space-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3401";
const OUT = process.env.OUT ?? "e2e/artifacts/space";
const SLUGS = (process.env.SLUGS ?? "tommyyipxyz").split(",");
const QS = process.env.QS ?? "";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"] });
const phone = !!process.env.PHONE;
const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && !/Download the React|HMR/.test(m.text()) && errors.push(m.text().slice(0, 300)));
for (const slug of SLUGS) {
  await page.goto(`${BASE}/p/${slug}?world=holo${QS}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__vtSpace.enterSpace(undefined, { instant: true }));
  await page.waitForTimeout(1800);
  const st = await page.evaluate(() => ({ calls: window.__vt3d.stats.drawCalls, tris: window.__vt3d.stats.triangles, size: window.__vtSpace.spaceFrame()?.size, spots: window.__vtSpace.spots().length, seats: window.__vtSpace.seats().length, slots: window.__vtSpace.screenSlots().map((s) => s.id + ":" + s.kind) }));
  console.log(slug, JSON.stringify(st));
  await page.screenshot({ path: path.join(OUT, `${phone ? "phone" : "desktop"}-${slug}${QS ? "-q" : ""}.png`) });
}
await browser.close();
console.log(errors.length ? errors.slice(0, 10).join("\n") : "no console errors");
