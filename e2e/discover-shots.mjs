// F-3 discovery + return loops: screenshots + a functional check of the guided tour, follow alerts and Tribe Charts.
//   BASE_URL=http://localhost:3504 OUT=e2e/artifacts/discover node e2e/discover-shots.mjs
// 1. first visit: how-to shows "Take the tour / Start here" -> tour: hub, stop 1, stop 2 (desktop)
// 2. judge1 signs in, follows 3 brands, casts votes; an admin schedules a launch 9 min out for a followed brand and
//    posts an update -> alert toast, bell badge, inbox, pins over followed buildings (blink)
// 3. Tribe Charts panel; 4. phone 390 px: tour card + dock + charts
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3504";
const OUT = process.env.OUT ?? "e2e/artifacts/discover";
const PW = process.env.SEED_PASSWORD ?? "vibetribe-demo";
/** PART=1,2,4 runs only those sections */
const PARTS = new Set((process.env.PART ?? "1,2,4").split(","));
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const checks = [];
const ok = (name, pass, info = "") => {
  checks.push({ name, pass, info });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${info ? ` (${info})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ctxFor(viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|404|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
}
async function login(ctx, username) {
  const r = await ctx.request.post(`${BASE}/api/auth/login`, { data: { username, password: PW } });
  if (!r.ok()) throw new Error(`login ${username}: ${r.status()} ${await r.text()}`);
}
async function waitMap(page) {
  await page.waitForFunction(() => document.querySelector(".hw-root.is-ready") && !document.querySelector(".hw-root.is-entry"), null, { timeout: 60_000 });
  await page.waitForSelector(".dsc-dock", { timeout: 30_000, state: "attached" });
  await sleep(1500);
}

/* ------------------------------------------------------------------ 1. first visit + tour (desktop) */
if (PARTS.has("1")) {
  const { ctx, page } = await ctxFor({ width: 1440, height: 900 }, false);
  await page.goto(`${BASE}/?boot=1`, { waitUntil: "domcontentloaded" });
  // skip the CRT boot as a visitor would (any key), then the how-to shows the tour button
  for (let i = 0; i < 80 && !(await page.$(".holo-howto")); i++) {
    if (i % 6 === 5 && !(await page.$(".holo-howto"))) await page.keyboard.press("Enter").catch(() => {});
    await sleep(500);
  }
  const tourBtn = await page.waitForSelector(".holo-howto-tour", { timeout: 30_000 }).catch(() => null);
  ok("how-to shows Take the tour", !!tourBtn);
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, "1-howto-start-here.png") });
  if (tourBtn) await tourBtn.click();
  const card = await page.waitForSelector(".dsc-tour", { timeout: 30_000 }).catch(() => null);
  ok("tour starts from the how-to", !!card);
  await sleep(2200);
  await page.screenshot({ path: path.join(OUT, "2-tour-hub.png") });
  await page.click(".dsc-tour-actions button:has-text('Start')");
  await sleep(2600);
  const n1 = await page.textContent(".dsc-tour-name");
  ok("tour stop 1 is a brand", !!n1 && !/welcome/i.test(n1), n1?.trim());
  await page.screenshot({ path: path.join(OUT, "3-tour-stop1.png") });
  await page.click(".dsc-tour-actions button:has-text('Next')");
  await sleep(2600);
  await page.screenshot({ path: path.join(OUT, "4-tour-stop2.png") });
  // OPEN ROOM from the card -> room view, back -> card returns paused
  await page.click(".dsc-tour-actions button:has-text('Open room')");
  await page.waitForSelector(".hw-root.is-room", { timeout: 15_000 }).catch(() => null);
  await sleep(2500);
  ok("Open room enters the room view", !!(await page.$(".hw-root.is-room")));
  await page.screenshot({ path: path.join(OUT, "5-tour-open-room.png") });
  await page.keyboard.press("Escape");
  await sleep(2600);
  ok("tour card comes back after the room", !!(await page.$(".dsc-tour")));
  await page.keyboard.press("Escape");
  await sleep(1500);
  ok("Escape ends the tour", !(await page.$(".dsc-tour")));
  await ctx.close();
}

/* ------------------------------------------------------------------ 2. follow + alerts (judge1) */
if (PARTS.has("2")) {
  const { ctx, page } = await ctxFor({ width: 1440, height: 900 }, false);
  await login(ctx, "judge1");
  const follow = ["dollarvibeclub", "breezedeploy", "tommyyipxyz"];
  for (const s of follow) await ctx.request.post(`${BASE}/api/launches/rooms/${s}/follow`);
  for (const [s, v] of [["breezedeploy", 1], ["vital", 1], ["colateral", 1]]) await ctx.request.post(`${BASE}/api/rooms/${s}/vote`, { data: { value: v } });
  // other judges vote too (charts)
  for (const u of ["judge2", "judge3"]) {
    const c2 = await browser.newContext();
    await login(c2, u);
    for (const s of ["breezedeploy", "vital", "hey-quad"]) await c2.request.post(`${BASE}/api/rooms/${s}/vote`, { data: { value: 1 } });
    await c2.close();
  }
  await page.goto(`${BASE}/?boot=0`, { waitUntil: "domcontentloaded" });
  await waitMap(page);
  await sleep(4000); // the inbox (follow list) loads when idle
  const pins = await page.$$eval(".dsc-pin", (els) => els.map((e) => e.getAttribute("data-slug")));
  ok("pins over followed buildings", follow.every((s) => pins.includes(s)), pins.join(","));
  await page.screenshot({ path: path.join(OUT, "6-follow-pins.png") });
  // admin schedules a launch for breezedeploy 9 min from now + posts an update -> SSE -> alerts
  const admin = await browser.newContext();
  await login(admin, "admin");
  const starts = new Date(Date.now() + 9 * 60_000).toISOString();
  const lr = await admin.request.post(`${BASE}/api/launches`, { data: { title: "One-command deploys, live demo", startsAt: starts, durationMinutes: 60, roomSlug: "breezedeploy" } });
  ok("admin scheduled a launch", lr.ok(), String(lr.status()));
  await sleep(1500);
  await page.request.get(`${BASE}/api/discover/alerts`); // tick the scheduler now (normally the 60 s heartbeat)
  const toast = await page.waitForSelector(".holo-toast-title:has-text('goes live in')", { timeout: 40_000 }).catch(() => null);
  ok("'goes live in 10 min' toast", !!toast, toast ? await toast.textContent() : "");
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, "7-alert-toast-pin-blink.png") });
  const ur = await admin.request.post(`${BASE}/api/launches/updates`, { data: { title: "We shipped preview deploys", body: "Every chat command now gets a preview URL.", roomSlug: "tommyyipxyz" } });
  ok("admin posted an update", ur.ok(), String(ur.status()));
  const t2 = await page.waitForSelector(".holo-toast-title:has-text('posted an update')", { timeout: 15_000 }).catch(() => null);
  ok("'posted an update' toast", !!t2);
  const badge = await page.textContent(".dsc-badge").catch(() => null);
  ok("bell badge shows unread", !!badge, badge ?? "");
  await page.$eval(".dsc-dock-btn[aria-label^='Alerts']", (el) => el.click());
  await sleep(1000);
  await page.screenshot({ path: path.join(OUT, "8-bell-inbox.png") });
  await page.keyboard.press("Escape");
  await sleep(500);
  /* 3. charts */
  await page.$eval(".dsc-dock-btn:nth-child(2)", (el) => el.click());
  await page.waitForSelector(".dsc-rank-row", { timeout: 15_000 }).catch(() => null);
  await sleep(900);
  const top = await page.textContent(".dsc-rank-row .dsc-rank-name").catch(() => "");
  ok("Tribe Charts: most votes this week", !!top, top ?? "");
  await page.screenshot({ path: path.join(OUT, "9-charts-votes.png") });
  await page.$eval(".dsc-tab:last-child", (el) => el.click());
  await sleep(700);
  await page.screenshot({ path: path.join(OUT, "10-charts-newest.png") });
  await admin.close();
  await ctx.close();
}

/* ------------------------------------------------------------------ 4. phone 390 px */
if (PARTS.has("4")) {
  const { ctx, page } = await ctxFor({ width: 390, height: 844 }, true);
  await page.goto(`${BASE}/?boot=0&tour=1`, { waitUntil: "domcontentloaded" });
  await waitMap(page);
  await page.waitForSelector(".dsc-tour", { timeout: 20_000 }).catch(() => null);
  await sleep(2000);
  await page.tap(".dsc-tour-actions button:has-text('Start')").catch(() => {});
  await sleep(2800);
  await page.screenshot({ path: path.join(OUT, "11-phone-tour-stop1.png") });
  await page.keyboard.press("Escape");
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, "12-phone-dock.png") });
  await page.$eval(".dsc-dock-btn:nth-child(2)", (el) => el.click()).catch(() => {});
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, "13-phone-charts.png") });
  const scrollY = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  ok("phone: page never scrolls", scrollY === 0);
  await ctx.close();
}

await browser.close();
const fails = checks.filter((c) => !c.pass);
console.log(`\n${checks.length - fails.length}/${checks.length} checks passed; ${errors.length} console errors`);
for (const e of errors.slice(0, 12)) console.log("  error:", e);
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ checks, errors }, null, 2));
process.exit(fails.length ? 1 : 0);
