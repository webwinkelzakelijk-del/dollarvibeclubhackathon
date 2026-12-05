// repro: delay the T-7 texture responses (slow first load), then screenshot without interaction
import { chromium } from "@playwright/test";
const [out, label = "slowtex", delay = "9000"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route("**/city3d/textures/**", async (route) => { await new Promise((r) => setTimeout(r, Number(delay))); await route.continue(); });
await page.goto("http://localhost:3143/?time=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
await page.waitForTimeout(20000);
console.log("frames", await page.evaluate(() => window.__vt3d.stats.frames));
await page.screenshot({ path: `${out}/${label}.png` });
await browser.close();
