// C-10: switching modes never breaks picking: for each mode (HUD toggle click) open a brand room by clicking its
// building, check the room view opens, go back. BASE_URL=http://localhost:3310 node e2e/daynight-pick.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3310";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
await page.goto(`${BASE}/?world=holo&boot=0`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForSelector(".hw-root.is-ready", { timeout: 120000 });
await page.waitForTimeout(3000);
const start = await page.evaluate(() => window.__vt3d?.daynight?.()?.snapshot().mode);
const results = [`default mode: ${start}`];
for (const mode of ["Day", "Dusk", "Night", "Auto", "Cycle"]) {
  await page.getByRole("button", { name: mode, exact: true }).click();
  await page.waitForTimeout(3000);
  // a brand whose building is under its screen box (the same pick a click uses)
  const target = await page.evaluate(() => {
    for (const el of document.querySelectorAll(".hw-tile-overlay[data-slug]")) {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height * 0.6;
      if (x < 300 || x > 1200 || y < 160 || y > 760) continue;
      if (window.__vt3d.pick(x, y) === el.getAttribute("data-slug")) return { slug: el.getAttribute("data-slug"), x, y };
    }
    return null;
  });
  if (!target) {
    results.push(`${mode}: no pickable brand found`);
    continue;
  }
  await page.mouse.click(target.x, target.y);
  const ok = await page.waitForSelector(".hw-root.is-room", { timeout: 8000 }).then(() => true, () => false);
  results.push(`${mode}: click ${target.slug} -> room view ${ok ? "OK" : "FAILED"}`);
  if (ok) {
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /back to map/i }).first().click();
    await page.waitForSelector(".hw-root:not(.is-room)", { timeout: 8000 }).catch(() => results.push(`${mode}: back FAILED`));
    await page.waitForTimeout(2000);
  }
}
await page.getByRole("button", { name: "Night", exact: true }).click();
console.log(results.join("\n"));
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
await browser.close();
