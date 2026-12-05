/**
 * Lane N — end-to-end test of the brand SPACE editor API (REST + MCP tools + media pipeline + review).
 *
 *   npx tsx scripts/space-fixtures.mts                     # once: writes scripts/fixtures/space/*
 *   npx tsx scripts/space-e2e.mts --base http://localhost:3115 [--user judge2] [--password vibetribe-demo] [--skip-model]
 *
 * Uses a seeded admin account (judge2 by default) as the brand: logs in, pays the simulated $10,
 * resets the plan to Starter, creates an API key, creates a room from a kit if needed, then edits the
 * space via MCP (Bearer key), checks the Starter limits, uploads media (REST + MCP), upgrades to Pro,
 * saves + submits a space draft, approves it as admin and checks the public world / space endpoints.
 * --skip-model skips the steps that run a valid .glb through the optimiser (glTF-Transform + sharp).
 * Prints PASS/FAIL/SKIP per step; exits 1 when any step fails or is skipped. Approves a room: run against a LOCAL server.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- free-form JSON from the API under test */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const arg = (name: string, def?: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const BASE = (arg("base") ?? process.env.SPACE_BASE ?? "http://localhost:3115").replace(/\/+$/, "");
const USER = arg("user") ?? "judge2";
const PASS = arg("password") ?? process.env.SEED_PASSWORD ?? "vibetribe-demo";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = path.join(ROOT, "scripts", "fixtures", "space");
const SKIP_MODEL = argv.includes("--skip-model");
const RUN = Math.random().toString(36).slice(2, 8);

/* ----------------------------------- http ----------------------------------- */

type Res = { status: number; headers: Headers; text: string; json: any; method: string; url: string; bytes: number };
let last: Res | null = null;
const cookies = new Map<string, string>();

async function http(method: string, url: string, o: { json?: unknown; form?: FormData; bearer?: string; cookie?: boolean; headers?: Record<string, string> } = {}): Promise<Res> {
  const full = url.startsWith("http") ? url : BASE + url;
  const headers: Record<string, string> = { "user-agent": "space-e2e/1.0", ...o.headers };
  if (o.cookie && cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.json);
  } else if (o.form) body = o.form;
  const r = await fetch(full, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(90_000) });
  if (o.cookie)
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const pair = c.split(";")[0];
      const i = pair.indexOf("=");
      const k = pair.slice(0, i).trim(), v = pair.slice(i + 1).trim();
      if (v) cookies.set(k, v);
      else cookies.delete(k);
    }
  const buf = Buffer.from(await r.arrayBuffer());
  const ct = r.headers.get("content-type") ?? "";
  const text = /^(image|model|application\/octet)/.test(ct) ? `<${buf.length} bytes ${ct}>` : buf.toString("utf8");
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  last = { status: r.status, headers: r.headers, text, json, method, url: full, bytes: buf.length };
  return last;
}

/* ---------------------------------- runner ---------------------------------- */

class Fail extends Error {}
class Skip extends Error {}
const skipModel = () => {
  if (SKIP_MODEL) throw new Skip("--skip-model");
};
const fail = (why: string): never => {
  throw new Fail(why);
};
function expect(cond: unknown, why: string): asserts cond {
  if (!cond) fail(why);
}
const snippet = (r: Res | null) => (r ? `${r.method} ${new URL(r.url).pathname} -> ${r.status} ${r.text.replace(/\s+/g, " ").slice(0, 500)}` : "");
let failed = 0, passed = 0, skipped = 0;

async function step(name: string, fn: () => Promise<string | void>) {
  last = null;
  const t0 = Date.now();
  try {
    const d = (await fn()) || "";
    passed++;
    console.log(`\x1b[32mPASS\x1b[0m ${name}${d ? ` — ${d}` : ""} \x1b[2m(${Date.now() - t0} ms)\x1b[0m`);
  } catch (e) {
    if (e instanceof Skip) {
      skipped++;
      console.log(`SKIP ${name} — ${e.message}`);
      return;
    }
    failed++;
    const msg = e instanceof Fail ? e.message : `threw: ${(e as Error)?.stack?.split("\n").slice(0, 3).join(" | ") ?? e}`;
    console.log(`\x1b[31mFAIL\x1b[0m ${name} — ${msg}`);
    if (last) console.log(`       ${snippet(last)}`);
  }
}

/* ----------------------------------- MCP ------------------------------------ */

let rpcId = 0;
function rpcBody(r: Res): any {
  if (r.json) return r.json;
  for (const line of r.text.split(/\r?\n/).reverse())
    if (line.startsWith("data:"))
      try {
        return JSON.parse(line.slice(5).trim());
      } catch {
        /* next */
      }
  return null;
}
async function rpc(method: string, params?: unknown) {
  const r = await http("POST", "/api/mcp", {
    bearer: S.key,
    json: { jsonrpc: "2.0", id: ++rpcId, method, params },
    headers: { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
  });
  expect(r.status === 200, `MCP ${method} returned HTTP ${r.status}`);
  const body = rpcBody(r);
  expect(body && !body.error, `MCP ${method} JSON-RPC error: ${JSON.stringify(body?.error ?? body)}`);
  return body.result;
}
/** tools/call -> { isError, text, data (parsed JSON text when possible) } */
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  const text = ((result?.content ?? []) as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text).join("\n");
  let data: any = result?.structuredContent ?? null;
  if (!data)
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  return { isError: !!result?.isError, text, data };
}
async function ok(name: string, args: Record<string, unknown> = {}) {
  const r = await call(name, args);
  expect(!r.isError, `${name} returned an error: ${r.text.slice(0, 300)}`);
  return r.data ?? {};
}

/* ---------------------------------- state ----------------------------------- */

const S: {
  key?: string;
  slug?: string;
  space?: any;
  limits?: any;
  neonId?: string;
  screenId?: string;
  logoId?: string;
  modelId?: string;
  versionId?: string;
} = {};
const fixture = (name: string) => {
  const p = path.join(FIX, name);
  if (!existsSync(p)) fail(`fixture ${name} missing — run npx tsx scripts/space-fixtures.mts first`);
  return readFileSync(p);
};
const upload = (name: string, bearer = S.key) => {
  const fd = new FormData();
  fd.append("file", new Blob([new Uint8Array(fixture(name))]), name);
  return http("POST", "/api/space/media", { form: fd, bearer });
};
const getSpace = async () => {
  const d = await ok("get_space");
  S.space = d.space;
  S.limits = d.limits;
  return d;
};

const PROFILE = {
  name: `Space E2E ${RUN}`,
  tagline: "An automated test brand for the space editor.",
  ownerName: "Space Bot",
  category: "Coffee",
  country: "Belgium",
  region: "Ghent",
  story: "Created by scripts/space-e2e.mts to check the space editor end to end.",
  cta: { label: "Visit", url: "https://example.com" },
  brand: { primary: "#C0367A", accent: "#F2C06B" },
};

/* ----------------------------------- steps ---------------------------------- */

async function main() {
  console.log(`\nSpace editor e2e — ${BASE} as ${USER} (run ${RUN})\n`);

  await step("Health check", async () => {
    const r = await http("GET", "/api/health");
    expect(r.status === 200, `GET /api/health returned ${r.status}`);
  });

  await step("Unauthenticated GET /api/space -> 401", async () => {
    const r = await http("GET", "/api/space");
    expect(r.status === 401, `expected 401, got ${r.status}`);
    const m = await http("POST", "/api/space/media", { json: { base64: "AAAAAAAAAAAAAAAAAAAA" } });
    expect(m.status === 401, `unauthenticated POST /api/space/media returned ${m.status}`);
    return "GET /api/space 401, POST /api/space/media 401";
  });

  await step(`Login ${USER} (cookie session)`, async () => {
    const r = await http("POST", "/api/auth/login", { cookie: true, json: { username: USER, password: PASS } });
    expect(r.status === 200, `login returned ${r.status}`);
    expect(cookies.size > 0, "no session cookie");
    expect(r.json?.user?.role === "admin", `${USER} is not an admin (role ${r.json?.user?.role})`);
    return `@${r.json.user.username} role=${r.json.user.role}`;
  });

  await step("Simulated $10 payment + plan reset to Starter", async () => {
    const r = await http("POST", "/api/auth/pay", { cookie: true });
    expect(r.status === 200, `POST /api/auth/pay returned ${r.status}`);
    const p = await http("POST", "/api/business/plan", { cookie: true, json: { plan: "starter" } });
    expect(p.status === 200, `POST /api/business/plan {starter} returned ${p.status}`);
    expect(p.json?.plan === "starter", `plan is ${p.json?.plan}`);
    return `paid; plan=${p.json.plan}`;
  });

  await step("Create API key (POST /api/keys)", async () => {
    const r = await http("POST", "/api/keys", { cookie: true, json: { name: `space-e2e ${RUN}` } });
    expect(r.status === 200 || r.status === 201, `POST /api/keys returned ${r.status}`);
    expect(typeof r.json?.key === "string" && r.json.key.startsWith("vt_live_"), "no vt_live_ key in response");
    S.key = r.json.key;
    return `${S.key!.slice(0, 12)}…`;
  });

  await step("GET /api/v1/me with the key (connects the agent)", async () => {
    expect(S.key, "no API key");
    const r = await http("GET", "/api/v1/me", { bearer: S.key });
    expect(r.status === 200, `GET /api/v1/me returned ${r.status}`);
    expect(r.json?.membershipPaid === true, "membershipPaid is not true");
    expect(r.json?.agentConnected === true, "agentConnected is not true");
    S.slug = r.json?.room?.slug;
    return `canBuild=${r.json.canBuild}, room=${S.slug ?? "none"}`;
  });

  await step("Room exists (create one from a kit if needed)", async () => {
    expect(S.key, "no API key");
    if (S.slug) return `already has room ${S.slug}`;
    const r = await http("POST", "/api/v1/drafts", { bearer: S.key, json: { kit: "auto", profile: PROFILE } });
    expect(r.status === 201, `POST /api/v1/drafts {kit} returned ${r.status}`);
    S.slug = r.json?.room?.slug;
    expect(S.slug, "no room slug in response");
    return `created ${S.slug} from kit ${r.json.kit} (${r.json.draft?.versionId})`;
  });

  await step("Reset working copy (PUT /api/space with Bearer)", async () => {
    const r = await http("PUT", "/api/space", { bearer: S.key, json: { space: { placements: [], screens: [], hotspots: [], ambient: { effect: "none" } } } });
    expect(r.status === 200, `PUT /api/space returned ${r.status}`);
    const g = await http("GET", "/api/space", { bearer: S.key });
    expect(g.status === 200, `GET /api/space returned ${g.status}`);
    return `limits plan=${g.json?.limits?.plan ?? "?"}`;
  });

  await step("MCP initialize + tools/list has all 11 space tools", async () => {
    expect(S.key, "no API key");
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "space-e2e", version: "1" } });
    expect(init?.serverInfo, "no serverInfo");
    const list = await rpc("tools/list", {});
    const names: string[] = (list?.tools ?? []).map((t: { name: string }) => t.name);
    const need = ["get_space", "list_assets", "place_object", "update_object", "remove_object", "set_screen", "upload_space_media", "add_hotspot", "set_ambient", "apply_space_preset", "save_space_draft"];
    const lacking = need.filter((n) => !names.includes(n));
    expect(!lacking.length, `missing: ${lacking.join(", ")}`);
    return `${names.length} tools total, all ${need.length} space tools present`;
  });

  await step("list_assets includes sign.neon", async () => {
    const d = await ok("list_assets", { category: "Signage" });
    expect(d.assets?.some((a: any) => a.id === "sign.neon"), "sign.neon not in Signage");
    return `${d.count} signage assets`;
  });

  await step("apply_space_preset {preset: launch} + get_space", async () => {
    const r = await ok("apply_space_preset", { preset: "launch" });
    const d = await getSpace();
    expect(d.limits?.plan === "starter", `plan is ${d.limits?.plan}`);
    expect(S.space.placements.length > 0 && S.space.placements.length <= 12, `placements ${S.space.placements.length}`);
    expect(S.space.screens.length <= 1, `Starter has ${S.space.screens.length} screens`);
    return `${r.preset}: ${JSON.stringify(d.counts)}, status latest v${d.status?.latest?.version} ${d.status?.latest?.status}`;
  });

  await step("place_object {asset: sign.neon, label: HELLO}", async () => {
    if (S.space.placements.length >= 12) {
      // make room for it (and exercise remove_object)
      await ok("remove_object", { id: S.space.placements[S.space.placements.length - 1].id });
    }
    const d = await ok("place_object", { asset: "sign.neon", label: "HELLO" });
    S.neonId = d.id;
    await getSpace();
    const p = S.space.placements.find((x: any) => x.id === S.neonId);
    expect(p?.label === "HELLO" && p.asset === "sign.neon", `placed object not found / wrong: ${JSON.stringify(p)}`);
    return `${d.id} at ${p.anchor} (${p.x}, ${p.y}, ${p.z})`;
  });

  await step("update_object (move, rotate, tint, relabel)", async () => {
    const d = await ok("update_object", { id: S.neonId, x: 0.3, rotY: 15, tint: "#FF66CC", label: "HELLO WORLD" });
    expect(d.object?.x === 0.3 && d.object?.tint === "#FF66CC" && d.object?.label === "HELLO WORLD", `unexpected: ${JSON.stringify(d.object)}`);
    const bad = await call("update_object", { id: "nope", x: 0.5 });
    expect(bad.isError, "update_object on an unknown id did not error");
    return `x=${d.object.x} rotY=${d.object.rotY} tint=${d.object.tint}; unknown id -> error`;
  });

  await step("place + remove_object round trip", async () => {
    const before = S.space.placements.length;
    if (before >= 12) return "skipped: at the Starter limit";
    const d = await ok("place_object", { asset: "sign.neon", label: "TEMP" });
    const r = await ok("remove_object", { id: d.id });
    expect(r.counts?.placements === before, `placements ${r.counts?.placements} after remove, expected ${before}`);
    return `placed ${d.id} then removed -> ${r.counts.placements}`;
  });

  await step("set_screen text (replaces the single Starter screen)", async () => {
    await getSpace();
    const id = S.space.screens[0]?.id;
    const d = await ok("set_screen", { ...(id ? { id } : {}), slot: "facade-led", kind: "text", title: "Grand opening", body: "Come say hi — free coffee all week" });
    S.screenId = d.screen?.id;
    expect(d.screen?.kind === "text" && d.counts?.screens === 1, `unexpected: ${JSON.stringify(d)}`);
    return `${S.screenId}${id ? " (replaced)" : " (new)"}`;
  });

  await step("Second screen on Starter -> limit error mentioning the plan", async () => {
    const r = await call("set_screen", { slot: "lobby", kind: "text", title: "Second" });
    expect(r.isError, "a 2nd screen was accepted on Starter");
    expect(/Starter/.test(r.text) && /plan/i.test(r.text), `message does not mention the plan: ${r.text.slice(0, 200)}`);
    return r.text.split("\n")[0].slice(0, 120);
  });

  await step("add_hotspot product", async () => {
    await getSpace();
    const full = S.space.hotspots.length >= S.limits.hotspots;
    const d = await ok("add_hotspot", {
      ...(full ? { id: S.space.hotspots[0].id } : {}),
      kind: "product",
      x: 256,
      y: 300,
      label: "House blend",
      price: "€12",
      body: "Single origin, roasted in Ghent.",
      url: "https://example.com/shop",
    });
    expect(d.hotspot?.kind === "product" && d.hotspot?.price === "€12", `unexpected: ${JSON.stringify(d.hotspot)}`);
    return `${d.hotspot.id}${full ? " (updated, Starter hotspot limit reached)" : ""}; hotspots=${d.counts?.hotspots}`;
  });

  await step("set_ambient (light + effect)", async () => {
    const d = await ok("set_ambient", { light: "#FF66CC", effect: "sparkles" });
    expect(d.ambient?.light === "#FF66CC" && d.ambient?.effect === "sparkles", `unexpected: ${JSON.stringify(d.ambient)}`);
    return JSON.stringify(d.ambient);
  });

  await step("13th placement on Starter -> limit error mentioning the plan", async () => {
    await getSpace();
    let n = S.space.placements.length;
    while (n < 12) {
      const d = await ok("place_object", { asset: "sign.neon", label: `FILL ${n}` });
      n = d.counts.placements;
    }
    const r = await call("place_object", { asset: "sign.neon", label: "THIRTEEN" });
    expect(r.isError, "13th placement was accepted on Starter");
    expect(/Starter/.test(r.text) && /plan/i.test(r.text) && /12/.test(r.text), `message does not mention the plan/limit: ${r.text.slice(0, 200)}`);
    return r.text.split("\n")[0].slice(0, 140);
  });

  await step("upload_space_media logo.png (image) via MCP", async () => {
    const d = await ok("upload_space_media", { base64: fixture("logo.png").toString("base64"), kind: "image" });
    expect(/^sm_[a-z0-9]{16}$/.test(d.id) && d.kind === "image", `unexpected: ${JSON.stringify(d)}`);
    S.logoId = d.id;
    return `${d.id} ${d.meta?.w}x${d.meta?.h} from ${d.meta?.from}`;
  });

  await step("set_screen image with the uploaded logo (replace the Starter screen)", async () => {
    const d = await ok("set_screen", { id: S.screenId, slot: "rooftop-billboard", kind: "image", src: S.logoId });
    expect(d.screen?.kind === "image" && d.screen?.src === S.logoId && d.counts?.screens === 1, `unexpected: ${JSON.stringify(d)}`);
    const bad = await call("set_screen", { id: S.screenId, slot: "rooftop-billboard", kind: "image", src: "sm_0000000000000000" });
    expect(bad.isError, "image screen with a foreign/unknown media id was accepted");
    return `${S.screenId} -> image ${S.logoId}; unknown media id rejected`;
  });

  await step("good.glb on Starter -> refused (REST 402 + MCP limit error)", async () => {
    const r = await upload("good.glb");
    expect(r.status === 402, `REST upload on Starter returned ${r.status}, expected 402`);
    expect(r.json?.limit === "customModel", `limit=${r.json?.limit}`);
    const m = await call("upload_space_media", { base64: fixture("good.glb").toString("base64"), kind: "model" });
    expect(m.isError && /Pro/.test(m.text), `MCP upload on Starter: ${m.isError ? m.text.slice(0, 160) : "accepted"}`);
    return `REST 402 "${r.json?.error}"; MCP: ${m.text.split("\n")[0].slice(0, 80)}`;
  });

  await step("Switch plan to Pro (simulated)", async () => {
    const r = await http("POST", "/api/business/plan", { cookie: true, json: { plan: "pro" } });
    expect(r.status === 200 && r.json?.plan === "pro", `POST /api/business/plan {pro} -> ${r.status} plan=${r.json?.plan}`);
    const d = await getSpace();
    expect(d.limits?.plan === "pro", `get_space limits.plan is ${d.limits?.plan}`);
    return `plan=pro, placements limit ${d.limits.placements}`;
  });

  await step("REST multipart upload good.glb -> 201 with meta.tris", async () => {
    skipModel();
    const r = await upload("good.glb");
    expect(r.status === 201, `expected 201, got ${r.status}`);
    expect(r.json?.kind === "model" && typeof r.json?.meta?.tris === "number" && r.json.meta.tris > 0, `meta: ${JSON.stringify(r.json?.meta)}`);
    S.modelId = r.json.id;
    return `${r.json.id} tris=${r.json.meta.tris} size=${JSON.stringify(r.json.meta.size)} ${r.json.meta.originalBytes} -> ${r.json.size} bytes`;
  });

  await step("external-uri.glb -> 400", async () => {
    const r = await upload("external-uri.glb");
    expect(r.status === 400, `expected 400, got ${r.status}`);
    return r.json?.error;
  });

  await step("too-many-tris.glb -> 400", async () => {
    const r = await upload("too-many-tris.glb");
    expect(r.status === 400, `expected 400, got ${r.status}`);
    expect(/triangles/i.test(r.json?.error ?? ""), `error does not mention triangles: ${r.json?.error}`);
    return r.json?.error;
  });

  await step("fake.png -> 415", async () => {
    const r = await upload("fake.png");
    expect(r.status === 415, `expected 415, got ${r.status}`);
    return r.json?.error;
  });

  await step("GET /api/space/media/<id> -> 200 immutable image/webp (+ model/gltf-binary)", async () => {
    const r = await http("GET", `/api/space/media/${S.logoId}`);
    expect(r.status === 200, `GET image returned ${r.status}`);
    expect(r.headers.get("content-type") === "image/webp", `content-type ${r.headers.get("content-type")}`);
    expect(/immutable/.test(r.headers.get("cache-control") ?? ""), `cache-control ${r.headers.get("cache-control")}`);
    const etag = r.headers.get("etag");
    const c = await http("GET", `/api/space/media/${S.logoId}`, { headers: { "if-none-match": etag ?? "" } });
    expect(c.status === 304, `conditional GET returned ${c.status}`);
    if (!S.modelId) return `image ${r.bytes} B webp, ${r.headers.get("cache-control")}; 304 on ETag (no model uploaded)`;
    const m = await http("GET", `/api/space/media/${S.modelId}`);
    expect(m.status === 200 && m.headers.get("content-type") === "model/gltf-binary", `model GET ${m.status} ${m.headers.get("content-type")}`);
    const nf = await http("GET", "/api/space/media/sm_zzzzzzzzzzzzzzzz");
    expect(nf.status === 404, `unknown id returned ${nf.status}`);
    return `image ${r.bytes} B webp, ${r.headers.get("cache-control")}; 304 on ETag; model ${m.bytes} B; unknown 404`;
  });

  await step("MCP upload_space_media model on Pro + place_object asset custom", async () => {
    skipModel();
    const d = await ok("upload_space_media", { base64: fixture("good.glb").toString("base64"), kind: "model" });
    expect(d.kind === "model", `kind ${d.kind}`);
    const p = await ok("place_object", { asset: "custom", anchor: "plot", x: 0.95, z: 0.5, scale: 0.8 });
    const g = await getSpace();
    expect(g.space.customModel?.id === d.id, `customModel ${JSON.stringify(g.space.customModel)}`);
    return `${d.id} (tris ${d.meta?.tris}) placed as ${p.id}; placements=${g.counts.placements}/${g.limits.placements}`;
  });

  await step("save_space_draft {submit: true}", async () => {
    const d = await ok("save_space_draft", { submit: true });
    expect(d.draft?.status === "submitted", `status ${d.draft?.status}`);
    S.versionId = d.draft.versionId;
    return `${S.versionId} v${d.draft.version} ${d.draft.status} ${JSON.stringify(d.draft.counts)}`;
  });

  await step("Admin approves the space version (POST /api/admin/versions/:id/approve)", async () => {
    expect(S.versionId, "no submitted version");
    const q = await http("GET", "/api/admin/queue", { cookie: true });
    expect(q.status === 200, `GET /api/admin/queue returned ${q.status}`);
    expect(q.text.includes(S.versionId!), "version not in the admin queue");
    const r = await http("POST", `/api/admin/versions/${S.versionId}/approve`, { cookie: true, json: {} });
    expect(r.status === 200, `approve returned ${r.status}`);
    S.slug = r.json?.room?.slug ?? S.slug;
    return `approved; room ${S.slug}`;
  });

  await step("GET /api/world includes the room with profile.space.placements", async () => {
    const r = await http("GET", "/api/world");
    expect(r.status === 200, `GET /api/world returned ${r.status}`);
    const rooms: any[] = r.json?.rooms ?? [];
    const room = rooms.find((x) => x.slug === S.slug);
    expect(room, `room ${S.slug} not in /api/world (${rooms.length} rooms)`);
    const space = room.profile?.space;
    expect(space?.placements?.length > 0, `profile.space.placements is ${JSON.stringify(space?.placements)?.slice(0, 80)}`);
    expect(space.screens?.[0]?.src === S.logoId, `screen src ${space.screens?.[0]?.src}`);
    return `${S.slug}: ${space.placements.length} placements, ${space.screens.length} screens, ${space.hotspots.length} hotspots, customModel=${space.customModel?.id ?? "none"}`;
  });

  await step("GET /api/space/public/<slug> returns the approved space", async () => {
    const r = await http("GET", `/api/space/public/${S.slug}`);
    expect(r.status === 200, `returned ${r.status}`);
    expect(r.json?.space?.placements?.length > 0, `space: ${JSON.stringify(r.json).slice(0, 120)}`);
    expect(r.json.space.placements.some((p: any) => p.id === S.neonId && p.label === "HELLO WORLD"), "the HELLO WORLD neon sign is not in the public space");
    return `${r.json.space.placements.length} placements, ambient ${JSON.stringify(r.json.space.ambient)}`;
  });

  console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);
  process.exit(failed || skipped ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
