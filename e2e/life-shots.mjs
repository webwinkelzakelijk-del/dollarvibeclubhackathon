// F-1 LIVING CITY screenshots: the city feed ticker, presence pulses + headcount chips (real presence beats through
// POST /api/life/presence), a visitor trail, the construction spectacle (window.__vtLife.construct on a live
// building), the billboard takeover and a ticker click (fly to the building). Desktop + 390 px phone.
//   BASE_URL=http://localhost:3502 OUT=e2e/artifacts/life node e2e/life-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3502";
const OUT = process.env.OUT ?? "e2e/artifacts/life";
const REDUCED = !!process.env.REDUCED;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function beat(clientId, room, prev = null) {
  await fetch(`${BASE}/api/life/presence`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ clientId, room, prev }) });
}

async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, reducedMotion: REDUCED ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) });
  await page.goto(`${BASE}/?boot=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector(".hw-root")?.classList.contains("is-ready") && !!window.__vtLife, null, { timeout: 90_000 });
  await sleep(3500);
  await shot("1-home-ticker");

  // real presence: three visitors walk into VITAL, one into Hey Quad (trails + pulses + chips + ticker)
  await beat("lifeshotA1", "vital");
  await sleep(250);
  await beat("lifeshotB2", "vital");
  await beat("lifeshotC3", "vital");
  await beat("lifeshotD4", "hey-quad");
  await sleep(900);
  await shot("2-trails");
  await sleep(1600);
  await shot("3-pulses");
  // closer: fly to VITAL through the ticker (click the presence item)
  const btn = page.locator(".life-tk-item:not([aria-hidden]) .life-tk-btn", { hasText: "VITAL" }).first();
  if (await btn.count()) await btn.click({ force: true });
  await sleep(2600);
  await shot("4-flown-vital");
  const stats = await page.evaluate(() => ({ presence: window.__vtLife.presence(), stats: window.__vtLife.stats(), feed: window.__vtLife.feed().map((x) => x.text) }));
  console.log(name, JSON.stringify(stats));

  // construction spectacle on breezedeploy (the full room.placed path on a live building: build + takeover + toasts)
  const fly = page.locator(".life-tk-item:not([aria-hidden]) .life-tk-btn", { hasText: "breezedeploy" }).first();
  if (await fly.count()) await fly.click({ force: true });
  await sleep(2400);
  const t0 = Date.now();
  await page.evaluate(() => window.__vtLife.spectacle("breezedeploy"));
  const at = async (sec, n) => {
    const wait = t0 + sec * 1000 - Date.now();
    if (wait > 0) await sleep(wait);
    await shot(n);
  };
  await at(0.6, "5-build-0");
  await at(2.4, "5-build-1");
  await at(4.4, "5-build-2");
  for (let i = 0; i < 6; i++) await at(6.3 + i * 0.4, `5-build-3${i}`);
  await at(9.6, "5-build-4");
  await at(12, "5-build-5");
  // the city screens announce the new neighbour: pull out a bit
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel(0, 300);
    await sleep(120);
  }
  await sleep(1800);
  await shot("6-takeover-home");
  // leave again
  for (const c of ["lifeshotA1", "lifeshotB2", "lifeshotC3", "lifeshotD4"]) await beat(c, null, "vital");
  await ctx.close();
}

await run("desktop", { width: 1440, height: 900 }, false);
await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.join("\n") : "no page errors");
