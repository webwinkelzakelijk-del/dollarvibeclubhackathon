// cold-cache default URL: first visit (outside the entrance) -> Enter the mall -> inside; no other interaction.
// node e2e/int-cold.mjs <outDir> <day|night>
import { chromium } from "@playwright/test";
const [out, time] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); // fresh profile = cold cache
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`http://localhost:3143/?time=${time}`, { waitUntil: "domcontentloaded" });
const enter = page.getByRole("button", { name: /enter the mall/i });
await enter.waitFor({ timeout: 90000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: `${out}/cold-${time}-1-outside.png` });
await enter.click();
await page.waitForTimeout(9000);
await page.screenshot({ path: `${out}/cold-${time}-2-inside.png` });
// returning visitor: reload, starts inside (no interaction afterwards: on-demand frames only)
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 90000 });
await page.waitForTimeout(12000);
await page.screenshot({ path: `${out}/cold-${time}-3-return.png` });
console.log(time, "done", errs.slice(0, 3).join(" | "));
await browser.close();
