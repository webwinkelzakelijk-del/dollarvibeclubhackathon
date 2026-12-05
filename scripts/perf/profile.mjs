// T-8: CPU profile of the 3D loop (where do the frame milliseconds go?).
//   node scripts/perf/profile.mjs [--base http://localhost:3145] [--q low] [--cpu 4] [--secs 3] [--top 40]
// Loads the mall (inside view), waits for the detailed city, forces the render loop on, records a CDP
// CPU profile and prints the hottest functions by self time (and by total time).
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "e2e/package.json"));
const { chromium } = require("@playwright/test");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"]);
    return acc;
  }, []),
);
const BASE = args.base ?? "http://localhost:3145";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: Number(args.w ?? 1440), height: Number(args.h ?? 900) } });
await ctx.addInitScript((q) => {
  localStorage.setItem("vt_engine", "3d");
  localStorage.setItem("vt_quality", q);
  localStorage.setItem("vt_arrived", "1");
}, args.q ?? "low");
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await page.goto(`${BASE}/?engine=3d`, { waitUntil: "load" });
await page.waitForFunction(() => window.__vt3d?.stats?.detailAt > 0, null, { timeout: 120000 });
await page.waitForTimeout(5000);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(args.cpu ?? 4) });
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
await page.evaluate(() => window.__vt3d.ctx.setAnimating(true));
await page.waitForTimeout(500);
const f0 = await page.evaluate(() => window.__vt3d.stats.frames);
await cdp.send("Profiler.start");
const secs = Number(args.secs ?? 3);
await page.waitForTimeout(secs * 1000);
const { profile } = await cdp.send("Profiler.stop");
const f1 = await page.evaluate(() => window.__vt3d.stats.frames);
await page.evaluate(() => window.__vt3d.ctx.setAnimating(false));
await browser.close();

const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const dt = new Map();
for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0));
const key = (n) => `${n.callFrame.functionName || "(anon)"} ${(n.callFrame.url || "").split("/").pop()}:${n.callFrame.lineNumber}`;
const self = new Map();
const total = new Map();
let all = 0;
for (const [id, us] of dt) {
  all += us;
  const n = byId.get(id);
  self.set(key(n), (self.get(key(n)) ?? 0) + us);
  const seen = new Set();
  for (let p = id; p != null; p = parent.get(p)) {
    const k = key(byId.get(p));
    if (seen.has(k)) continue;
    seen.add(k);
    total.set(k, (total.get(k) ?? 0) + us);
  }
}
const frames = f1 - f0;
console.log(`frames ${frames} in ${secs}s = ${(frames / secs).toFixed(1)} fps; profiled ${(all / 1000).toFixed(0)} ms`);
const top = Number(args.top ?? 30);
const pr = (m, title) => {
  console.log(`\n${title}`);
  for (const [k, us] of [...m].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${((us / all) * 100).toFixed(1).padStart(5)}%  ${(us / 1000 / Math.max(1, frames)).toFixed(2)} ms/frame  ${k}`);
};
pr(self, "SELF time");
pr(total, "TOTAL time");
