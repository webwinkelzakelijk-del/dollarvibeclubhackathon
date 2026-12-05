// terrace-integration screenshots from the default URL: node e2e/int-shots.mjs <outDir> [base]
import { chromium } from "@playwright/test";
const out = process.argv[2] || ".";
const base = process.argv[3] || "http://localhost:3143";
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
for (const v of [
  { name: "overview-night", q: "?time=night" },
  { name: "overview-day", q: "?time=day" },
  { name: "walkway-night", q: "?time=night", zoomAt: [0.5, 0.42], wheel: 7 },
]) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
  await page.goto(base + "/" + v.q, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__vt3d, null, { timeout: 120000 });
  await page.waitForTimeout(9000);
  if (v.wheel) {
    await page.mouse.move(1600 * v.zoomAt[0], 1000 * v.zoomAt[1]);
    for (let i = 0; i < v.wheel; i++) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(2500);
  }
  await page.screenshot({ path: `${out}/${v.name}.png` });
  console.log("shot", v.name, errs.length ? "errors: " + errs.slice(0, 3).join(" | ") : "");
  await page.close();
}
await browser.close();
