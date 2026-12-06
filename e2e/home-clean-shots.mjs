// HOME 3 (clean, film strip): boot -> home (desktop 1440x900 + phone 390x844) -> the strip moving -> the dive into the
// district -> (fresh page) the dive into a brand frame -> its room view. Saves PNGs to OUT.
//   BASE_URL=http://localhost:3801 OUT=docs/holo/home-clean node e2e/home-clean-shots.mjs
//   ONLY=desk|phone|brand to run one part
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3801";
const OUT = process.env.OUT ?? "docs/holo/home-clean";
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
  await page.waitForSelector(".vt-home.is-on", { timeout: 120000 });
  await wait(page, 2800);
}
const progress = (page) => page.evaluate(() => window.__vtHome?.strip()?.progress() ?? 1);
async function diveShots(page, shot, prefix) {
  const ps = [0.25, 0.55, 0.8, 0.95];
  let k = 0;
  for (let i = 0; i < 120 && k < ps.length; i++) {
    const p = await progress(page);
    if (p >= ps[k]) {
      await shot(`${prefix}-${k + 1}-p${Math.round(ps[k] * 100)}`);
      k++;
    }
    await wait(page, 30);
  }
  await page.waitForSelector(".vt-home", { state: "detached", timeout: 15000 }).catch(() => errors.push(`${prefix}: home did not commit`));
}

async function desktop() {
  const viewport = { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`desk: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`desk: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `desk-${n}.png`) });
  await toHome(page, false, viewport);
  await page.mouse.move(viewport.width * 0.62, viewport.height * 0.4, { steps: 6 });
  await wait(page, 600);
  await shot("1-home");
  const fps = await page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => (performance.now() - t0 < 2000 ? (n++, requestAnimationFrame(f)) : res(n / 2));
        requestAnimationFrame(f);
      }),
  );
  console.log(`desk home fps ~${fps}`);
  // the strip moving: arrow, mid-move, settled, a drag
  await page.click(".vt-home-arrow[aria-label=Next]");
  await wait(page, 260);
  await shot("2-strip-moving");
  await wait(page, 1200);
  await shot("3-strip-next");
  await page.mouse.move(900, 560);
  await page.mouse.down();
  await page.mouse.move(700, 565, { steps: 8 });
  await shot("4-strip-drag");
  await page.mouse.move(520, 570, { steps: 8 });
  await page.mouse.up();
  await wait(page, 1400);
  await shot("5-strip-after-drag");
  // back to the district frame and dive (Enter)
  await page.evaluate(() => window.__vtHome.go(0));
  await wait(page, 1300);
  await page.keyboard.press("Enter");
  await diveShots(page, shot, "6-dive-district");
  await wait(page, 1800);
  await shot("7-district-landed");
  await ctx.close();
}

async function brand() {
  const viewport = { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`brand: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`brand: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `brand-${n}.png`) });
  await toHome(page, false, viewport);
  await page.evaluate(() => window.__vtHome.go(2));
  await wait(page, 1500);
  await shot("1-frame");
  // click the active frame (screen centre of the strip's front)
  await page.mouse.click(viewport.width / 2, viewport.height * 0.6);
  await diveShots(page, shot, "2-dive");
  await wait(page, 600);
  await shot("3-handover");
  await wait(page, 3200);
  await shot("4-room");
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
  await shot("1-home");
  await page.evaluate(() => window.__vtHome.go(1));
  await wait(page, 300);
  await shot("2-strip-moving");
  await wait(page, 1300);
  await shot("3-strip-next");
  await page.evaluate(() => window.__vtHome.go(0));
  await wait(page, 1300);
  await page.tap(".vt-home-line");
  await diveShots(page, shot, "4-dive-district");
  await wait(page, 1800);
  await shot("5-district-landed");
  await ctx.close();
}

try {
  if (!ONLY || ONLY === "desk") await desktop();
  if (!ONLY || ONLY === "brand") await brand();
  if (!ONLY || ONLY === "phone") await phone();
} finally {
  await browser.close();
}
const real = errors.filter((e) => !/favicon|ERR_ABORTED|net::ERR|Failed to load resource/.test(e));
console.log(real.length ? `ERRORS:\n${real.join("\n")}` : "no page errors");
