// terrace-integration: click a fascia ad on the default URL -> the host opens that brand's store
import { chromium } from "@playwright/test";
const out = process.argv[2] || ".";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto("http://localhost:3143/?time=night", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
await page.waitForTimeout(9000);
const before = page.url();
await page.mouse.click(650, 440); // level-2 fascia banner, left wing
await page.waitForTimeout(3500);
console.log("url", before, "->", page.url());
await page.screenshot({ path: `${out}/ad-click.png` });
await browser.close();
