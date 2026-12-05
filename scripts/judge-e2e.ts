/**
 * JUDGE TEST — replays the judging script (brief p.20) against any deployment and prints a
 * PASS / FAIL / SKIP table. Our safety net for the four eligibility gates.
 *
 *   npm run judge:e2e -- --base http://localhost:3000
 *   npx tsx scripts/judge-e2e.ts --base https://vibetribe.apps.breezedeploy.dev [--approve]
 *
 * Options
 *   --base <url>          deployment to test (default http://localhost:3000, or $JUDGE_BASE)
 *   --user / --password   admin (judge) account used for the approval step (judge1 / vibetribe-demo)
 *   --approve             allow approving the test room on a NON-local base (it becomes public on the map)
 *   --no-browser          skip the Playwright part (step 7 browser checks)
 *   --json <file>         also write the results as JSON (default e2e/artifacts/judge-report.json)
 *
 * Every step is independent: when an endpoint from a lane that is not merged/deployed yet answers
 * 404 the step is SKIPPED with the reason, and later steps fall back where they can.
 * See docs/judge-test.md.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- free-form JSON from the API under test */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";

/* ------------------------------------ args ------------------------------------ */

const argv = process.argv.slice(2);
const arg = (name: string, def?: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const flag = (name: string) => argv.includes(`--${name}`);
/**
 * the world the judge journey (step 7) runs in. HOLO is the default world, so the default journey is "holo" (the
 * holographic map, as a visitor without cookies gets it); JUDGE_ENGINE=2d / 3d runs the classic world (?world=classic).
 */
const JUDGE_ENGINE = process.env.JUDGE_ENGINE ?? "holo";
const BASE = (arg("base") ?? process.env.JUDGE_BASE ?? "http://localhost:3000").replace(/\/+$/, "");
const ADMIN_USER = arg("user") ?? process.env.JUDGE_USER ?? "judge1";
const ADMIN_PASS = arg("password") ?? process.env.JUDGE_PASSWORD ?? "vibetribe-demo";
const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(BASE);
const ALLOW_APPROVE = IS_LOCAL || flag("approve");
const BROWSER = !flag("no-browser");
const ROOT = path.resolve(__dirname, "..");
const ARTIFACTS = path.join(ROOT, "e2e", "artifacts");
const JSON_OUT = arg("json") ?? path.join(ARTIFACTS, "judge-report.json");

/* ------------------------------------ http ------------------------------------ */

type Res = { status: number; headers: Headers; text: string; body: Buffer; json: any; url: string; method: string };
let last: Res | null = null;

class Actor {
  cookies = new Map<string, string>();
  constructor(public name: string) {}
  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  store(h: Headers) {
    for (const c of h.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = c.split(";");
      const eq = pair.indexOf("=");
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => /max-age=0\b/i.test(a) || (/expires=/i.test(a) && Date.parse(a.split("=")[1]) < Date.now()));
      if (!v || expired) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }
}

type ReqOpts = { json?: unknown; form?: FormData; urlencoded?: Record<string, string>; headers?: Record<string, string>; bearer?: string; raw?: string };

async function http(actor: Actor | null, method: string, url: string, o: ReqOpts = {}): Promise<Res> {
  const full = url.startsWith("http") ? url : BASE + url;
  const headers: Record<string, string> = { "user-agent": "vibe-tribe-judge-e2e/1.0", ...o.headers };
  if (actor?.cookies.size) headers.cookie = actor.cookieHeader();
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.json);
  } else if (o.form) body = o.form;
  else if (o.urlencoded) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(o.urlencoded).toString();
  } else if (o.raw !== undefined) body = o.raw;
  const r = await fetch(full, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(60_000) });
  actor?.store(r.headers);
  const buf = Buffer.from(await r.arrayBuffer());
  const text = /^(image|application\/pdf|application\/octet)/.test(r.headers.get("content-type") ?? "") ? `<${buf.length} bytes ${r.headers.get("content-type")}>` : buf.toString("utf8");
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  last = { status: r.status, headers: r.headers, text, body: buf, json, url: full, method };
  return last;
}

/* ----------------------------------- runner ----------------------------------- */

type Status = "PASS" | "FAIL" | "SKIP";
type Row = { id: string; gate: string; step: string; status: Status; ms: number; detail: string; response?: string };
const rows: Row[] = [];

class Skip extends Error {}
class Fail extends Error {}
const skip = (why: string): never => {
  throw new Skip(why);
};
const fail = (why: string): never => {
  throw new Fail(why);
};
function expect(cond: unknown, why: string): asserts cond {
  if (!cond) fail(why);
}
/** A 404/405 from a route that belongs to another lane means "not merged/deployed yet". */
function missing(r: Res, what: string) {
  if (r.status === 404 || r.status === 405) skip(`${what} not available (${r.status} ${r.method} ${new URL(r.url).pathname}) — lane not merged/deployed?`);
}
const snippet = (r: Res | null) =>
  r ? `${r.method} ${new URL(r.url).pathname}${new URL(r.url).search} -> ${r.status} ${r.text.replace(/\s+/g, " ").slice(0, 400)}` : "";

async function step(id: string, gate: string, name: string, fn: () => Promise<string | void>) {
  const t0 = Date.now();
  last = null;
  let status: Status = "PASS";
  let detail = "";
  let response: string | undefined;
  try {
    detail = (await fn()) || "";
  } catch (e) {
    if (e instanceof Skip) {
      status = "SKIP";
      detail = e.message;
    } else {
      status = "FAIL";
      detail = e instanceof Fail ? e.message : `threw: ${(e as Error)?.stack?.split("\n").slice(0, 3).join(" | ") ?? e}`;
      response = snippet(last);
    }
  }
  const row: Row = { id, gate, step: name, status, ms: Date.now() - t0, detail, response };
  rows.push(row);
  const icon = { PASS: "\x1b[32mPASS\x1b[0m", FAIL: "\x1b[31mFAIL\x1b[0m", SKIP: "\x1b[33mSKIP\x1b[0m" }[status];
  console.log(`${icon} ${id.padEnd(4)} ${name}${detail ? ` — ${detail}` : ""}`);
  if (response) console.log(`       ${response}`);
}

/* ---------------------------------- fixtures ---------------------------------- */

const RUN = randomBytes(4).toString("hex");
const USERNAME = `e2e-${RUN}`;
const PASSWORD = `judge-${randomBytes(6).toString("hex")}`;
const ROOM_NAME = `E2E Test Room ${RUN}`;

const PROFILE = {
  name: ROOM_NAME,
  tagline: "An automated judge test room. Safe to ignore.",
  ownerName: "Judge Bot",
  category: "Testing",
  country: "Belgium",
  region: "Ghent",
  headline: "Inside the judge robot's lab",
  story: "This room was created by scripts/judge-e2e.ts to prove the four eligibility gates work end to end.",
  audience: "The Vibe Tribe team",
  price: "Free",
  metric: { value: "4", label: "gates checked", asOf: new Date().toISOString().slice(0, 10) },
  cta: { label: "Read the brief", url: `${BASE}/api/brief` },
  contact: { label: "Contact the team", url: BASE },
  featuredWork: [{ title: "Judge test", description: "Signup, payment, API key, MCP, PDF, PNG, approval, share link." }],
};
const MAINFRAME = { x: 300, y: 244, w: 112, h: 136 };
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<style>@keyframes blink{0%,100%{opacity:1}50%{opacity:.35}} .scr{animation:blink 1.6s ease-in-out infinite}</style>
<polygon points="256,256 512,384 256,512 0,384" fill="#D9CDB4" stroke="#F4F1E9" stroke-width="3" stroke-linejoin="round"/>
<path d="M304 328 L356 302 L408 328 L356 354 Z" fill="#24303D" stroke="#F4F1E9" stroke-width="3"/>
<rect x="322" y="250" width="70" height="52" fill="#10151D" stroke="#F4F1E9" stroke-width="3"/>
<rect class="scr" x="329" y="257" width="56" height="38" fill="#72C6BD"/>
<rect x="150" y="150" width="130" height="36" rx="6" fill="#F2C06B" stroke="#F4F1E9" stroke-width="3"/>
<text x="215" y="174" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="16" fill="#10151D">E2E ${RUN}</text>
</svg>`;

/** A valid transparent 512x512 RGBA room: painted floor diamond + a mainframe box, rest transparent. */
function makeRoomPng(): Buffer {
  const png = new PNG({ width: 512, height: 512 });
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const inFloor = Math.abs(x - 256) / 256 + Math.abs(y - 384) / 128 <= 1;
      const inBox = x >= 322 && x < 392 && y >= 250 && y < 330;
      const c = inBox ? [0x72, 0xc6, 0xbd] : inFloor ? [0xd9, 0xcd, 0xb4] : [0, 0, 0];
      png.data[i] = c[0];
      png.data[i + 1] = c[1];
      png.data[i + 2] = c[2];
      png.data[i + 3] = inBox || inFloor ? 255 : 0;
    }
  return PNG.sync.write(png, { colorType: 6 });
}

/** Text drawn into a PDF (pdf-lib writes hex/literal strings with Tj/TJ inside Flate streams). */
async function pdfText(buf: Buffer): Promise<{ pages: number; text: string }> {
  const doc = await PDFDocument.load(buf);
  let text = "";
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    let s: string;
    try {
      s = Buffer.from(decodePDFRawStream(obj).decode()).toString("latin1");
    } catch {
      continue;
    }
    for (const m of s.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) text += Buffer.from(m[1], "hex").toString("latin1") + "\n";
    for (const m of s.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) text += m[1] + "\n";
  }
  return { pages: doc.getPageCount(), text };
}

/** Parse a JSON-RPC answer that may come back as JSON or as an SSE stream. */
function rpcBody(r: Res): any {
  if (r.json) return r.json;
  const data = r.text
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  for (const d of data.reverse()) {
    try {
      return JSON.parse(d);
    } catch {
      /* next */
    }
  }
  return null;
}

let rpcId = 0;
async function mcp(token: string | null | undefined, method: string, params?: unknown, notify = false) {
  const msg = notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: ++rpcId, method, params };
  const r = await http(null, "POST", "/api/mcp", {
    json: msg,
    bearer: token ?? undefined,
    headers: { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
  });
  return { r, body: notify ? null : rpcBody(r) };
}
const toolText = (result: any) => ((result?.content ?? []) as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text).join("\n");

/* ----------------------------------- state ------------------------------------ */

const member = new Actor("member");
const admin = new Actor("admin");
const S: {
  paid?: boolean;
  apiKey?: string;
  connected?: boolean;
  apiDraft?: string;
  mcpDraft?: string;
  pngDraft?: string;
  submitted?: string;
  slug?: string;
  approvedXY?: [number, number];
  shareSlug?: string;
  shareName?: string;
  oauthToken?: string;
} = {};

/* ------------------------------------ steps ----------------------------------- */

async function main() {
  console.log(`\nVibe Tribe judge test — ${BASE}  (run ${RUN}, member ${USERNAME})\n`);
  mkdirSync(ARTIFACTS, { recursive: true });

  await step("0", "-", "Health check", async () => {
    const r = await http(null, "GET", "/api/health");
    expect(r.status === 200, `GET /api/health returned ${r.status}`);
    return r.text.slice(0, 80);
  });

  /* 1. member + payment */
  await step("1.1", "setup", "Sign up a fresh member", async () => {
    const r = await http(member, "POST", "/api/auth/signup", {
      json: { username: USERNAME, email: `${USERNAME}@example.com`, displayName: "Judge Bot", password: PASSWORD },
    });
    expect(r.status === 200 || r.status === 201, `signup returned ${r.status}`);
    expect(member.cookies.size > 0, "no session cookie set after signup");
    return `@${r.json?.user?.username ?? USERNAME}`;
  });

  await step("1.2", "setup", "Simulated $10 payment", async () => {
    if (!member.cookies.size) skip("no member session (1.1 failed)");
    const r = await http(member, "POST", "/api/auth/pay");
    expect(r.status === 200, `pay returned ${r.status}`);
    const me = await http(member, "GET", "/api/auth/me");
    expect(me.json?.user?.membershipPaid === true, "GET /api/auth/me does not show membershipPaid=true");
    S.paid = true;
    return `${r.json?.amount ?? "$10"} simulated`;
  });

  /* 2. gate 2: API key */
  await step("2.1", "gate 2", "Create an API key (POST /api/keys)", async () => {
    if (!S.paid) skip("member not set up (1.x)");
    const r = await http(member, "POST", "/api/keys", { json: { name: `judge-e2e ${RUN}` } });
    missing(r, "API key endpoint");
    expect(r.status === 200 || r.status === 201, `POST /api/keys returned ${r.status}`);
    const key = r.json?.key as string | undefined;
    expect(typeof key === "string" && key.startsWith("vt_live_"), "response has no vt_live_ key");
    S.apiKey = key;
    return `${key.slice(0, 12)}… (shown once)`;
  });

  await step("2.2", "gate 2", "POST /api/v1/drafts with Bearer key -> private draft", async () => {
    if (!S.apiKey) skip("no API key (2.1)");
    const r = await http(null, "POST", "/api/v1/drafts", { bearer: S.apiKey, json: { profile: PROFILE, mainframe: MAINFRAME, svg: SVG } });
    missing(r, "REST API /api/v1/drafts");
    expect(r.status === 201 || r.status === 200, `POST /api/v1/drafts returned ${r.status}`);
    S.connected = true;
    const d = r.json?.draft ?? r.json;
    const id = d?.versionId ?? d?.id;
    expect(typeof id === "string", "no draft id in the response");
    expect(d.status === "draft", `draft status is ${d.status}, expected draft`);
    S.apiDraft = id;
    S.slug ??= r.json?.room?.slug;
    return `${id} status=${d.status} source=${d.source ?? "?"}`;
  });

  await step("2.3", "gate 2", "API draft is private (art 404 without auth, 200 with key)", async () => {
    if (!S.apiDraft) skip("no API draft (2.2)");
    const anon = await http(null, "GET", `/api/art/${S.apiDraft}`);
    expect([401, 403, 404].includes(anon.status), `anonymous GET /api/art/<draft> returned ${anon.status} — drafts must be private`);
    const own = await http(null, "GET", `/api/art/${S.apiDraft}`, { bearer: S.apiKey });
    expect(own.status === 200, `owner GET /api/art/<draft> returned ${own.status}`);
    const v = await http(null, "GET", `/api/v1/drafts/${S.apiDraft}`, { bearer: S.apiKey });
    const st = v.json?.draft?.status ?? v.json?.status;
    return `anon ${anon.status}, owner ${own.status} ${own.headers.get("content-type")}${st ? `, GET /api/v1/drafts/:id status=${st}` : ""}`;
  });

  /* 3. gate 1: MCP */
  let resourceMetadata: string | undefined;
  let asMeta: any;
  await step("3.1", "gate 1", "Unauthenticated POST /api/mcp -> 401 + WWW-Authenticate resource_metadata", async () => {
    const { r } = await mcp(null, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "judge-e2e", version: "1" } });
    missing(r, "MCP endpoint");
    expect(r.status === 401, `expected 401, got ${r.status}`);
    const wa = r.headers.get("www-authenticate") ?? "";
    expect(/resource_metadata/i.test(wa), `WWW-Authenticate lacks resource_metadata: "${wa}"`);
    resourceMetadata = /resource_metadata="([^"]+)"/i.exec(wa)?.[1];
    return wa.slice(0, 140);
  });

  await step("3.2", "gate 1", "OAuth discovery (protected resource + authorization server metadata)", async () => {
    const prUrl = resourceMetadata ?? `${BASE}/.well-known/oauth-protected-resource/api/mcp`;
    const pr = await http(null, "GET", prUrl);
    missing(pr, "protected-resource metadata");
    expect(pr.status === 200 && pr.json, `${prUrl} returned ${pr.status}`);
    const asBase = (pr.json.authorization_servers?.[0] as string | undefined)?.replace(/\/+$/, "");
    expect(asBase, "protected-resource metadata has no authorization_servers");
    const u = new URL(asBase);
    const asUrl = `${u.origin}/.well-known/oauth-authorization-server${u.pathname === "/" ? "" : u.pathname}`;
    const as = await http(null, "GET", asUrl);
    expect(as.status === 200 && as.json, `${asUrl} returned ${as.status}`);
    for (const k of ["authorization_endpoint", "token_endpoint"]) expect(as.json[k], `AS metadata lacks ${k}`);
    expect((as.json.code_challenge_methods_supported ?? []).includes("S256"), "AS metadata does not advertise PKCE S256");
    asMeta = as.json;
    return `resource=${pr.json.resource ?? "?"}; DCR ${as.json.registration_endpoint ? "yes" : "no"}`;
  });

  let tools: string[] = [];
  await step("3.3", "gate 1", "MCP initialize with the API key as Bearer", async () => {
    if (!S.apiKey) skip("no API key (2.1)");
    const { r, body } = await mcp(S.apiKey, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "judge-e2e", version: "1" } });
    missing(r, "MCP endpoint");
    expect(r.status === 200, `initialize returned ${r.status}`);
    expect(body?.result?.serverInfo, "initialize result has no serverInfo");
    await mcp(S.apiKey, "notifications/initialized", undefined, true);
    S.connected = true;
    return `${body.result.serverInfo.name} ${body.result.serverInfo.version ?? ""} protocol ${body.result.protocolVersion}`;
  });

  await step("3.4", "gate 1", "MCP tools/list has create_room_draft, preview_room, submit_for_review", async () => {
    if (!S.apiKey) skip("no API key (2.1)");
    const { r, body } = await mcp(S.apiKey, "tools/list", {});
    missing(r, "MCP endpoint");
    tools = (body?.result?.tools ?? []).map((t: { name: string }) => t.name);
    const need = ["create_room_draft", "preview_room", "submit_for_review"];
    const lacking = need.filter((n) => !tools.includes(n));
    expect(!lacking.length, `missing tools: ${lacking.join(", ")} (have: ${tools.join(", ")})`);
    return `${tools.length} tools: ${tools.join(", ")}`;
  });

  await step("3.5", "gate 1", "MCP tools/call create_room_draft -> private draft", async () => {
    if (!S.apiKey) skip("no API key (2.1)");
    if (tools.length && !tools.includes("create_room_draft")) skip("create_room_draft not listed (3.4)");
    const { r, body } = await mcp(S.apiKey, "tools/call", { name: "create_room_draft", arguments: { profile: PROFILE, mainframe: MAINFRAME, svg: SVG } });
    missing(r, "MCP endpoint");
    expect(r.status === 200 && body?.result, `tools/call returned ${r.status}`);
    const txt = toolText(body.result);
    expect(!body.result.isError, `tool returned an error: ${txt.slice(0, 200)}`);
    const id = (body.result.structuredContent?.versionId as string | undefined) ?? /\bver_[a-z0-9]+/i.exec(txt)?.[0];
    expect(id, "no versionId in the tool result");
    const anon = await http(null, "GET", `/api/art/${id}`);
    expect([401, 403, 404].includes(anon.status), `anonymous GET /api/art/${id} returned ${anon.status} — must be private`);
    S.mcpDraft = id;
    return `${id}, anonymous art ${anon.status}`;
  });

  await step("3.6", "gate 1", "Full OAuth dance: DCR -> authorize (session) -> PKCE token -> MCP", async () => {
    if (!asMeta) skip("no AS metadata (3.2)");
    if (!asMeta.registration_endpoint) skip("AS has no registration_endpoint (DCR)");
    if (!member.cookies.size) skip("no member session (1.1)");
    const redirectUri = "http://127.0.0.1:53682/callback";
    const reg = await http(null, "POST", asMeta.registration_endpoint, {
      json: { client_name: "judge-e2e", redirect_uris: [redirectUri], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
    });
    expect(reg.status === 201 || reg.status === 200, `DCR returned ${reg.status}`);
    const clientId = reg.json?.client_id;
    expect(clientId, "DCR response has no client_id");
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const state = randomBytes(8).toString("hex");
    const resource = `${BASE}/api/mcp`;
    const params: Record<string, string> = { response_type: "code", client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state, scope: "rooms", resource };
    const auth = await http(member, "GET", `${asMeta.authorization_endpoint}?${new URLSearchParams(params)}`);
    let location = auth.headers.get("location") ?? "";
    if (!location.startsWith(redirectUri)) {
      expect(auth.status === 200, `authorize page returned ${auth.status}`);
      // consent form: post the approval the way the browser would
      const action = /<form[^>]*action="([^"]*decision[^"]*)"/i.exec(auth.text)?.[1]?.replace(/&amp;/g, "&") ?? "/oauth/authorize/decision";
      const form: Record<string, string> = { ...params };
      for (const m of auth.text.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
        const n = /name="([^"]+)"/.exec(m[0])?.[1];
        const v = /value="([^"]*)"/.exec(m[0])?.[1];
        if (n && v !== undefined) form[n] = v.replace(/&amp;/g, "&").replace(/&quot;/g, '"');
      }
      form.decision = "approve";
      const dec = await http(member, "POST", new URL(action, asMeta.authorization_endpoint).toString(), { urlencoded: form, headers: { origin: BASE } });
      location = dec.headers.get("location") ?? "";
      expect([302, 303, 307].includes(dec.status) && location.startsWith(redirectUri), `consent POST returned ${dec.status} -> ${location || "(no redirect)"}`);
    }
    const back = new URL(location);
    expect(!back.searchParams.get("error"), `authorize error: ${back.searchParams.get("error")} ${back.searchParams.get("error_description") ?? ""}`);
    expect(back.searchParams.get("state") === state, "state mismatch on redirect");
    const code = back.searchParams.get("code");
    expect(code, "no code on redirect");
    const tok = await http(null, "POST", asMeta.token_endpoint, {
      urlencoded: { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier, resource },
    });
    expect(tok.status === 200 && tok.json?.access_token, `token endpoint returned ${tok.status}`);
    S.oauthToken = tok.json.access_token;
    const { r, body } = await mcp(S.oauthToken!, "tools/list", {});
    expect(r.status === 200 && body?.result?.tools?.length, `tools/list with the OAuth token returned ${r.status}`);
    S.connected = true;
    return `client ${String(clientId).slice(0, 14)}…, token_type ${tok.json.token_type}, refresh ${tok.json.refresh_token ? "yes" : "no"}, ${body.result.tools.length} tools`;
  });

  /* 4. gate 3: PDF */
  await step("4.1", "gate 3", "GET /api/brief -> PDF, > 5 pages, mentions 512", async () => {
    const r = await http(member.cookies.size ? member : null, "GET", "/api/brief");
    missing(r, "PDF brief");
    expect(r.status === 200, `GET /api/brief returned ${r.status}`);
    expect((r.headers.get("content-type") ?? "").includes("application/pdf"), `content-type is ${r.headers.get("content-type")}`);
    expect(r.body.subarray(0, 5).toString() === "%PDF-", "body does not start with %PDF-");
    const { pages, text } = await pdfText(r.body);
    writeFileSync(path.join(ARTIFACTS, "room-brief.pdf"), r.body);
    expect(pages > 5, `only ${pages} pages`);
    expect(text.includes("512"), "no '512' in the PDF text");
    const cd = r.headers.get("content-disposition") ?? "";
    return `${pages} pages, ${(r.body.length / 1024).toFixed(0)} KB, text has 512${text.includes(USERNAME) ? " + personalised" : ""}; ${cd.includes("attachment") ? "attachment" : "inline"}`;
  });

  /* 5. gate 4: PNG */
  await step("5.1", "gate 4", "Upload transparent 512x512 PNG (POST /api/rooms/png) -> private draft, source png", async () => {
    if (!member.cookies.size) skip("no member session (1.1)");
    const fd = new FormData();
    fd.set("file", new Blob([new Uint8Array(makeRoomPng())], { type: "image/png" }), "room.png");
    fd.set("profile", JSON.stringify(PROFILE));
    fd.set("mainframe", JSON.stringify(MAINFRAME));
    const r = await http(member, "POST", "/api/rooms/png", { form: fd });
    missing(r, "PNG upload route");
    if (r.status === 403 && !S.connected) skip("member is not agent-connected because gates 1/2 were unavailable — the upload correctly refuses (403)");
    expect(r.status === 201 || r.status === 200, `upload returned ${r.status}`);
    const d = r.json?.draft;
    expect(d?.source === "png" && d?.status === "draft", `draft source=${d?.source} status=${d?.status}`);
    const anon = await http(null, "GET", `/api/art/${d.id}`);
    expect([401, 403, 404].includes(anon.status), `anonymous art for the PNG draft returned ${anon.status}`);
    S.pngDraft = d.id;
    S.slug ??= r.json?.room?.slug;
    return `${d.id} v${d.version} source=png status=draft, anonymous art ${anon.status}`;
  });

  await step("5.2", "gate 4", "PNG route rejects an opaque PNG with a clear message", async () => {
    if (!member.cookies.size) skip("no member session (1.1)");
    const png = new PNG({ width: 512, height: 512 });
    png.data.fill(255);
    const fd = new FormData();
    fd.set("file", new Blob([new Uint8Array(PNG.sync.write(png))], { type: "image/png" }), "opaque.png");
    fd.set("profile", JSON.stringify(PROFILE));
    fd.set("mainframe", JSON.stringify(MAINFRAME));
    const r = await http(member, "POST", "/api/rooms/png", { form: fd });
    missing(r, "PNG upload route");
    if (r.status === 403 && !S.connected) skip("member not agent-connected (see 5.1)");
    expect(r.status === 422 || r.status === 400, `opaque PNG returned ${r.status}, expected 422`);
    return `${r.status}: ${String(r.json?.error ?? "").slice(0, 90)}`;
  });

  /* 6. submit -> approve -> world */
  await step("6.1", "review", "Owner submits a draft for review", async () => {
    const id = S.apiDraft ?? S.mcpDraft ?? S.pngDraft;
    if (!id) skip("no draft from any route (2.2 / 3.5 / 5.1)");
    let r = await http(member, "POST", `/api/drafts/${id}/submit`);
    if ((r.status === 404 || r.status === 405) && S.apiKey) r = await http(null, "POST", `/api/v1/drafts/${id}/submit`, { bearer: S.apiKey });
    missing(r, "submit endpoint (/api/drafts/:id/submit or /api/v1/drafts/:id/submit)");
    expect(r.status === 200, `submit returned ${r.status}`);
    const st = r.json?.version?.status ?? r.json?.draft?.status;
    expect(st === "submitted", `status after submit is ${st}`);
    S.submitted = id;
    return `${id} -> submitted via ${new URL(last!.url).pathname}`;
  });

  await step("6.2", "review", `Admin signs in (${ADMIN_USER})`, async () => {
    const r = await http(admin, "POST", "/api/auth/login", { json: { username: ADMIN_USER, password: ADMIN_PASS } });
    expect(r.status === 200, `login returned ${r.status}`);
    expect(r.json?.user?.role === "admin", `${ADMIN_USER} is not an admin`);
    return `role=${r.json.user.role}`;
  });

  await step("6.3", "review", "Admin approves the submitted draft", async () => {
    if (!S.submitted) skip("nothing submitted (6.1)");
    if (!admin.cookies.size) skip("admin not signed in (6.2)");
    if (!ALLOW_APPROVE) skip(`not approving on a public deployment (${BASE}) — pass --approve to place the test room on the live map`);
    const q = await http(admin, "GET", "/api/admin/queue");
    missing(q, "admin queue API");
    expect(q.status === 200, `GET /api/admin/queue returned ${q.status}`);
    expect(q.text.includes(S.submitted!), "submitted draft is not in the admin queue");
    const r = await http(admin, "POST", `/api/admin/versions/${S.submitted}/approve`, { json: {} });
    missing(r, "admin approve API");
    expect(r.status === 200, `approve returned ${r.status}`);
    const room = r.json?.room;
    S.slug = room?.slug ?? S.slug;
    const x = room?.x ?? room?.gridX;
    const y = room?.y ?? room?.gridY;
    if (typeof x === "number" && typeof y === "number") S.approvedXY = [x, y];
    return `placed ${S.slug} at (${x}, ${y})`;
  });

  await step("6.4", "review", "Approved room appears in GET /api/world with x,y", async () => {
    const r = await http(null, "GET", "/api/world");
    expect(r.status === 200, `GET /api/world returned ${r.status}`);
    const list: any[] = Array.isArray(r.json) ? r.json : (r.json?.rooms ?? []);
    expect(list.length > 0, "world has no rooms at all");
    const pick = (S.slug && list.find((x) => x.slug === S.slug)) || null;
    if (!S.approvedXY) {
      // front-most room (largest x+y): nothing in front of it covers its floor in the iso view
      const seed = [...list].sort((a, b) => b.x + b.y - (a.x + a.y) || b.x - a.x)[0];
      S.shareSlug = seed.slug;
      S.shareName = seed.profile?.name;
      skip(`approval did not run; world has ${list.length} rooms (share-link checks use '${seed.slug}')`);
    }
    expect(pick, `room ${S.slug} is not in /api/world`);
    expect(typeof pick.x === "number" && typeof pick.y === "number", "room has no numeric x,y");
    S.shareSlug = pick.slug;
    S.shareName = pick.profile?.name;
    return `${pick.slug} at (${pick.x}, ${pick.y}); ${list.length} live rooms`;
  });

  /* 7. share link */
  let ogImage: string | undefined;
  await step("7.1", "share", "GET /p/<slug> 200 with og:image", async () => {
    if (!S.shareSlug) {
      const w = await http(null, "GET", "/api/world");
      const first = [...(w.json?.rooms ?? w.json ?? [])].sort((a: any, b: any) => b.x + b.y - (a.x + a.y))[0];
      if (!first) skip("no live rooms to share");
      S.shareSlug = first.slug;
      S.shareName = first.profile?.name;
    }
    const r = await http(null, "GET", `/p/${encodeURIComponent(S.shareSlug!)}`);
    missing(r, "share route /p/[slug]");
    expect(r.status === 200, `GET /p/${S.shareSlug} returned ${r.status}`);
    ogImage = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(r.text)?.[1] ?? /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i.exec(r.text)?.[1];
    expect(ogImage, "no og:image meta tag");
    const title = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(r.text)?.[1];
    return `og:image ${ogImage}${title ? `; og:title "${title.slice(0, 50)}"` : ""}`;
  });

  await step("7.2", "share", "og:image URL resolves to an image", async () => {
    if (!ogImage) skip("no og:image (7.1)");
    const r = await http(null, "GET", ogImage!.replace(/&amp;/g, "&"));
    expect(r.status === 200, `og:image ${ogImage} returned ${r.status}`);
    expect((r.headers.get("content-type") ?? "").startsWith("image/"), `og:image content-type is ${r.headers.get("content-type")}`);
    return `${r.headers.get("content-type")} ${(r.body.length / 1024).toFixed(0)} KB`;
  });

  await browserSteps();
}

/* ------------------------------- step 7: browser ------------------------------- */

async function browserSteps() {
  // ENGINES (one engine; default JUDGE_ENGINE): which world the browser journey runs in ("holo" = the holographic map)
  const engineTag = (process.env.ENGINES ?? JUDGE_ENGINE) === "2d" ? "" : `-${process.env.ENGINES ?? JUDGE_ENGINE}`;
  const projects = ["desktop-1440x900", "phone-390x844"].map((p) => p + engineTag);
  const why = !BROWSER ? "--no-browser" : !S.shareSlug ? "no room slug to open (7.1)" : rows.find((r) => r.id === "7.1")?.status !== "PASS" ? "share route unavailable (7.1)" : null;
  if (why) {
    for (const p of projects) rows.push({ id: `7.${projects.indexOf(p) + 3}`, gate: "share", step: `Browser ${p}: share link -> profile -> map -> room -> mainframe`, status: "SKIP", ms: 0, detail: why });
    for (const r of rows.slice(-2)) console.log(`\x1b[33mSKIP\x1b[0m ${r.id.padEnd(4)} ${r.step} — ${r.detail}`);
    return;
  }
  const e2e = path.join(ROOT, "e2e");
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  if (!existsSync(path.join(e2e, "node_modules", "@playwright", "test"))) {
    console.log("\n(installing the dev-only Playwright runner into e2e/node_modules — one time)");
    spawnSync(npm, ["install", "--prefix", e2e, "--no-audit", "--no-fund"], { stdio: "inherit", shell: process.platform === "win32" });
  }
  const report = path.join(ARTIFACTS, "playwright-report.json");
  rmSync(report, { force: true }); // never read a previous run's results
  const t0 = Date.now();
  // Only the judge's share-link journey; other lanes' specs (e.g. connect) are run separately.
  const res = spawnSync(npx, ["--prefix", e2e, "playwright", "test", "share-link.spec.mjs", "-c", path.join(e2e, "playwright.config.mjs")], {
    cwd: e2e,
    env: { ...process.env, ENGINES: process.env.ENGINES ?? JUDGE_ENGINE, BASE_URL: BASE, ROOM_SLUG: S.shareSlug!, ROOM_NAME: S.shareName ?? "", PW_JSON_OUT: report },
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: 600_000,
  });
  writeFileSync(path.join(ARTIFACTS, "playwright-output.txt"), `${res.stdout ?? ""}
${res.stderr ?? ""}
${res.error ?? ""}`);
  let parsed: any = null;
  try {
    parsed = JSON.parse(readFileSync(report, "utf8"));
  } catch {
    /* runner failed to start */
  }
  const results = new Map<string, { status: string; error?: string; ms: number }>();
  const walk = (suite: any) => {
    for (const s of suite.suites ?? []) walk(s);
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests ?? []) {
        const rr = t.results?.[t.results.length - 1];
        results.set(t.projectName, { status: rr?.status ?? t.status, error: rr?.error?.message?.split("\n").slice(0, 3).join(" ").replace(/\x1b\[[0-9;]*m/g, ""), ms: rr?.duration ?? 0 });
      }
  };
  if (parsed) walk(parsed);
  projects.forEach((p, i) => {
    const r = results.get(p);
    const row: Row = {
      id: `7.${i + 3}`,
      gate: "share",
      step: `Browser ${p}: share link -> profile -> map -> room -> mainframe`,
      status: r ? (r.status === "passed" ? "PASS" : r.status === "skipped" ? "SKIP" : "FAIL") : "FAIL",
      ms: r?.ms ?? Date.now() - t0,
      detail: r ? (r.status === "passed" ? `screenshots in e2e/artifacts/${p}-*.png` : (r.error ?? r.status)) : `Playwright did not run: ${(res.stderr || res.stdout || String(res.error ?? "")).trim().split("\n").slice(-3).join(" ").slice(0, 300)}`,
    };
    rows.push(row);
    const icon = { PASS: "\x1b[32mPASS\x1b[0m", FAIL: "\x1b[31mFAIL\x1b[0m", SKIP: "\x1b[33mSKIP\x1b[0m" }[row.status];
    console.log(`${icon} ${row.id.padEnd(4)} ${row.step} — ${row.detail}`);
  });
}

/* ------------------------------------ table ----------------------------------- */

function table() {
  const w = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
  const line = `+${"-".repeat(6)}+${"-".repeat(8)}+${"-".repeat(62)}+${"-".repeat(6)}+${"-".repeat(8)}+`;
  console.log(`\n${line}\n| ${w("#", 4)} | ${w("Gate", 6)} | ${w("Step", 60)} | ${w("Res", 4)} | ${w("ms", 6)} |\n${line}`);
  for (const r of rows) console.log(`| ${w(r.id, 4)} | ${w(r.gate, 6)} | ${w(r.step, 60)} | ${w(r.status, 4)} | ${w(String(r.ms), 6)} |`);
  console.log(line);
  const n = (s: Status) => rows.filter((r) => r.status === s).length;
  console.log(`${BASE}: ${n("PASS")} passed, ${n("FAIL")} failed, ${n("SKIP")} skipped`);
  const failed = rows.filter((r) => r.status === "FAIL");
  if (failed.length) {
    console.log("\nFailures:");
    for (const f of failed) console.log(`  ${f.id} ${f.step}\n     why: ${f.detail}${f.response ? `\n     response: ${f.response}` : ""}`);
  }
  const skipped = rows.filter((r) => r.status === "SKIP");
  if (skipped.length) {
    console.log("\nSkipped:");
    for (const s of skipped) console.log(`  ${s.id} ${s.step}: ${s.detail}`);
  }
  mkdirSync(path.dirname(JSON_OUT), { recursive: true });
  writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, run: RUN, member: USERNAME, at: new Date().toISOString(), rows }, null, 2));
  console.log(`\nJSON report: ${path.relative(process.cwd(), JSON_OUT)}`);
  return failed.length;
}

main()
  .catch((e) => {
    console.error("judge test crashed:", e);
    rows.push({ id: "!", gate: "-", step: "runner crashed", status: "FAIL", ms: 0, detail: String(e) });
  })
  .finally(() => process.exit(table() ? 1 : 0));
