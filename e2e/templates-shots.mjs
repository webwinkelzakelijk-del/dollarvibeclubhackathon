// F-3 #15: owner console -> "Furnish your walk-in space in one click" (needs R-2's /api/space/room in the build).
//   BASE_URL=http://localhost:3504 OUT=e2e/artifacts/discover node e2e/templates-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3504";
const OUT = process.env.OUT ?? "e2e/artifacts/discover";
fs.mkdirSync(OUT, { recursive: true });
const run = Date.now().toString(36);
const browser = await chromium.launch({ channel: "chrome" });
let fails = 0;
const ok = (n, p, i = "") => { if (!p) fails++; console.log(`${p ? "PASS" : "FAIL"} ${n}${i ? ` (${i})` : ""}`); };
for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: name === "phone" ? 2 : 1 });
  const u = `tpl${run}${name[0]}`;
  await ctx.request.post(`${BASE}/api/auth/signup`, { data: { username: u, email: `${u}@example.com`, displayName: "Cafe Owner", password: "template-test-123" } });
  await ctx.request.post(`${BASE}/api/auth/pay`);
  const k = await (await ctx.request.post(`${BASE}/api/keys`, { data: { name: "tpl" } })).json();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><polygon points="256,256 512,384 256,512 0,384" fill="#D9CDB4" stroke="#F4F1E9" stroke-width="3"/><rect x="322" y="250" width="70" height="52" fill="#10151D" stroke="#F4F1E9" stroke-width="3"/></svg>`;
  const profile = { name: `Bean There ${run}`, tagline: "Coffee for builders.", ownerName: "Cafe Owner", category: "Coffee", country: "Belgium", story: "A test cafe for the template picker.", cta: { label: "Visit", url: "https://example.com" } };
  const d = await ctx.request.post(`${BASE}/api/v1/drafts`, { headers: { Authorization: `Bearer ${k.key}` }, data: { profile, mainframe: { x: 300, y: 244, w: 112, h: 136 }, svg } });
  ok(`${name}: draft created`, d.ok(), String(d.status()));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  const sec = await page.waitForSelector("#tpl-title", { timeout: 30_000 }).catch(() => null);
  ok(`${name}: template section on the overview`, !!sec);
  const sugg = await page.textContent("section:has(#tpl-title) li:first-child").catch(() => "");
  ok(`${name}: Cafe suggested for a coffee brand`, /Cafe/.test(sugg ?? "") && /Suggested/i.test(sugg ?? ""));
  await sec?.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, `14-templates-${name}.png`), fullPage: name === "phone" });
  await page.click("section:has(#tpl-title) li:first-child button");
  const st = await page.waitForSelector("section:has(#tpl-title) [role=status]", { timeout: 20_000 }).catch(() => null);
  ok(`${name}: Apply template -> applied`, !!st, st ? (await st.textContent())?.slice(0, 80) : (await page.textContent("section:has(#tpl-title) [role=alert]").catch(() => "")) ?? "");
  const spec = await (await ctx.request.get(`${BASE}/api/space/room`)).json().catch(() => ({}));
  ok(`${name}: working spec uses the cafe template`, JSON.stringify(spec.spec ?? {}).includes("cafe"), spec.spec?.template ?? "");
  await page.screenshot({ path: path.join(OUT, `15-templates-applied-${name}.png`) });
  await ctx.close();
}
await browser.close();
process.exit(fails ? 1 : 0);
