// C-6: the holo profile skin (Follow, More menu, tab bar at 390 px). BASE_URL=http://localhost:3306 node e2e/profile-shots.mjs
import { chromium } from "@playwright/test";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3306";
const OUT = process.env.OUT ?? "e2e/artifacts/profile";
fs.mkdirSync(OUT, { recursive: true });
const slug = process.env.SLUG ?? (await (await fetch(`${BASE}/api/world`)).json()).rooms[0].slug;
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
for (const [name, vp, phone] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/p/${slug}${process.env.QS ?? "?world=classic"}`, { waitUntil: "domcontentloaded" });
  const dlg = page.getByRole("dialog", { name: /public profile/i });
  await dlg.waitFor({ timeout: 90000 });
  // plugin tabs + actions load lazily
  await page.waitForFunction(() => document.querySelectorAll(".vt-tabs [role=tab]").length > 3 || document.querySelector(".vt-tab-more-btn"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}-1-profile.png` });
  const tabs = page.locator(".vt-tabs");
  await tabs.scrollIntoViewIfNeeded();
  const more = page.locator(".vt-tab-more-btn");
  if (await more.count()) {
    await more.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}-2-tab-more.png` });
    await more.click();
  }
  const mb = page.locator(".vt-more-btn");
  if (await mb.count()) {
    await mb.scrollIntoViewIfNeeded();
    await mb.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${name}-3-more-menu.png` });
  }
  const w = await page.evaluate(() => {
    const t = document.querySelector(".vt-tabs");
    return t ? { scrollW: t.scrollWidth, clientW: t.clientWidth } : null;
  });
  console.log(name, "tab bar", JSON.stringify(w));
  await ctx.close();
}
await browser.close();
