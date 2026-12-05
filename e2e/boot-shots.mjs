// C-1: frame strip of the CRT intro (power-on, plotting ~50%, 100% prompt, match-cut, after the cut).
//   BASE_URL=http://localhost:3301 OUT=dir node e2e/boot-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3301";
const OUT = process.env.OUT ?? "e2e/artifacts/boot";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) });
  await page.goto(`${BASE}/?world=holo&boot=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".holo-boot", { timeout: 60000 });
  await page.waitForTimeout(520);
  await shot("1-power-on");
  const live = page.locator(".holo-boot .holo-sr[aria-live]");
  for (let i = 0; i < 200; i++) {
    const t = (await live.textContent().catch(() => "")) ?? "";
    const m = t.match(/(\d+)%/);
    if (m && +m[1] >= 50) break;
    await page.waitForTimeout(50);
  }
  await shot("2-plotting-50");
  for (let i = 0; i < 400; i++) {
    const t = (await live.textContent().catch(() => "")) ?? "";
    if (/Loaded/.test(t)) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(700);
  await shot("3-ready-100");
  if (phone) await page.mouse.click(viewport.width / 2, viewport.height / 2);
  else await page.keyboard.press("Enter");
  await page.waitForTimeout(650);
  await shot("4-match-cut");
  await page.waitForTimeout(500);
  await shot("5-cut-landed");
  await page.waitForTimeout(1500);
  await shot("6-after");
  await ctx.close();
}
await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
