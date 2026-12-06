// F-4 owner links & files, end to end in a real browser (+ one MCP tool call):
// a fresh member builds a room via the API, an MCP agent adds a link (live build log), the owner uploads a PDF and
// adds a link in /dashboard/links, saves + submits; the draft stays private; an admin approves; a visitor sees the
// file on the profile ("Links & files" tab) and in the room's Downloads shelf, downloads it (attachment, same bytes,
// counted). Screenshots (JPG) go to OUT.
//   BASE_URL=http://localhost:3505 OUT=docs/agents-live node e2e/agents-files-ui.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3505";
const OUT = process.env.OUT ?? "e2e/artifacts/agents-live";
fs.mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36).slice(-5);
const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? `  (${info})` : ""}`);
};
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: "jpeg", quality: 78, ...opts });

/** a tiny valid PDF (no scripts) */
function pdf(text) {
  const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, baseURL: BASE, acceptDownloads: true });
const req = ctx.request;
const user = `files${RUN}`;
let r = await req.post("/api/auth/signup", { data: { username: user, email: `${user}@example.com`, displayName: "Files Bot", password: "files-test-pass-1" } });
check("signup", r.ok(), String(r.status()));
await req.post("/api/auth/pay");
r = await req.post("/api/keys", { data: { name: "files e2e" } });
const key = (await r.json()).key;
const auth = { authorization: `Bearer ${key}` };
const NAME = `Files Cafe ${RUN}`;
const PROFILE = {
  name: NAME, tagline: "Coffee, menus and press kits.", ownerName: "Files Bot", category: "Cafe", country: "Belgium",
  story: "Created by e2e/agents-files-ui.mjs.", cta: { label: "Visit", url: `${BASE}/` }, brand: { primary: "#B86B3A", accent: "#F2C06B" },
};
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><polygon points="256,256 512,384 256,512 0,384" fill="#D9CDB4" stroke="#F4F1E9" stroke-width="3"/><rect x="322" y="250" width="70" height="52" fill="#10151D" stroke="#F4F1E9" stroke-width="3"/></svg>`;
r = await req.post("/api/v1/drafts", { headers: auth, data: { profile: PROFILE, mainframe: { x: 300, y: 244, w: 112, h: 136 }, svg: SVG } });
check("room draft via API key", r.status() === 201 || r.ok(), String(r.status()));

// --- MCP: an agent adds a link (tools/call) -> shows in the live build log ---
const rpc = async (method, params, id = 1) => {
  const res = await req.post("/api/mcp", { headers: { ...auth, accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" }, data: { jsonrpc: "2.0", id, method, params } });
  const t = await res.text();
  const m = t.match(/^data: (.*)$/m);
  return JSON.parse(m ? m[1] : t);
};
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "files-e2e", version: "1" } });
const list = await rpc("tools/list", {}, 2);
const names = new Set((list.result?.tools ?? []).map((t) => t.name));
const want = ["get_profile_extras", "set_links", "add_link", "upload_file", "set_downloads", "set_opening_hours", "save_profile_draft", "get_live_build_link", "get_brand_space", "add_room_item", "create_poll", "post_update", "schedule_launch", "moderate_guestbook"];
check("MCP tools/list has the links/files/hours/live tools + brand space, polls, updates, launches", want.every((n) => names.has(n)), want.filter((n) => !names.has(n)).join(",") || `${names.size} tools`);
let call = await rpc("tools/call", { name: "add_link", arguments: { url: "https://www.instagram.com/filescafe" } }, 3);
let txt = call.result?.content?.map((c) => c.text).join("") ?? JSON.stringify(call);
check("MCP tools/call add_link -> kind guessed (instagram), private working copy", !call.result?.isError && /"kind":\s*"instagram"/.test(txt), txt.slice(0, 100));
call = await rpc("tools/call", { name: "add_room_item", arguments: { kind: "downloads" } }, 4);
txt = call.result?.content?.map((c) => c.text).join("") ?? JSON.stringify(call);
check("MCP add_room_item kind 'downloads' (R-2 brand space tool, reused)", !call.result?.isError, txt.slice(0, 100));

// --- owner: Live build view shows the agent's steps ---
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("/dashboard/agent-live", { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForSelector(".ag-step", { timeout: 60000 });
const stepsText = await page.locator(".ag-log").innerText();
check("Live build log lists the MCP steps (owner only)", /instagram|link/i.test(stepsText), stepsText.split("\n").slice(2, 5).join(" | "));
await page.waitForTimeout(800);
await shot(page, "01-live-build-dashboard");
// the owner's world: a private live-build dock while the agent works (visitors never get it)
await page.goto("/?boot=0&live=1", { waitUntil: "domcontentloaded" });
const dockOk = await page.getByTestId("live-dock").waitFor({ timeout: 60000 }).then(() => true, () => false);
if (dockOk) {
  await page.waitForTimeout(2500);
  await shot(page, "00-world-live-dock-owner");
}
check("owner: live-build dock in the world (private)", dockOk);

// --- owner: /dashboard/links: add a website link + upload a PDF, then save & submit ---
await page.goto("/dashboard/links", { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="links-manager"]', { timeout: 60000 });
await page.getByTestId("link-url").fill("filescafe.example.com");
await page.getByTestId("link-add").click();
await page.waitForFunction(() => document.querySelectorAll("#ag-links-h ~ ol li, section[aria-labelledby='ag-links-h'] ol li").length >= 2, null, { timeout: 15000 });
check("dashboard: link added (2 links incl. the agent's)", true);
const PDF = pdf(`Files Cafe menu ${RUN}`);
await page.getByLabel("File title").fill("Winter menu");
await page.getByTestId("file-input").setInputFiles({ name: "menu.pdf", mimeType: "application/pdf", buffer: PDF });
await page.waitForSelector('[data-testid="links-msg"]', { timeout: 30000 });
const fileId = await page.locator("li.ag-file[data-file-id]").first().getAttribute("data-file-id");
check("dashboard: PDF uploaded and put on the Downloads shelf", !!fileId && (await page.getByRole("button", { name: "On shelf" }).count()) === 1, fileId ?? "");
// a disallowed type is refused with a clear message
await page.getByTestId("file-input").setInputFiles({ name: "setup.exe", mimeType: "application/octet-stream", buffer: Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)]) });
const alert = await page.getByTestId("links-err").innerText({ timeout: 15000 }).catch(() => "");
check("dashboard: an .exe is refused", alert.length > 0, alert.slice(0, 90));
await page.waitForTimeout(400);
await shot(page, "02-dashboard-links-files", { fullPage: true });
// anonymous before approval: private
const anon = await browser.newContext({ baseURL: BASE, acceptDownloads: true });
r = await anon.request.get(`/api/downloads/${fileId}`);
check("draft file is private (anon 404)", r.status() === 404, String(r.status()));
await page.getByTestId("links-submit").click();
await page.waitForFunction(() => /Submitted for admin review/.test(document.querySelector('[data-testid="links-msg"]')?.textContent ?? ""), null, { timeout: 30000 });
check("dashboard: Save & submit -> in review", true);

// --- admin approves ---
const admin = await browser.newContext({ baseURL: BASE });
await admin.request.post("/api/auth/login", { data: { username: "judge1", password: process.env.SEED_PASSWORD ?? "vibetribe-demo" } });
const q = await (await admin.request.get("/api/admin/queue")).json();
const items = Array.isArray(q) ? q : q.queue ?? q.items ?? [];
const v = items.find((x) => JSON.stringify(x).includes(NAME));
const vid = v?.id ?? v?.versionId ?? v?.version?.id;
r = await admin.request.post(`/api/admin/versions/${vid}/approve`, { data: {} });
check("admin approves the version with links + downloads", r.ok(), `${vid} ${r.status()}`);
await admin.close();
const world = await (await req.get("/api/world")).json();
const rooms = Array.isArray(world) ? world : world.rooms;
const slug = rooms.find((x) => x.profile?.name === NAME)?.slug;
check("room is live", !!slug, slug ?? "");
const pub = await (await anon.request.get(`/api/agents/public/${slug}`)).json();
check("public extras: 2 links + 1 download", pub.links?.length === 2 && pub.downloads?.length === 1, `${pub.links?.length} links, ${pub.downloads?.length} downloads`);

// --- visitor: profile tab + download ---
const vp = await anon.newPage();
await vp.setViewportSize({ width: 1440, height: 900 });
vp.on("pageerror", (e) => errors.push(e.message));
await vp.goto(`/p/${slug}?tab=links`, { waitUntil: "domcontentloaded", timeout: 180000 });
await vp.waitForSelector('[data-testid="profile-extras"] a.ag-file', { timeout: 90000 });
check("visitor: profile 'Links & files' tab lists the download + links", (await vp.locator('[data-testid="profile-extras"] a.ag-linkbtn').count()) === 2);
await vp.locator('[data-testid="profile-extras"]').scrollIntoViewIfNeeded();
await vp.waitForTimeout(1200);
await shot(vp, "03-profile-links-files");
const [dl] = await Promise.all([vp.waitForEvent("download", { timeout: 30000 }), vp.locator('[data-testid="profile-extras"] a.ag-file').first().click()]);
const dlPath = await dl.path();
const got = fs.readFileSync(dlPath);
check("visitor: download works (same bytes, suggested name menu.pdf)", got.equals(PDF) && dl.suggestedFilename() === "menu.pdf", `${got.length} bytes, ${dl.suggestedFilename()}`);
r = await anon.request.get(`/api/downloads/${fileId}`);
check("download headers: attachment + nosniff + sandbox CSP", /attachment/.test(r.headers()["content-disposition"] ?? "") && r.headers()["x-content-type-options"] === "nosniff" && /sandbox/.test(r.headers()["content-security-policy"] ?? ""));
const pub2 = await (await anon.request.get(`/api/agents/public/${slug}`, { headers: { "cache-control": "no-cache" } })).json();
check("download counted", (pub2.downloads?.[0]?.downloads ?? 0) >= 1, String(pub2.downloads?.[0]?.downloads));

// --- visitor: inside the room, the Downloads shelf ---
const dialog = vp.locator('[role="dialog"][aria-label*="profile" i]').first();
for (let i = 0; i < 3 && (await dialog.isVisible().catch(() => false)); i++) {
  await vp.keyboard.press("Escape");
  await vp.waitForTimeout(700);
}
const shelfBtn = vp.getByTestId("room-downloads-btn");
const inRoom = await shelfBtn.waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false);
if (inRoom) {
  await shelfBtn.click();
  await vp.getByTestId("room-downloads-panel").waitFor({ timeout: 10000 });
  await vp.waitForTimeout(600);
  await shot(vp, "04-room-downloads-shelf");
}
check("visitor: room view has the Downloads shelf (button -> panel)", inRoom);
check("visitor: no live-build dock", (await vp.getByTestId("live-dock").count()) === 0);

// phone
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: BASE });
const pp = await phone.newPage();
await pp.goto(`/p/${slug}?tab=links`, { waitUntil: "domcontentloaded", timeout: 180000 });
const phoneOk = await pp.waitForSelector('[data-testid="profile-extras"] a.ag-file', { timeout: 90000 }).then(() => true, () => false);
await pp.waitForTimeout(1000);
await shot(pp, "05-phone-profile-links-files");
check("phone 390: profile tab shows the download", phoneOk);
await phone.close();

// --- owner removes the file: gone at once ---
r = await req.delete(`/api/agents/files/${fileId}`);
const after = await anon.request.get(`/api/downloads/${fileId}`);
check("owner removes the file -> 404 for visitors", r.ok() && after.status() === 404, `${r.status()} -> ${after.status()}`);

check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 200));
await anon.close();
await ctx.close();
await browser.close();
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed  (room ${slug})`);
process.exit(failed.length ? 1 : 0);
