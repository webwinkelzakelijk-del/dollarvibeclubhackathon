// C-2: frames of the entry reveal (filler wave, traffic fade-in, brands build + sign flicker) stitched into a strip.
//   BASE_URL=http://localhost:3302 OUT=e2e/artifacts/c2 node e2e/c2-reveal-strip.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";
const BASE = process.env.BASE_URL ?? "http://localhost:3302";
const OUT = process.env.OUT ?? "e2e/artifacts/c2";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
await page.goto(`${BASE}/?world=holo&boot=0&quality=high`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
const files = [];
for (let i = 0; i < 9; i++) {
  const f = path.join(OUT, `reveal-${i}.png`);
  await page.screenshot({ path: f });
  files.push(f);
  await page.waitForTimeout(480);
}
const h = 300;
const imgs = await Promise.all(files.map((f) => sharp(f).resize({ height: h }).toBuffer()));
const w = Math.round((1440 / 900) * h);
await sharp({ create: { width: w * imgs.length, height: h, channels: 3, background: "#000" } })
  .composite(imgs.map((input, i) => ({ input, left: i * w, top: 0 })))
  .png()
  .toFile(path.join(OUT, "reveal-strip.png"));
await browser.close();
console.log("ok");
