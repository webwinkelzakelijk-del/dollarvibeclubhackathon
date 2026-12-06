// R-2: brand space screenshots — example rooms (dev gallery, rendered by buildBrandSpace) + the editor.
//   BASE_URL=http://localhost:3402 OUT=docs/holo/custom ONLY=rooms|editor node e2e/room-custom-shots.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3402";
const OUT = process.env.OUT ?? "e2e/artifacts/custom";
const ONLY = process.env.ONLY ?? "";
const SLUGS = (process.env.SLUGS ?? "tommyyipxyz,colateral,b2g-pomodoro").split(",");
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
const watch = (page, name) => {
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
};

if (ONLY !== "editor") {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page, "rooms");
  for (const slug of SLUGS) {
    for (const view of ["overview", "inside"]) {
      const [s0, preset] = slug.split(":");
      await page.goto(`${BASE}/dev/brand-space?slug=${s0}&view=${view}${preset ? `&preset=${preset}` : ""}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction((s) => document.documentElement.dataset.brandSpaceReady === s, s0, { timeout: 120000 });
      await page.waitForTimeout(1800);
      await page.screenshot({ path: path.join(OUT, `room-${slug.replace(":", "-")}-${view}.png`) });
      console.log("shot", slug, view);
    }
  }
  await ctx.close();
}

if (ONLY !== "rooms") {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page, "editor");
  const u = `r2${Date.now().toString(36)}`;
  const req = page.request;
  const ok = async (r, what) => {
    if (!r.ok()) throw new Error(`${what}: ${r.status()} ${await r.text()}`);
    return r.json();
  };
  await ok(await req.post(`${BASE}/api/auth/signup`, { data: { username: u, email: `${u}@example.test`, displayName: "R2 Test", password: "r2-test-password" } }), "signup");
  await ok(await req.post(`${BASE}/api/auth/pay`), "pay");
  const { key } = await ok(await req.post(`${BASE}/api/keys`, { data: { name: "r2" } }), "key");
  const auth = { Authorization: `Bearer ${key}` };
  await ok(
    await req.post(`${BASE}/api/v1/drafts`, {
      headers: auth,
      data: { kit: "auto", profile: { name: "Pixel Forge", tagline: "Indie game studio making cosy pixel games.", ownerName: "R2 Test", category: "Game studio", country: "Belgium", story: "We make small, warm games.", cta: { label: "Play the demo", url: "https://example.com/demo" }, brand: { primary: "#E8604C", accent: "#FDE7D9" } } },
    }),
    "draft",
  );
  // API (agents): GET, PUT, preset
  const g = await ok(await req.get(`${BASE}/api/space/room`, { headers: auth }), "GET room");
  console.log("api GET: customised", g.customised, "items", g.spec.items.length, "catalog", g.catalog.items.length);
  const spec = { ...g.spec, items: [...g.spec.items, { id: "agent1", kind: "arcade", x: 14, z: 6, r: 3, tint: "gold" }] };
  const p = await ok(await req.put(`${BASE}/api/space/room`, { headers: auth, data: { spec } }), "PUT room");
  console.log("api PUT: items", p.spec.items.length);
  const bad = await req.put(`${BASE}/api/space/room`, { headers: auth, data: { spec: { ...spec, theme: "hot-pink" } } });
  console.log("api PUT invalid ->", bad.status(), (await bad.json()).error);
  // MCP
  const mcp = async (method, params) => {
    const r = await req.post(`${BASE}/api/mcp`, { headers: { ...auth, Accept: "application/json, text/event-stream", "Content-Type": "application/json" }, data: { jsonrpc: "2.0", id: Date.now(), method, params } });
    const t = await r.text();
    const line = t.split("\n").find((l) => l.startsWith("data:"));
    return JSON.parse(line ? line.slice(5) : t);
  };
  await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "r2-e2e", version: "1" } });
  const tools = await mcp("tools/list", {});
  const names = (tools.result?.tools ?? []).map((t) => t.name).filter((n) => /room|brand_space/.test(n));
  console.log("mcp tools:", names.join(", "));
  const add = await mcp("tools/call", { name: "add_room_item", arguments: { kind: "trophy-case", tint: "gold" } });
  console.log("mcp add_room_item:", add.result?.isError ? "ERROR" : "ok", (add.result?.content?.[0]?.text ?? JSON.stringify(add.error)).slice(0, 160));
  const pre = await mcp("tools/call", { name: "apply_room_preset", arguments: { preset: "game" } });
  console.log("mcp apply_room_preset:", (pre.result?.content?.[0]?.text ?? JSON.stringify(pre.error)).slice(0, 160));

  // the editor
  await page.goto(`${BASE}/dashboard/space/room`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".vtr-canvas", { timeout: 120000 });
  await page.waitForFunction(() => !!window.__vtRoomEditor, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, "editor-1-library.png") });
  // click an item in the library (auto-places + selects -> inspector)
  await page.locator(".vtr-card", { hasText: "Wall screen" }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "editor-2-inspector.png") });
  // drag a sofa from the library onto the floor
  const stage = await page.locator(".vtr-canvas").boundingBox();
  await page.locator(".vtr-card", { hasText: "Sofa" }).first().dragTo(page.locator(".vtr-stage"), { targetPosition: { x: stage.width * 0.5, y: stage.height * 0.62 } });
  await page.waitForTimeout(1000);
  // look tab
  await page.getByRole("tab", { name: "Look" }).click();
  await page.locator(".vtr-theme", { hasText: "Warm wood" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "editor-3-look.png") });
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(800);
  await page.getByRole("tab", { name: "Presets" }).click();
  await page.locator(".vtr-preset", { hasText: "Cafe" }).click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, "editor-4-preset-cafe.png") });
  await page.getByRole("button", { name: "Inside" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "editor-5-inside.png") });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForTimeout(2500);
  console.log("banner:", await page.locator(".vtr-banner").first().textContent().catch(() => "(none)"));
  await page.screenshot({ path: path.join(OUT, "editor-6-submitted.png") });
  // phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "editor-7-phone.png"), fullPage: true });
  await ctx.close();
}
await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no page errors");
