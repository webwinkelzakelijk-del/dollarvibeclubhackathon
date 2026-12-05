// repro: screenshots without interaction at several times after load (on-demand rendering)
import { chromium } from "@playwright/test";
const [out, q] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript((qq) => { try { localStorage.setItem("vt_quality", qq); } catch {} }, q);
await page.goto("http://localhost:3143/?time=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
for (const t of [3, 15]) {
  await page.waitForTimeout(t === 3 ? 3000 : 12000);
  const px = await page.evaluate(() => window.__vt3d.stats.frames);
  await page.screenshot({ path: `${out}/repro-${q}-${t}s.png` });
  console.log(q, t + "s frames", px);
}
await browser.close();
