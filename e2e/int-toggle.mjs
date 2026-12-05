// night -> day via the UI toggle in the same page (on-demand rendering), then screenshot
import { chromium } from "@playwright/test";
const [out, q] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript((qq) => { try { if (qq !== "auto") localStorage.setItem("vt_quality", qq); } catch {} }, q);
await page.goto("http://localhost:3143/?time=night", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
await page.waitForTimeout(10000);
await page.getByRole("button", { name: "Switch to day" }).click();
await page.waitForTimeout(4000);
console.log(q, await page.evaluate(() => { const s = window.__vt3d.ctx.scene, r = window.__vt3d.ctx.renderer; const L = []; s.traverse((o) => o.isLight && L.push(o.name + ":" + o.intensity.toFixed(2))); return JSON.stringify({ exp: r.toneMappingExposure, envI: s.environmentIntensity, L }); }));
await page.screenshot({ path: `${out}/toggle-${q}.png` });
await browser.close();
