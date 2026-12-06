// H-TV: boot -> HOME TV -> the dive into the glass (5 frames) -> the map above the clouds -> down through them,
// grain close-ups (100 % crops), phone (tap + swipe). Frame strips in OUT (+ contact sheets via contact-sheet.py).
//   BASE_URL=http://localhost:3601 OUT=e2e/artifacts/tv node e2e/tv-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3601";
const OUT = process.env.OUT ?? "e2e/artifacts/tv";
const ONLY = process.env.ONLY ?? "";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const wait = (p, ms) => p.waitForTimeout(ms);

async function toHome(page, phone, viewport) {
  await page.goto(`${BASE}/?boot=1&home=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".holo-boot", { timeout: 120000 });
  const live = page.locator(".holo-boot .holo-sr[aria-live]");
  for (let i = 0; i < 900; i++) {
    const t = (await live.textContent().catch(() => "")) ?? "";
    if (/Loaded/.test(t)) break;
    await wait(page, 100);
  }
  await wait(page, 300);
  if (phone) await page.mouse.click(viewport.width / 2, viewport.height / 2);
  else await page.keyboard.press("Enter");
  await page.waitForSelector(".vt-home", { timeout: 15000 });
  await page.waitForSelector(".vt-home.is-tv-on", { timeout: 120000 });
  await wait(page, 2600);
}
const driveTo = async (page, p) => {
  await page.evaluate((p) => window.__vtHomeTv?.setTarget(p), p);
  for (let i = 0; i < 60; i++) {
    const e = await page.evaluate(() => window.__vtHomeTv?.progress() ?? 1);
    if (Math.abs(e - p) < 0.004) break;
    await wait(page, 50);
  }
  await wait(page, 120);
};

async function desktop() {
  const viewport = { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`desk: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`desk: ${m.text()}`));
  const shot = (n, clip) => page.screenshot({ path: path.join(OUT, `desk-${n}.png`), ...(clip ? { clip } : {}) });
  await toHome(page, false, viewport);
  await page.mouse.move(viewport.width * 0.8, viewport.height * 0.3, { steps: 6 });
  await wait(page, 900);
  await shot("0-home");
  await shot("0-home-grain-100", { x: 120, y: 620, width: 360, height: 220 });
  await shot("0-home-tv-100", { x: 760, y: 170, width: 600, height: 520 });
  // the dive, frame by frame (progress driven directly so the strip is deterministic)
  const ps = [0.2, 0.45, 0.65, 0.82, 0.95];
  for (let i = 0; i < ps.length; i++) {
    await driveTo(page, ps[i]);
    await shot(`1-dive-${i + 1}-p${Math.round(ps[i] * 100)}`);
  }
  // reversible: back up
  await driveTo(page, 0.3);
  await shot("1-dive-back-p30");
  // and the real input: wheel down to the end (commit)
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(0, 120);
    await wait(page, 40);
  }
  await page.waitForSelector(".vt-home", { state: "detached", timeout: 15000 }).catch(() => errors.push("desk: home did not commit"));
  await wait(page, 60);
  await shot("2-handover");
  await wait(page, 1400);
  // first visit: the how-to sits over the map; dismiss it
  const howto = page.locator(".holo-howto button, [data-howto-enter]").first();
  if (await howto.isVisible().catch(() => false)) {
    await shot("2-above-clouds-howto");
    await howto.click().catch(() => {});
    await wait(page, 900);
  }
  await shot("3-above-clouds");
  await shot("3-map-grain-100", { x: 540, y: 340, width: 360, height: 220 });
  // descend through the clouds (the map: wheel up = zoom in)
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, -100);
      await wait(page, 50);
    }
    await wait(page, 600);
    await shot(`4-descend-${k + 1}`);
  }
  const stats = await page.evaluate(() => ({ grain: document.documentElement.getAttribute("data-grain"), tier: document.documentElement.getAttribute("data-holo-tier"), draws: window.__vt3d?.stats?.drawCalls }));
  console.log("desk", JSON.stringify(stats));
  await ctx.close();
}

async function phone() {
  const viewport = { width: 390, height: 844 };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`phone: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`phone: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `phone-${n}.png`) });
  await toHome(page, true, viewport);
  await shot("0-home");
  for (const p of [0.4, 0.75, 0.92]) {
    await driveTo(page, p);
    await shot(`1-dive-p${Math.round(p * 100)}`);
  }
  await driveTo(page, 0);
  await wait(page, 300);
  // tap ENTER THE DISTRICT
  await page.getByRole("button", { name: /enter the district/i }).tap();
  await page.waitForSelector(".vt-home", { state: "detached", timeout: 15000 }).catch(() => errors.push("phone: home did not commit"));
  await wait(page, 1500);
  await shot("2-above-clouds");
  await ctx.close();
}

if (!ONLY || ONLY === "desk") await desktop();
if (!ONLY || ONLY === "phone") await phone();
await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no errors");
