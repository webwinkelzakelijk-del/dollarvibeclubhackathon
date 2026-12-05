// entrance at night: zoomed-in arrival view + default night overview (inside). node e2e/int-glow.mjs <outDir> <label>
import { chromium } from "@playwright/test";
const [out, label] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem("vt_quality", "high"); } catch {} });
const page = await ctx.newPage();
await page.goto("http://localhost:3143/?time=night", { waitUntil: "domcontentloaded" });
const enter = page.getByRole("button", { name: /enter the mall/i });
await enter.waitFor({ timeout: 90000 });
await page.waitForTimeout(7000);
await page.screenshot({ path: `${out}/${label}-arrival.png` });
await page.mouse.move(720, 330);
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(150); }
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/${label}-zoom.png` });
await enter.click();
await page.waitForTimeout(9000);
await page.screenshot({ path: `${out}/${label}-overview.png` });
await page.mouse.move(720, 450);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(150); }
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/${label}-mall-zoom.png` });
await browser.close();
console.log("done", label);
