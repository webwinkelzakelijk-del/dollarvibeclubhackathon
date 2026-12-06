// C-2: CPU profile of the holo map START (navigation -> first 3D frame + 3 s) at 4x throttle, top self time by function.
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3345";
const Q = process.env.QUALITY ?? "low";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
await cdp.send("Profiler.start");
const t0 = Date.now();
await page.goto(`${BASE}/?world=holo&boot=0&quality=${Q}${process.env.EXTRA ?? ""}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => (window.__vt3d?.stats?.frames ?? 0) > 0, null, { timeout: 120000 });
const first = Date.now() - t0;
await page.waitForTimeout(3000);
const { profile } = await cdp.send("Profiler.stop");
const self = new Map();
const dt = profile.timeDeltas;
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const hits = new Map();
for (let i = 0; i < profile.samples.length; i++) hits.set(profile.samples[i], (hits.get(profile.samples[i]) ?? 0) + (dt[i] ?? 0));
for (const [id, us] of hits) {
  const n = byId.get(id);
  const f = n.callFrame;
  const key = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber}`;
  self.set(key, (self.get(key) ?? 0) + us);
}
console.log("first frame ms", first);
console.log(await page.evaluate(() => performance.getEntriesByType("mark").filter((m) => m.name.startsWith("holo")).map((m) => `${m.name}=${m.startTime.toFixed(0)}`).join("  ")));
for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log((us / 1000).toFixed(0).padStart(6), k);
await browser.close();
