// C-2: double-click zooms one step toward the point; a single click on a brand still enters its room.
import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3345";
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
for (const phone of [false, true]) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("vt_holo_seen", "1"));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?world=holo&boot=0`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".hw-root.is-ready", { timeout: 90000 });
  await page.waitForTimeout(5000);
  const zoom = () => page.evaluate(() => (document.body.innerText.match(/ZOOM\s+([\d.]+)X/i) || [])[1]);
  const vp = page.viewportSize();
  const z0 = await zoom();
  await page.evaluate(() => window.addEventListener("dblclick", (e) => console.log("DBL", e.target.tagName, e.target.className), true));
  page.on("console", (m) => m.text().startsWith("DBL") && console.log(m.text()));
  // empty ground near the bottom-left (fillers / streets)
  const x = vp.width * 0.2, y = vp.height * 0.78;
  if (phone) {
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(120);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.dblclick(x, y);
  await page.waitForTimeout(4500);
  const z1 = await zoom();
  // single click on a brand still opens its room
  const target = await page.evaluate(() => {
    const p = window.__vt3d?.pick;
    for (let j = 2; j < 30; j++) for (let i = 2; i < 30; i++) {
      const x = (i / 32) * innerWidth, y = (j / 32) * innerHeight;
      const s = p?.(x, y);
      if (s && s !== "__hub" && document.elementFromPoint(x, y)?.tagName === "CANVAS") return { x, y, s };
    }
    return null;
  });
  let entered = false;
  if (target) {
    if (phone) await page.touchscreen.tap(target.x, target.y);
    else await page.mouse.click(target.x, target.y);
    entered = await page.locator('button[aria-label^="Meet the owner"]').first().waitFor({ state: "visible", timeout: 6000 }).then(() => true, () => false);
  }
  console.log(phone ? "phone" : "desktop", "zoom", z0, "->", z1, "| single click on", target?.s, "entered:", entered);
  await ctx.close();
}
await browser.close();
