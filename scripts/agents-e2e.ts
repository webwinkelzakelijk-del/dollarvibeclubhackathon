/**
 * F-4 AGENTS E2E — live build log + agent tools + owner links & files, over MCP and the REST API.
 * Separate from judge-e2e (which must stay 23/23); run both.
 *
 *   npx tsx scripts/agents-e2e.ts --base http://localhost:3505
 *
 * Covers: MCP tools/list has the F-4 tools; MCP + REST writes land in the private live build log (owner 200,
 * anon 401, share-link holder 200, SSE delivers a step); links / hours / downloads go through a private draft
 * and admin approval; file allowlist (exe, scripted PDF, zip with a program, zip bomb, macro doc rejected);
 * downloads private before approval, public after (attachment + nosniff, counted), removable.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomBytes } from "node:crypto";
import { deflateRawSync } from "node:zlib";

const argv = process.argv.slice(2);
const arg = (n: string, d?: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const BASE = (arg("base") ?? process.env.AGENTS_BASE ?? "http://localhost:3505").replace(/\/+$/, "");
const ADMIN_USER = arg("user") ?? "judge1";
const ADMIN_PASS = arg("password") ?? "vibetribe-demo";
const RUN = randomBytes(3).toString("hex");

class Actor {
  cookies = new Map<string, string>();
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  store(h: Headers) {
    for (const c of h.getSetCookie?.() ?? []) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
}
type R = { status: number; headers: Headers; text: string; json: any; buf: Buffer };
async function http(a: Actor | null, method: string, url: string, o: { json?: unknown; form?: FormData; bearer?: string; headers?: Record<string, string> } = {}): Promise<R> {
  const headers: Record<string, string> = { ...o.headers };
  if (a?.cookies.size) headers.cookie = a.header();
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  let body: BodyInit | undefined;
  if (o.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.json);
  } else if (o.form) body = o.form;
  const r = await fetch(BASE + url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(60_000) });
  a?.store(r.headers);
  const buf = Buffer.from(await r.arrayBuffer());
  const text = buf.toString("utf8");
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, headers: r.headers, text, json, buf };
}
let rpc = 0;
async function mcp(token: string, method: string, params?: unknown) {
  const r = await http(null, "POST", "/api/mcp", { json: { jsonrpc: "2.0", id: ++rpc, method, params }, bearer: token, headers: { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" } });
  let body = r.json;
  if (!body)
    for (const l of r.text.split(/\r?\n/).reverse())
      if (l.startsWith("data:"))
        try {
          body = JSON.parse(l.slice(5));
          break;
        } catch {}
  return { r, body };
}
const callTool = async (token: string, name: string, args: unknown) => {
  const { body } = await mcp(token, "tools/call", { name, arguments: args });
  const text = (body?.result?.content ?? []).map((c: any) => c.text ?? "").join("\n");
  return { isError: !!body?.result?.isError, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};

const rows: { id: string; name: string; ok: boolean; detail: string }[] = [];
async function step(id: string, name: string, fn: () => Promise<string | void>) {
  try {
    const d = (await fn()) ?? "";
    rows.push({ id, name, ok: true, detail: d });
    console.log(`PASS ${id} ${name}${d ? ` — ${d}` : ""}`);
  } catch (e) {
    rows.push({ id, name, ok: false, detail: e instanceof Error ? e.message : String(e) });
    console.log(`FAIL ${id} ${name} — ${e instanceof Error ? e.message : e}`);
  }
}
function expect(c: unknown, why: string): asserts c {
  if (!c) throw new Error(why);
}

/* ------------------------------- tiny test files ------------------------------- */
const PDF_OK = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const PDF_JS = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF\n");
const EXE = Buffer.concat([Buffer.from("MZ"), randomBytes(200)]);

/** Minimal ZIP writer (stored or deflated) for test archives. */
function zip(entries: { name: string; data: Buffer; deflate?: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let off = 0;
  for (const e of entries) {
    const comp = e.deflate ? deflateRawSync(e.data) : e.data;
    const name = Buffer.from(e.name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(e.deflate ? 8 : 0, 8);
    lh.writeUInt32LE(0, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(e.deflate ? 8 : 0, 10);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(off, 42);
    centrals.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const ZIP_OK = zip([{ name: "press/logo.png", data: randomBytes(300) }, { name: "press/readme.txt", data: Buffer.from("Press kit") }]);
const ZIP_EXE = zip([{ name: "setup.exe", data: EXE }]);
const ZIP_BOMB = zip([{ name: "zeros.txt", data: Buffer.alloc(30 * 1024 * 1024), deflate: true }]);
const DOCM = zip([{ name: "[Content_Types].xml", data: Buffer.from("<Types/>") }, { name: "word/document.xml", data: Buffer.from("<w/>") }, { name: "word/vbaProject.bin", data: randomBytes(64) }]);

/* -------------------------------------- run -------------------------------------- */
async function main() {
  console.log(`\nF-4 agents e2e — ${BASE} (run ${RUN})\n`);
  const member = new Actor();
  const admin = new Actor();
  const S: { key?: string; draft?: string; fileId?: string; zipId?: string; profileDraft?: string; slug?: string; share?: string } = {};
  const username = `ag-${RUN}`;

  await step("1", "member signs up, pays, creates an API key", async () => {
    const r = await http(member, "POST", "/api/auth/signup", { json: { username, email: `${username}@example.com`, displayName: "Agent Owner", password: `pw-${RUN}-${RUN}x` } });
    expect(r.status < 300, `signup ${r.status} ${r.text.slice(0, 120)}`);
    expect((await http(member, "POST", "/api/auth/pay")).status === 200, "pay failed");
    const k = await http(member, "POST", "/api/keys", { json: { name: "agents-e2e" } });
    S.key = k.json?.key;
    expect(S.key?.startsWith("vt_live_"), `no key (${k.status})`);
    return username;
  });

  await step("2", "REST: kit draft via POST /api/v1/drafts (API gate keeps working)", async () => {
    const r = await http(null, "POST", "/api/v1/drafts", {
      bearer: S.key,
      json: { kit: "cafe", profile: { name: `Agent Cafe ${RUN}`, tagline: "Coffee, built by an agent.", ownerName: "Agent Owner", category: "Cafe", country: "Netherlands", story: "A test room built by the F-4 e2e.", cta: { label: "Visit", url: "https://example.com" }, brand: { primary: "#C8553D", accent: "#F2C06B" } } },
    });
    expect(r.status === 201 || r.status === 200, `drafts ${r.status} ${r.text.slice(0, 200)}`);
    S.draft = r.json?.versionId ?? r.json?.draft?.versionId;
    expect(S.draft, "no versionId");
    return S.draft;
  });

  await step("3", "MCP tools/list includes the F-4 tools (and the core gate tools)", async () => {
    const { body } = await mcp(S.key!, "tools/list", {});
    const names: string[] = (body?.result?.tools ?? []).map((t: any) => t.name);
    for (const n of ["create_room_draft", "submit_for_review", "add_link", "set_links", "set_opening_hours", "upload_file", "set_downloads", "save_profile_draft", "moderate_guestbook", "get_live_build_link", "schedule_launch", "post_update", "create_poll"])
      expect(names.includes(n), `missing ${n}`);
    return `${names.length} tools`;
  });

  await step("4", "MCP: add links (kind guessed), opening hours", async () => {
    const a = await callTool(S.key!, "add_link", { url: "https://www.instagram.com/agentcafe" });
    expect(!a.isError && a.json?.links?.[0]?.kind === "instagram", `add_link: ${a.text.slice(0, 200)}`);
    const b = await callTool(S.key!, "add_link", { url: "https://agentcafe.example", label: "Website", position: 0 });
    expect(!b.isError && b.json?.links?.[0]?.kind === "website", `add_link 2: ${b.text.slice(0, 200)}`);
    const bad = await callTool(S.key!, "add_link", { url: "javascript:alert(1)" });
    expect(bad.isError, "javascript: link was accepted");
    const h = await callTool(S.key!, "set_opening_hours", { timezone: "Europe/Amsterdam", days: { mon: [{ open: "08:00", close: "17:00" }], sat: [{ open: "09:00", close: "14:00" }] }, note: "Closed on public holidays" });
    expect(!h.isError && h.json?.hours?.days?.mon?.length === 1, `hours: ${h.text.slice(0, 200)}`);
    return `${b.json.links.length} links, hours set`;
  });

  await step("5", "MCP: upload_file accepts a PDF; rejects exe, scripted PDF, zip with a program, zip bomb, macro doc", async () => {
    const ok = await callTool(S.key!, "upload_file", { filename: "menu.pdf", contentBase64: PDF_OK.toString("base64"), title: "Winter menu" });
    expect(!ok.isError && ok.json?.file?.id, `pdf: ${ok.text.slice(0, 200)}`);
    S.fileId = ok.json.file.id;
    const cases: [string, Buffer][] = [["setup.pdf", EXE], ["evil.pdf", PDF_JS], ["kit.zip", ZIP_EXE], ["bomb.zip", ZIP_BOMB], ["offer.docx", DOCM]];
    const out: string[] = [];
    for (const [name, buf] of cases) {
      const r = await callTool(S.key!, "upload_file", { filename: name, contentBase64: buf.toString("base64") });
      expect(r.isError, `${name} was accepted`);
      out.push(name);
    }
    return `pdf ${S.fileId}; rejected ${out.join(", ")}`;
  });

  await step("6", "REST: tool catalog + POST /api/v1/tools/<name> + multipart POST /api/v1/files + PUT /api/v1/downloads", async () => {
    const cat = await http(null, "GET", "/api/v1/tools", { bearer: S.key });
    expect(cat.status === 200 && cat.json?.tools?.some((t: any) => t.name === "set_links" && t.inputSchema), `catalog ${cat.status}`);
    const t = await http(null, "POST", "/api/v1/tools/add_link", { bearer: S.key, json: { url: "https://github.com/agentcafe" } });
    expect(t.status === 200 && t.json?.result?.links?.some((l: any) => l.kind === "github"), `tools/add_link ${t.status} ${t.text.slice(0, 200)}`);
    const bad = await http(null, "POST", "/api/v1/tools/add_link", { bearer: S.key, json: { url: 42 } });
    expect(bad.status === 400, `invalid args should be 400, got ${bad.status}`);
    const fd = new FormData();
    fd.set("file", new Blob([new Uint8Array(ZIP_OK)], { type: "application/zip" }), "press-kit.zip");
    fd.set("title", "Press kit");
    const up = await http(null, "POST", "/api/v1/files", { bearer: S.key, form: fd });
    expect(up.status === 201 && up.json?.file?.kind === "zip", `files ${up.status} ${up.text.slice(0, 200)}`);
    S.zipId = up.json.file.id;
    const d = await http(null, "PUT", "/api/v1/downloads", { bearer: S.key, json: { downloads: [{ id: S.fileId, title: "Winter menu" }, { id: S.zipId, title: "Press kit" }] } });
    expect(d.status === 200 && d.json?.downloads?.length === 2, `downloads ${d.status} ${d.text.slice(0, 200)}`);
    const noAuth = await http(null, "POST", "/api/v1/tools/add_link", { json: { url: "https://x.com/a" } });
    expect(noAuth.status === 401, `no bearer should be 401, got ${noAuth.status}`);
    return `${cat.json.tools.length} REST tools; zip ${S.zipId}`;
  });

  await step("7", "Downloads are private before approval (anon 404, owner 200 attachment + nosniff)", async () => {
    const anon = await http(null, "GET", `/api/downloads/${S.fileId}`);
    expect(anon.status === 404, `anon got ${anon.status}`);
    const own = await http(member, "GET", `/api/downloads/${S.fileId}`);
    expect(own.status === 200, `owner got ${own.status}`);
    expect(/^attachment;/.test(own.headers.get("content-disposition") ?? ""), "no attachment disposition");
    expect(own.headers.get("x-content-type-options") === "nosniff", "no nosniff");
    expect(own.headers.get("content-type") === "application/pdf", `type ${own.headers.get("content-type")}`);
    return own.headers.get("content-disposition")!;
  });

  await step("8", "Live build log: owner sees MCP + API steps, anon 401, share link works, SSE streams a new step", async () => {
    const st = await http(member, "GET", "/api/agents/live");
    expect(st.status === 200, `live ${st.status}`);
    const steps: any[] = st.json?.steps ?? [];
    expect(steps.some((s) => s.source === "mcp" && s.tool === "add_link") && steps.some((s) => s.source === "api"), `steps: ${steps.map((s) => `${s.source}:${s.tool}`).join(",")}`);
    expect(st.json?.latest?.versionId, "no latest draft in the live state");
    const anon = await http(null, "GET", "/api/agents/live");
    expect(anon.status === 401, `anon live ${anon.status}`);
    const sh = await http(member, "POST", "/api/agents/live");
    expect(sh.status === 201 && sh.json?.url, `share ${sh.status}`);
    S.share = String(sh.json.url).split("/watch-build/")[1];
    const viaShare = await http(null, "GET", `/api/agents/live?token=${S.share}`);
    expect(viaShare.status === 200 && viaShare.json?.via === "share", `share view ${viaShare.status}`);
    const page = await http(null, "GET", `/watch-build/${S.share}`);
    expect(page.status === 200, `share page ${page.status}`);
    // SSE: open the stream, then make a call, expect the step within 8 s
    const ac = new AbortController();
    const res = await fetch(`${BASE}/api/agents/live/stream?token=${S.share}&since=${steps[steps.length - 1]?.id ?? 0}`, { signal: ac.signal });
    const reader = res.body!.getReader();
    const got = (async () => {
      let buf = "";
      const t0 = Date.now();
      while (Date.now() - t0 < 8000) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += Buffer.from(value).toString("utf8");
        if (/event: step[\s\S]*set_opening_hours/.test(buf)) return true;
      }
      return false;
    })();
    await new Promise((r) => setTimeout(r, 300));
    await callTool(S.key!, "set_opening_hours", { timezone: "Europe/Amsterdam", days: { mon: [{ open: "08:00", close: "18:00" }], sat: [{ open: "09:00", close: "14:00" }] } });
    const ok = await Promise.race([got, new Promise<boolean>((r) => setTimeout(() => r(false), 8500))]);
    ac.abort();
    expect(ok, "no step arrived on the SSE stream");
    const art = await http(null, "GET", `/api/agents/live/art?token=${S.share}&v=${st.json.latest.versionId}`);
    expect(art.status === 200, `share art ${art.status}`);
    const artAnon = await http(null, "GET", `/api/art/${st.json.latest.versionId}`);
    expect(artAnon.status === 404, `draft art must stay private, anon got ${artAnon.status}`);
    const stop = await http(member, "DELETE", "/api/agents/live");
    expect(stop.status === 200 && (await http(null, "GET", `/api/agents/live?token=${S.share}`)).status === 404, "revoked link still works");
    return `${steps.length} steps; share + SSE + revoke ok`;
  });

  await step("9", "save_profile_draft -> submit -> admin approves -> links/hours/downloads public", async () => {
    const s = await callTool(S.key!, "save_profile_draft", { submit: true });
    expect(!s.isError && s.json?.status === "submitted", `save: ${s.text.slice(0, 200)}`);
    S.profileDraft = s.json.versionId;
    const pub0 = await http(null, "GET", "/api/world");
    void pub0;
    const l = await http(admin, "POST", "/api/auth/login", { json: { username: ADMIN_USER, password: ADMIN_PASS } });
    expect(l.status === 200, `admin login ${l.status}`);
    const ap = await http(admin, "POST", `/api/admin/versions/${S.profileDraft}/approve`, { json: {} });
    expect(ap.status === 200, `approve ${ap.status} ${ap.text.slice(0, 200)}`);
    S.slug = ap.json?.room?.slug;
    const pub = await http(null, "GET", `/api/agents/public/${S.slug}`);
    expect(pub.status === 200, `public ${pub.status}`);
    expect(pub.json.links.length === 3 && pub.json.hours?.days?.mon?.[0]?.close === "18:00" && pub.json.downloads.length === 2, `public: ${pub.text.slice(0, 300)}`);
    const dl = await http(null, "GET", `/api/downloads/${S.fileId}`);
    expect(dl.status === 200 && dl.buf.subarray(0, 5).toString() === "%PDF-", `anon download ${dl.status}`);
    await http(null, "GET", `/api/downloads/${S.fileId}`); // same client within 10 min: counted once
    const files = await http(null, "GET", "/api/v1/files", { bearer: S.key });
    const f = files.json?.files?.find((x: any) => x.id === S.fileId);
    expect(f?.downloads === 1, `download count ${f?.downloads}`);
    return `${S.slug}: 3 links, hours, 2 downloads; count=1`;
  });

  await step("10", "Owner removes a file: gone immediately (404), guestbook moderation tool answers", async () => {
    const del = await http(null, "DELETE", `/api/v1/files/${S.zipId}`, { bearer: S.key });
    expect(del.status === 200, `delete ${del.status}`);
    expect((await http(null, "GET", `/api/downloads/${S.zipId}`)).status === 404, "removed file still served");
    const g = await callTool(S.key!, "moderate_guestbook", { action: "list" });
    expect(!g.isError && typeof g.json?.count === "number", `guestbook: ${g.text.slice(0, 200)}`);
    return "removed; guestbook list ok";
  });

  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n${rows.length - failed}/${rows.length} passed\n`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
