// F-1: wait on the map for a REAL room.placed (run the judge with --approve meanwhile), press "Watch NAME move in",
// screenshot the spectacle + the ticker item + the billboard takeover.  BASE_URL=… OUT=… node e2e/life-placed.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3502";
const OUT = process.env.OUT ?? "e2e/artifacts/life";
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${BASE}/?boot=0`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => document.querySelector(".hw-root")?.classList.contains("is-ready"), null, { timeout: 90_000 });
const watch = page.locator(".holo-toast", { hasText: "move in" }).locator("button", { hasText: /watch/i }).first();
await watch.waitFor({ timeout: Number(process.env.WAIT_MS ?? 600_000) });
const t0 = Date.now();
await page.screenshot({ path: path.join(OUT, "placed-0-toast.png") });
await watch.click();
const at = async (s, n) => {
  const w = t0 + s * 1000 - Date.now();
  if (w > 0) await sleep(w);
  await page.screenshot({ path: path.join(OUT, `placed-${n}.png`) });
};
await at(1.6, "1");
await at(3.2, "2");
await at(5.0, "3");
await at(6.7, "4");
await at(7.3, "5");
await at(9.5, "6");
await at(13, "7");
console.log(JSON.stringify(await page.evaluate(() => ({ feed: window.__vtLife?.feed().slice(0, 4).map((x) => x.text) }))));
console.log(errors.length ? errors.join("\n") : "no page errors");
await browser.close();
