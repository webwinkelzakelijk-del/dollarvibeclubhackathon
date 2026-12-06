import { chromium } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:3345";
const SLUG = process.env.SLUG ?? "breezedeploy";
const browser = await chromium.launch({ channel: "chrome", args: process.env.NOGPU ? [] : ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const u = new URL(BASE);
await ctx.addCookies([{ name: "vt_world", value: "holo", domain: u.hostname, path: "/" }]);
const page = await ctx.newPage();
await page.goto(`${BASE}/p/${SLUG}`, { waitUntil: "domcontentloaded" });
const dialog = page.locator('[role="dialog"][aria-label*="profile" i]').first();
await dialog.waitFor({ state: "visible", timeout: 60000 });
await page.waitForTimeout(1500);
for (let i = 0; i < 4 && (await dialog.isVisible()); i++) { await page.getByRole("button", { name: /close profile/i }).first().click().catch(() => {}); await page.waitForTimeout(1500); }
for (let i = 0; i < 4; i++) {
  const back = page.getByRole("button", { name: /world map|back to map/i }).first();
  if (!(await back.isVisible().catch(() => false))) break;
  await back.click().catch(() => {});
  await page.waitForTimeout(900);
}
const tB = Date.now();
for (let k = 0; k < 25; k++) {
  const v = await page.evaluate(() => window.__vt3d?.pick?.(720, 450));
  console.log("t+" + (Date.now() - tB), v);
  await page.waitForTimeout(200);
}
await page.screenshot({ path: `e2e/artifacts/c2/dbg-${SLUG}.png` });
console.log("ghosts", await page.evaluate(() => {
  const sc = window.__vt3d?.ctx?.scene;
  let m = null;
  sc?.traverse((o) => { if (o.name === "holo-blocks:buildings") m = o; });
  if (!m) return "no mesh";
  const g = m.geometry.getAttribute("aGhost");
  return g ? Array.from(g.array).map((v, i) => (v > 0.01 ? i + ":" + v.toFixed(2) : null)).filter(Boolean).join(" ") || "none" : "no attr";
}));
const box = await page.locator(`.vt-tile-overlay[data-slug="${SLUG}"]`).boundingBox();
console.log("overlay", JSON.stringify(box));
const res = [];
if (box) for (const fy of [0.3, 0.5, 0.7, 0.85]) for (const fx of [0.3, 0.5, 0.7]) {
  const x = box.x + box.width * fx, y = box.y + box.height * fy;
  const s = await page.evaluate(([x, y]) => window.__vt3d?.pick?.(x, y) ?? "nopick", [x, y]);
  res.push(`${fx},${fy}:${JSON.stringify(s)}`);
}
console.log(res.join("  "));
const hit = res.find((r) => r.includes(`"${SLUG}"`));
if (hit && box) {
  const [fx, fy] = hit.split(":")[0].split(",").map(Number);
  const x = box.x + box.width * fx, y = box.y + box.height * fy;
  console.log("elementFromPoint", await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + "." + e.className : null; }, [x, y]));
  await page.mouse.click(x, y);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `e2e/artifacts/c2/dbg-${SLUG}-click.png` });
  console.log("hotspot", await page.locator('button.vt-hotspot, button[aria-label^="Meet the owner"]').count(), await page.locator('button[aria-label^="Meet the owner"]').first().isVisible().catch(() => false));
}
await browser.close();
