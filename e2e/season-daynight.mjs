// F-2 seasons x C-10 day/night: Christmas on (local preview), screenshots DAY / DUSK / NIGHT at home + tree + far (clouds).
//   BASE_URL=http://localhost:3503 OUT=docs/holo/season node e2e/season-daynight.mjs
import { chromium } from "@playwright/test";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3503";
const OUT = process.env.OUT ?? "e2e/artifacts/season";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on("pageerror", (e) => console.log("ERR", e.message));
await p.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
await p.goto(`${BASE}/?world=holo&boot=0&quality=${process.env.QUALITY ?? "high"}`, { waitUntil: "domcontentloaded" });
await p.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
await p.waitForTimeout(3000);
await p.evaluate(() => window.__vtSeason.set("christmas"));
await p.waitForFunction(() => window.__vtSeasonWorld?.stats?.().fade === 1, null, { timeout: 20000 });
const views = { home: null, tree: [0, 0, 480, 1], far: [0, 0, 2600, 0.6] };
for (const mode of ["night", "day", "dusk"]) {
  await p.evaluate((m) => window.__vt3d.daynight?.()?.setMode(m, { instant: true }), mode);
  for (const [name, v] of Object.entries(views)) {
    if (v) await p.evaluate((a) => window.__vtSeasonWorld.fly(...a), v);
    else await p.evaluate(() => document.querySelector('[aria-label="Recentre the map"]')?.click());
    await p.waitForTimeout(2600);
    await p.screenshot({ path: `${OUT}/dn-${mode}-${name}.png` });
  }
}
console.log(await p.evaluate(() => ({ s: window.__vtSeasonWorld.stats(), calls: window.__vt3d.stats.drawCalls, dn: window.__vt3d.daynight?.()?.state })));
await browser.close();
