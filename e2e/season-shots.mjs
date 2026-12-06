// F-2 seasons: live toggle proof with TWO browser contexts (admin flips the season, a viewer's world follows over SSE
// without a reload) + screenshots: world (home, close, tree, far), HUD, menu, admin, boot line, off again.
//   BASE_URL=http://localhost:3503 OUT=docs/holo/season [QUALITY=high] node e2e/season-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3503";
const OUT = process.env.OUT ?? "e2e/artifacts/season";
const Q = process.env.QUALITY ?? "high";
const PW = process.env.SEED_PASSWORD ?? "vibetribe-demo";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const log = (...a) => console.log("[season]", ...a);
const results = {};

// ---- admin context ----
const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const ap = await admin.newPage();
ap.on("pageerror", (e) => errors.push(`admin: ${e.message}`));
const login = await ap.request.post(`${BASE}/api/auth/login`, { data: { username: "admin", password: PW } });
if (!login.ok()) throw new Error(`login ${login.status()}`);
const setSeason = async (season) => {
  const r = await ap.request.post(`${BASE}/api/season`, { data: { season } });
  if (!r.ok()) throw new Error(`season ${season}: ${r.status()} ${await r.text()}`);
  return r.json();
};
await setSeason("none");

// ---- viewer context ----
const viewer = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const vp = await viewer.newPage();
vp.on("pageerror", (e) => errors.push(`viewer: ${e.message}`));
vp.on("console", (m) => m.type() === "error" && errors.push(`viewer: ${m.text().slice(0, 300)}`));
await vp.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
await vp.goto(`${BASE}/?world=holo&boot=0&quality=${Q}`, { waitUntil: "domcontentloaded" });
await vp.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
await vp.waitForTimeout(5000);
const shot = async (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const calls = () => vp.evaluate(() => window.__vt3d?.stats?.drawCalls ?? null);
await shot(vp, "0-off-home");
results.callsOff = await calls();
const loads = [];
vp.on("framenavigated", (f) => f === vp.mainFrame() && loads.push(f.url()));

// ---- admin turns Christmas on: the viewer follows live ----
const t0 = Date.now();
await setSeason("christmas");
await vp.waitForFunction(() => document.documentElement.classList.contains("season-christmas"), null, { timeout: 15000 });
results.liveOnMs = Date.now() - t0;
await vp.waitForFunction(() => window.__vtSeasonWorld?.stats?.().fade === 1, null, { timeout: 15000 });
await vp.waitForTimeout(1200);
results.callsOn = await calls();
results.statsOn = await vp.evaluate(() => window.__vtSeasonWorld.stats());
await shot(vp, "1-on-home");
// close-ups: the tree on the Tribe Center, a brand with its wreath, street lights
await vp.evaluate(() => window.__vtSeasonWorld.fly(0, 0, 480, 1));
await vp.waitForTimeout(2500);
await shot(vp, "2-tree");
const brand = await vp.evaluate(() => {
  const ov = document.querySelector(".vt-tile-overlay[data-slug]");
  return ov?.getAttribute("data-slug") ?? null;
});
log("brand overlay", brand);
await vp.evaluate(() => window.__vtSeasonWorld.fly(150, -110, 160, 0.9));
await vp.waitForTimeout(2500);
await shot(vp, "3-brands-close");
await vp.evaluate(() => window.__vtSeasonWorld.fly(0, 0, 2600, 0.6));
await vp.waitForTimeout(2500);
await shot(vp, "4-far");
await vp.evaluate(() => document.querySelector('[aria-label="Recentre the map"]')?.click());
await vp.waitForTimeout(2500);
// HUD crop (top-left: hat + ribbon)
await vp.screenshot({ path: path.join(OUT, "5-hud-logo.png"), clip: { x: 0, y: 0, width: 520, height: 110 } });
// menu
const menuBtn = vp.locator(".holo-topbar-menu").first();
if (await menuBtn.count()) {
  await menuBtn.click();
  await vp.waitForTimeout(1200);
  await shot(vp, "6-menu");
  await vp.keyboard.press("Escape");
  await vp.waitForTimeout(600);
}
// admin page
await ap.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
await ap.waitForSelector("[data-testid=season-admin]", { timeout: 60000 });
await ap.waitForTimeout(800);
await ap.screenshot({ path: path.join(OUT, "7-admin.png"), clip: { x: 0, y: 0, width: 1440, height: 260 } });

// ---- admin turns it off from the /admin UI: the viewer is back to normal, no trace ----
const t1 = Date.now();
await ap.locator('[data-season-option="none"]').click();
await vp.waitForFunction(() => !document.documentElement.classList.contains("season-christmas"), null, { timeout: 15000 });
results.liveOffMs = Date.now() - t1;
await vp.waitForFunction(() => window.__vtSeasonWorld?.stats?.().visible === false, null, { timeout: 15000 });
await vp.waitForTimeout(1500);
results.callsOffAgain = await calls();
results.statsOff = await vp.evaluate(() => window.__vtSeasonWorld.stats());
results.htmlOff = await vp.evaluate(() => ({ cls: document.documentElement.className.includes("season"), data: document.documentElement.dataset.season ?? null }));
await shot(vp, "8-off-again-home");
await ap.screenshot({ path: path.join(OUT, "7b-admin-off.png"), clip: { x: 0, y: 0, width: 1440, height: 260 } });
results.reloads = loads.length;

// ---- boot line (season on, fresh viewer with the CRT intro) ----
await setSeason("christmas");
const bootCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const bp = await bootCtx.newPage();
await bp.goto(`${BASE}/?world=holo&boot=1&quality=${Q}`, { waitUntil: "domcontentloaded" });
for (const ms of [6800]) {
  await bp.waitForTimeout(ms);
  await bp.screenshot({ path: path.join(OUT, `9-boot-${ms}.png`) });
}
// how-to (home screen) after the boot
await bp.keyboard.press("Enter").catch(() => null);
await bp.waitForSelector(".holo-howto", { timeout: 30000 }).catch(() => null);
await bp.waitForTimeout(1500);
await bp.screenshot({ path: path.join(OUT, "10-howto.png") });
// phone
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const pp = await phone.newPage();
await pp.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
await pp.goto(`${BASE}/?world=holo&boot=0&quality=${Q}`, { waitUntil: "domcontentloaded" });
await pp.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
await pp.waitForTimeout(6000);
await pp.screenshot({ path: path.join(OUT, "11-phone.png") });
// a content page
await ap.goto(`${BASE}/pricing`, { waitUntil: "domcontentloaded" });
await ap.waitForTimeout(1500);
await ap.screenshot({ path: path.join(OUT, "12-page.png"), clip: { x: 0, y: 0, width: 1440, height: 500 } });
if (process.env.KEEP !== "1") await setSeason("none");

console.log(JSON.stringify(results, null, 2));
if (errors.length) console.log("ERRORS\n" + errors.join("\n"));
await browser.close();
