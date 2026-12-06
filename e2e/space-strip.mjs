// R-1: frame strip of the walk-in brand space (room view -> STEP INSIDE -> push through the door -> walk -> meeting
// zone -> screens -> back to the room -> city), desktop + phone.
//   BASE_URL=http://localhost:3401 OUT=dir SLUG=tommyyipxyz SIZE=M node e2e/space-strip.mjs   (ONLY=phone|desktop)
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3401";
const OUT = process.env.OUT ?? "e2e/artifacts/space";
const SLUG = process.env.SLUG ?? "tommyyipxyz";
const SIZE = process.env.SIZE ?? "";
const QUALITY = process.env.QUALITY ?? "";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"] });
const errors = [];
const IN_T = [0, 300, 600, 850, 1050, 1300, 1800];

async function run(name, viewport, phone) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  const q = [`world=holo`, `boot=0`, `live=0`, process.env.QS, QUALITY && `quality=${QUALITY}`, SIZE && `spacesize=${SIZE}`].filter(Boolean).join("&");
  await page.goto(`${BASE}/?${q}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
  await page.waitForTimeout(5200);
  const frames = [];
  const grab = async (label) => {
    const file = path.join(OUT, `${name}-${String(frames.length).padStart(2, "0")}-${label}.png`);
    await page.screenshot({ path: file });
    frames.push({ file, label });
  };
  const stats = async () => page.evaluate(() => ({ calls: window.__vt3d?.stats?.drawCalls, tris: window.__vt3d?.stats?.triangles }));
  // open the room like a visitor (click its building)
  const ov = page.locator(`.vt-tile-overlay[data-slug="${SLUG}"]`).first();
  const bb = await ov.boundingBox();
  if (!bb) throw new Error("no overlay for " + SLUG);
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height * 0.7);
  await page.waitForTimeout(300);
  // C-2's owner card can cover the building: its "Open room" opens the same room view
  if (!(await page.locator('[data-testid="holo-room-view"]').count())) {
    const open = page.getByRole("button", { name: /^open room(?! list)/i }).first();
    if (await open.isVisible().catch(() => false)) await open.click();
  }
  await page.waitForTimeout(3200);
  await grab("room-step-inside");
  const step = page.getByTestId("holo-step-inside");
  await step.waitFor({ timeout: 10000 });
  const t0 = Date.now();
  await step.click();
  for (const t of IN_T) {
    const wait = t0 + t - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await grab(`in-${t}ms`);
  }
  await page.waitForTimeout(600);
  await grab("inside");
  const s1 = await stats();
  // walk: click / tap the floor ahead-left of the avatar
  const vp = page.viewportSize();
  if (phone) await page.touchscreen.tap(vp.width * 0.35, vp.height * 0.42);
  else await page.mouse.click(vp.width * 0.36, vp.height * 0.4);
  await page.waitForTimeout(700);
  await grab("walk-click");
  await page.waitForTimeout(1500);
  await grab("walk-arrived");
  if (!phone) {
    await page.keyboard.down("d");
    await page.waitForTimeout(700);
    await page.keyboard.up("d");
    await page.waitForTimeout(400);
    await grab("walk-wasd");
    // orbit drag
    await page.mouse.move(vp.width * 0.6, vp.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(vp.width * 0.45, vp.height * 0.55, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    await grab("orbit");
  }
  // remote avatars (R-3 hook) + a shared screen on the meeting screen (canvas test pattern = a video texture slot)
  await page.evaluate(() => {
    const h = window.__vtSpace;
    const all = h.seats();
    const meetZ = h.zones().find((z) => z.kind === "meeting")?.id;
    const seats = (meetZ ? all.filter((s) => s.zone === meetZ) : []).concat(all);
    const names = ["Ava Jansen", "Noah de Vries", "Mila Bakker", "Liam Visser"];
    const cols = ["#F2C06B", "#72C6BD", "#566675", "#F4F1E9"];
    h.setAvatars(names.map((n, i) => ({ id: `r${i}`, name: n, color: cols[i], x: seats[i]?.x ?? 0, z: seats[i]?.z ?? 0, heading: seats[i]?.heading ?? 0, seat: i < 3 ? seats[i]?.id : null, role: i === 0 ? "owner" : "guest", speaking: i === 1 })));
    const cv = document.createElement("canvas");
    cv.width = 640;
    cv.height = 360;
    const c = cv.getContext("2d");
    c.fillStyle = "#10151D";
    c.fillRect(0, 0, 640, 360);
    c.fillStyle = "#72C6BD";
    for (let i = 0; i < 6; i++) c.fillRect(40 + i * 95, 260 - i * 30, 60, 60 + i * 30);
    c.fillStyle = "#F4F1E9";
    c.font = "600 34px monospace";
    c.fillText("Q4 ROADMAP · shared screen", 40, 70);
    const slot = h.screenSlots().find((s) => s.kind === "meeting") ?? h.screenSlots()[0];
    if (slot) h.setScreenSource(slot.id, cv);
    const seat = h.spots().find((s) => s.kind === "seat" && /meeting/i.test(s.label)) ?? h.spots().find((s) => s.kind === "seat");
    if (seat) h.useSpot(seat.id);
  });
  await page.waitForFunction(() => !!window.__vtSpace.self()?.seat, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(900);
  await grab("meeting-seated");
  const zone = await page.evaluate(async () => {
    const f0 = window.__vt3d.stats.frames;
    let n = 0;
    await new Promise((r) => { const t = () => { if (++n < 30) requestAnimationFrame(t); else r(); }; requestAnimationFrame(t); });
    return { self: window.__vtSpace.self(), dbg: window.__vtSpace.__debug(), drawn: window.__vt3d.stats.frames - f0, raf: n, hidden: document.hidden };
  });
  await page.evaluate(() => {
    const h = window.__vtSpace;
    const meet = h.screenSlots().find((s) => s.kind === "meeting") ?? h.screenSlots()[0];
    const sp = h.spots().find((s) => s.kind === "screen" && meet && s.slot === meet.id) ?? h.spots().find((s) => s.kind === "screen");
    if (sp) h.useSpot(sp.id);
  });
  await page.waitForTimeout(3500);
  await grab("screen-view");
  await page.evaluate(() => window.__vtSpace.dismiss());
  // the showcase + lobby mainframe
  await page.evaluate(() => {
    const h = window.__vtSpace;
    const p = h.spots().find((s) => s.kind === "plinth");
    if (p) h.useSpot(p.id);
  });
  await page.waitForSelector('[data-testid="holo-space-card"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  await grab("showcase-plinth");
  const s2 = await stats();
  const t1 = Date.now();
  await page.getByTestId("holo-space-back").click();
  for (const t of [250, 600, 900, 1400]) {
    const wait = t1 + t - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await grab(`out-${t}ms`);
  }
  await page.waitForTimeout(500);
  await grab("back-in-room");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2400);
  await grab("back-in-city");
  console.log(name, SLUG, "inside:", JSON.stringify(s1), "later:", JSON.stringify(s2), "self:", JSON.stringify(zone));
  const cols = phone ? 6 : 4;
  const w = phone ? 240 : 460;
  const html = `<html><body style="margin:0;background:#10151D;font:12px monospace;color:#F4F1E9;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:6px;padding:6px">${frames
    .map((f) => `<figure style="margin:0"><img style="width:${w}px;display:block" src="data:image/png;base64,${fs.readFileSync(f.file).toString("base64")}"><figcaption>${f.label}</figcaption></figure>`)
    .join("")}</body></html>`;
  const sheet = await browser.newPage({ viewport: { width: cols * (w + 6) + 6, height: 400 } });
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  await sheet.screenshot({ path: path.join(OUT, `${name}-strip.png`), fullPage: true });
  await sheet.close();
  await ctx.close();
}
const only = process.env.ONLY;
if (!only || only === "desktop") await run("desktop", { width: 1440, height: 900 }, false);
if (!only || only === "phone") await run("phone", { width: 390, height: 844 }, true);
await browser.close();
console.log(errors.length ? errors.slice(0, 12).join("\n") : "no console errors");
