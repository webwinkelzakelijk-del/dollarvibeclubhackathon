// FLAGS end to end: a fresh member builds a room, then designs its rooftop flag through the API (validation cases),
// MCP (set_brand_flag) and the dashboard Flag panel (screenshot), an admin approves it, and the flag is on the map.
//   BASE_URL=http://localhost:3701 OUT=docs/holo/flags node e2e/flag-api.mjs
import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
const require = createRequire(path.resolve("package.json"));
const { PNG } = require("pngjs");
const BASE = process.env.BASE_URL ?? "http://localhost:3701";
const OUT = process.env.OUT ?? "e2e/artifacts/flags";
fs.mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36).slice(-5);
const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? `  (${info})` : ""}`);
};

/** a transparent PNG logo: a gold-ish ring + bar on a clear background (or opaque when solid) */
function pngLogo(size = 160, solid = false) {
  const p = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const d = Math.hypot(x - size / 2, y - size / 2);
      const ring = d > size * 0.3 && d < size * 0.42;
      const bar = Math.abs(x - size / 2) < size * 0.07 && Math.abs(y - size / 2) < size * 0.25;
      const on = ring || bar;
      p.data[i] = on ? 16 : 200;
      p.data[i + 1] = on ? 21 : 200;
      p.data[i + 2] = on ? 29 : 200;
      p.data[i + 3] = on || solid ? 255 : 0;
    }
  return "data:image/png;base64," + PNG.sync.write(p).toString("base64");
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, baseURL: BASE });
const req = ctx.request;
const user = `flagbot${RUN}`;
let r = await req.post("/api/auth/signup", { data: { username: user, email: `${user}@example.com`, displayName: "Flag Bot", password: "flag-test-pass-1" } });
check("signup", r.ok(), String(r.status()));
r = await req.post("/api/auth/pay");
check("pay", r.ok());
r = await req.post("/api/keys", { data: { name: "flag e2e" } });
const key = (await r.json()).key;
check("api key", typeof key === "string");
const auth = { authorization: `Bearer ${key}` };
const PROFILE = {
  name: `Flag Test ${RUN}`, tagline: "A flag test room.", ownerName: "Flag Bot", category: "Testing", country: "Belgium",
  story: "Created by e2e/flag-api.mjs.", cta: { label: "Open", url: `${BASE}/` }, brand: { primary: "#2563EB", accent: "#DBEAFE" },
};
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><polygon points="256,256 512,384 256,512 0,384" fill="#D9CDB4" stroke="#F4F1E9" stroke-width="3"/><rect x="322" y="250" width="70" height="52" fill="#10151D" stroke="#F4F1E9" stroke-width="3"/></svg>`;
r = await req.post("/api/v1/drafts", { headers: auth, data: { profile: PROFILE, mainframe: { x: 300, y: 244, w: 112, h: 136 }, svg: SVG } });
check("room draft via API", r.status() === 201 || r.ok(), String(r.status()));

// --- API validation ---
r = await req.get("/api/flags", { headers: auth });
let st = await r.json();
check("GET /api/flags (default flag)", r.ok() && st.latest?.isDefault === true && st.swatches?.length >= 5, `${st.latest?.color} swatches=${st.swatches?.length}`);
r = await req.post("/api/flags", { headers: auth, data: { flag: { color: "red" } } });
check("POST bad colour -> 400", r.status() === 400, (await r.json()).error);
r = await req.post("/api/flags", { headers: auth, data: { flag: { color: "#10151D", logo: pngLogo(160, true) } } });
check("POST opaque PNG -> 400 (needs transparency)", r.status() === 400, (await r.json()).error);
r = await req.post("/api/flags", { headers: auth, data: { flag: { color: "#10151D", logo: "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64") } } });
const svgRes = await r.json();
check("POST SVG with <script> -> rejected or sanitised", r.status() === 400 || !Buffer.from(String(svgRes.flag?.logo ?? "").split(",")[1] ?? "", "base64").toString().includes("<script"), `${r.status()} ${svgRes.error ?? ""}`);
r = await req.post("/api/flags", { headers: auth, data: { flag: { color: "#FF00FF", text: "NEON TEST" } } });
let j = await r.json();
check("POST neon colour -> softened draft", r.status() === 201 && j.flag.color !== "#FF00FF" && j.status === "draft", `${j.flag?.color} ${j.notes?.join(" ")}`);
r = await req.post("/api/flags", { headers: auth, data: { flag: { color: "#72C6BD", logo: pngLogo(200), text: "EST. 2026" } } });
j = await r.json();
check("POST teal + transparent PNG + text -> draft", r.status() === 201 && j.flag.color === "#72C6BD", j.versionId);

// --- MCP set_brand_flag ---
const rpc = async (method, params, id = 1) => {
  const res = await req.post("/api/mcp", { headers: { ...auth, accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" }, data: { jsonrpc: "2.0", id, method, params } });
  const t = await res.text();
  const m = t.match(/^data: (.*)$/m);
  return JSON.parse(m ? m[1] : t);
};
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "flag-e2e", version: "1" } });
const list = await rpc("tools/list", {}, 2);
check("MCP tools/list has set_brand_flag + get_brand_flag", !!list.result?.tools?.some((t) => t.name === "set_brand_flag") && !!list.result?.tools?.some((t) => t.name === "get_brand_flag"));
const call = await rpc("tools/call", { name: "set_brand_flag", arguments: { color: "#F2C06B", logo: "brand", text: "FLAG BOT", submit: false } }, 3);
const txt = call.result?.content?.map((c) => c.text).join("") ?? JSON.stringify(call);
check("MCP set_brand_flag -> private draft", !call.result?.isError && /"status":\s*"draft"/.test(txt), txt.slice(0, 120));

// --- dashboard Flag panel ---
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${BASE}/dashboard/flag`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForSelector(".fe-canvas", { timeout: 120000 });
await page.getByRole("button", { name: /Active teal/ }).click();
await page.locator('.fe-upload input[type="file"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(pngLogo(256).split(",")[1], "base64") });
await page.getByLabel("Banner text").fill("EST. 2026");
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(OUT, "dashboard-flag-editor.png") });
await page.getByRole("button", { name: "Day" }).click();
await page.waitForTimeout(1200);
await page.locator(".fe-stage").screenshot({ path: path.join(OUT, "dashboard-flag-preview-day.png") });
await page.getByRole("button", { name: /Save & submit/ }).click();
await page.waitForSelector(".fe-msg", { timeout: 30000 });
const msg = await page.locator(".fe-msg").innerText();
check("dashboard Save & submit -> submitted for review", /Submitted for admin review/.test(msg), msg.slice(0, 100));
check("dashboard page has no JS errors", errors.length === 0, errors.join(" | ").slice(0, 200));

// --- admin approves -> the flag is live on the map ---
const admin = await browser.newContext({ baseURL: BASE });
r = await admin.request.post("/api/auth/login", { data: { username: "judge1", password: process.env.SEED_PASSWORD ?? "vibetribe-demo" } });
st = await (await req.get("/api/flags", { headers: auth })).json();
r = await admin.request.post(`/api/admin/versions/${st.latest.versionId}/approve`, { data: {} });
check("admin approves the flag version", r.ok(), String(r.status()));
const world = await (await req.get("/api/world")).json();
const rooms = Array.isArray(world) ? world : world.rooms;
const mine = rooms.find((x) => x.profile?.name === PROFILE.name);
check("approved room carries profile.flag in /api/world", mine?.profile?.flag?.color === "#72C6BD" && mine?.profile?.flag?.text === "EST. 2026", JSON.stringify(mine?.profile?.flag ?? null).slice(0, 80));
await admin.close();
await ctx.close();
await browser.close();
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed` + (mine ? `  (room ${mine.slug})` : ""));
process.exit(failed.length ? 1 : 0);
