// T-6 dev screenshots: node e2e/ads-shots.mjs <outDir> [base] — views of /dev/terrace-ads
import { chromium } from "@playwright/test";
const out = process.argv[2] || ".";
const base = process.argv[3] || "http://localhost:3143";
const views = JSON.parse(process.argv[4] || "[]");
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && console.log("[console]", m.type(), m.text().slice(0, 300)));
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
for (const v of views) {
  await page.goto(`${base}/dev/terrace-ads?${v.q || ""}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__adsReady === true, null, { timeout: 120000 });
  if (v.view) await page.evaluate((a) => window.__adsView(...a), v.view);
  await page.waitForTimeout(v.wait ?? 2500);
  if (v.click) console.log(v.name, "pick", JSON.stringify(await page.evaluate((a) => window.__adsClickAt(...a), v.click)));
  await page.screenshot({ path: `${out}/${v.name}.png` });
  console.log("shot", v.name);
}
await browser.close();
