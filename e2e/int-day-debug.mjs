// debug the day view: node e2e/int-day-debug.mjs <outDir> <quality> [label] [js-to-eval-after-load]
import { chromium } from "@playwright/test";
const [out, q, label = q, js = ""] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript((qq) => { try { localStorage.setItem("vt_quality", qq); } catch {} }, q);
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto("http://localhost:3143/?time=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
await page.waitForTimeout(10000);
if (js) console.log("eval:", await page.evaluate(js));
await page.waitForTimeout(800);
console.log("info:", await page.evaluate(() => {
  const s = window.__vt3d.ctx.scene; const r = window.__vt3d.ctx.renderer;
  const lights = []; s.traverse((o) => o.isLight && lights.push(`${o.type}:${o.name}:${o.intensity.toFixed(2)}:${o.castShadow ? "cs" : ""}:${o.visible}`));
  return JSON.stringify({ shadow: r.shadowMap.enabled, exp: r.toneMappingExposure, env: !!s.environment, envI: s.environmentIntensity, lights });
}));
await page.screenshot({ path: `${out}/day-${label}.png` });
await browser.close();
