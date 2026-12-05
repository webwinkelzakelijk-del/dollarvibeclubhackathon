// arrival view (day + night): full, door close-up with hover, then Enter -> inside. node e2e/int-entrance.mjs <outDir> <label> [quality]
import { chromium } from "@playwright/test";
const [out, label, q = "high"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
for (const time of ["night", "day"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((qq) => { try { localStorage.setItem("vt_quality", qq); } catch {} }, q);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(`http://localhost:3143/?time=${time}`, { waitUntil: "domcontentloaded" });
  const enter = page.getByRole("button", { name: /enter the mall/i });
  await enter.waitFor({ timeout: 90000 });
  await page.waitForTimeout(7000);
  await page.screenshot({ path: `${out}/${label}-${time}-arrival.png` });
  const b = await enter.boundingBox();
  const dx = b.x + b.width / 2, dy = b.y + b.height / 2 - 120;
  await page.mouse.move(dx, dy);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(150); }
  await page.waitForTimeout(2500);
  const b2 = await enter.boundingBox();
  await page.mouse.move(b2.x + b2.width / 2, b2.y - 60);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${label}-${time}-doors.png` });
  await enter.click();
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${out}/${label}-${time}-inside.png` });
  console.log(time, "ok", errs.slice(0, 2).join(" | "));
  await ctx.close();
}
await browser.close();
