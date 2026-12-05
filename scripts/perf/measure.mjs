// T-8 perf harness: Playwright + CDP against a running PRODUCTION server (next build && next start -p 3145).
//
//   node scripts/perf/measure.mjs [--base http://localhost:3145] [--out docs/perf/run.json] [--label before]
//        [--only desktop-high,phone-low-4x] [--shots dir] [--view inside|outside]
//
// Scenarios: 1440x900 + 390x844 (DPR 2, touch) x quality high/low, each also with 4x CPU throttle.
// Per scenario (cold cache, fresh context):
//   fcp        first-contentful-paint (ms)
//   first3d    first 3D frame (massing city) (ms since navigation start)
//   detail     detailed mall mounted (ms)
//   fps        frames/s with the loop forced on for 3 s (p95 frame interval too) after the city settled
//   cpuFrame   avg CPU ms inside render() per frame
//   idleFps    frames/s with nothing animating (render-on-demand check: should be ~0)
//   calls/tris draw calls + triangles of one frame of the default view
//   jsGz       JS bytes over the wire (encoded) until detail+settle, split initial (<= load event) / lazy
//   gpuMB      estimate: geometry buffers + textures (incl. mips, compressed sizes) + render targets
// --world holo  measures the HOLO world (/?world=holo&quality=<q>, returning visitor so the boot is short and the
//               how-to is skipped; waits for the entry tile reveal). first3d = first holo map frame. Gate (holo):
//               calls < 80 high / < 50 low, fps >= 55 at desktop-low-4x. --slug <s> measures the /p/<slug> deep link.
// Uses the locally installed Chrome (hardware GPU via ANGLE/D3D11) like the e2e scripts.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(path.join(root, "e2e/package.json"));
const { chromium } = require("@playwright/test");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"]);
    return acc;
  }, []),
);
const BASE = args.base ?? "http://localhost:3145";
const VIEW = args.view ?? "inside";
const HOLO = args.world === "holo";
const pageUrl = (q) =>
  HOLO ? `${BASE}${args.slug ? `/p/${args.slug}` : "/"}?world=holo&boot=0&quality=${q}` : `${BASE}/?engine=3d${VIEW === "outside" ? "&arrival=1" : ""}`;
const SCENARIOS = [
  { name: "desktop-high", vw: 1440, vh: 900, dpr: 1, touch: false, q: "high", cpu: 1 },
  { name: "desktop-low", vw: 1440, vh: 900, dpr: 1, touch: false, q: "low", cpu: 1 },
  { name: "desktop-low-4x", vw: 1440, vh: 900, dpr: 1, touch: false, q: "low", cpu: 4 },
  { name: "desktop-high-4x", vw: 1440, vh: 900, dpr: 1, touch: false, q: "high", cpu: 4 },
  { name: "phone-high", vw: 390, vh: 844, dpr: 2, touch: true, q: "high", cpu: 1 },
  { name: "phone-low", vw: 390, vh: 844, dpr: 2, touch: true, q: "low", cpu: 1 },
  { name: "phone-low-4x", vw: 390, vh: 844, dpr: 2, touch: true, q: "low", cpu: 4 },
].filter((s) => !args.only || args.only.split(",").includes(s.name));

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: !args.headed,
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-gpu-vsync=false"],
});

async function run(s) {
  const context = await browser.newContext({ viewport: { width: s.vw, height: s.vh }, deviceScaleFactor: s.dpr, hasTouch: s.touch, isMobile: s.touch });
  await context.addInitScript(
    ({ q, view, holo }) => {
      try {
        if (holo) {
          localStorage.setItem("vt_holo_seen", "1");
          document.cookie = "vt_world=holo; path=/";
        }
        localStorage.setItem("vt_engine", "3d");
        localStorage.setItem("vt_quality", q);
        if (view === "inside") localStorage.setItem("vt_arrived", "1");
        localStorage.setItem("vt_hint_seen", "1");
        document.cookie = "vt_engine=3d; path=/";
      } catch {}
      // JS heap / long tasks
      window.__perfLong = 0;
      try {
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) window.__perfLong += Math.max(0, e.duration - 50);
        }).observe({ type: "longtask", buffered: true });
      } catch {}
    },
    { q: s.q, view: VIEW, holo: HOLO },
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (s.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: s.cpu });
  const reqs = new Map();
  const bytes = { js: 0, jsLazy: 0, json: 0, tex: 0, glb: 0, other: 0, total: 0 };
  const files = [];
  let loaded = false;
  cdp.on("Network.responseReceived", (e) => reqs.set(e.requestId, { url: e.response.url, type: e.type, mime: e.response.mimeType, enc: e.response.headers["content-encoding"] || e.response.headers["Content-Encoding"] || "" }));
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (!r) return;
    const n = e.encodedDataLength;
    bytes.total += n;
    const u = r.url;
    if (r.type === "Script" || /\.m?js(\?|$)/.test(u)) {
      if (loaded) bytes.jsLazy += n;
      else bytes.js += n;
    } else if (/\.(ktx2|webp|png|jpg|avif)(\?|$)/.test(u)) bytes.tex += n;
    else if (/\.glb(\?|$)/.test(u)) bytes.glb += n;
    else if (/\.json(\?|$)/.test(u) || r.mime?.includes("json")) bytes.json += n;
    else bytes.other += n;
    files.push({ u: u.replace(BASE, ""), n, enc: r.enc, lazy: loaded });
  });

  const t0 = Date.now();
  await page.goto(pageUrl(s.q), { waitUntil: "load", timeout: 120000 });
  loaded = true;
  await page.waitForFunction(() => window.__vt3d?.stats?.detailAt > 0, null, { timeout: 180000, polling: 250 });
  // holo: wait for the short boot + entry tile reveal to finish (performance mark set by the map engine)
  if (HOLO) await page.waitForFunction(() => performance.getEntriesByName("holo:revealed").length > 0, null, { timeout: 60000, polling: 250 }).catch(() => {});
  // settle: textures, lighting rig, post; then let any arrival / intro motion finish
  await page.waitForTimeout(s.cpu > 1 ? 6000 : 3500);

  const m = await page.evaluate(async () => {
    const v = window.__vt3d;
    const ctx = v.ctx;
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const mark = (n) => performance.getEntriesByName(n)[0]?.startTime ?? null;
    const first3d = Math.min(...[mark("vt3d:early-frame"), mark("holo:first-frame"), v.stats.firstFrameAt || null].filter((x) => x != null));
    const raf = () => new Promise((r) => requestAnimationFrame(r));
    // one forced frame of the default view for calls / tris
    ctx.requestRender();
    await raf();
    await raf();
    const calls = v.stats.drawCalls;
    const tris = v.stats.triangles;
    // idle (render on demand): frames produced in 2 s without anyone animating
    const f0 = v.stats.frames;
    await new Promise((r) => setTimeout(r, 2000));
    const idleFps = (v.stats.frames - f0) / 2;
    // forced loop: fps + frame interval distribution + CPU ms in render() (ambient cap off: measure capacity)
    const cap = v.stats.ambientFps;
    v.stats.ambientFps = 0;
    ctx.setAnimating(true);
    await new Promise((r) => setTimeout(r, 400));
    const ints = [];
    let last = performance.now();
    const fa = v.stats.frames;
    const ta = v.stats.totalMs;
    const tStart = performance.now();
    while (performance.now() - tStart < 3000) {
      await raf();
      const n = performance.now();
      ints.push(n - last);
      last = n;
    }
    const frames = v.stats.frames - fa;
    const cpuFrame = frames ? (v.stats.totalMs - ta) / frames : 0;
    const fps = (frames * 1000) / (performance.now() - tStart);
    ctx.setAnimating(false);
    v.stats.ambientFps = cap;
    ints.sort((a, b) => a - b);
    const p95 = ints[Math.floor(ints.length * 0.95)] ?? 0;
    // GPU memory estimate
    const THREE = ctx.THREE;
    const seenG = new Set();
    const seenT = new Set();
    let geo = 0;
    let tex = 0;
    let meshes = 0;
    let visibleMeshes = 0;
    const texBytes = (t) => {
      if (!t || seenT.has(t)) return;
      seenT.add(t);
      if (t.isCompressedTexture && t.mipmaps?.length) {
        for (const mm of t.mipmaps) tex += mm.data?.byteLength ?? 0;
        return;
      }
      const img = t.image;
      const w = img?.width ?? img?.videoWidth ?? 0;
      const h = img?.height ?? img?.videoHeight ?? 0;
      const bpp = t.type === THREE.FloatType ? 16 : t.type === THREE.HalfFloatType ? 8 : 4;
      tex += w * h * bpp * (t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter ? 4 / 3 : 1);
    };
    const byGroup = {};
    ctx.scene.traverse((o) => {
      if (o.geometry && !seenG.has(o.geometry)) {
        seenG.add(o.geometry);
        for (const a of Object.values(o.geometry.attributes)) geo += a.array?.byteLength ?? 0;
        if (o.geometry.index) geo += o.geometry.index.array.byteLength;
        if (o.isInstancedMesh) geo += o.instanceMatrix.array.byteLength;
      }
      if (o.isMesh || o.isLine || o.isPoints || o.isSprite) {
        meshes++;
        let vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
        if (vis && o.material?.visible !== false) {
          visibleMeshes++;
          let top = o;
          while (top.parent && top.parent.parent && top.parent.parent !== ctx.scene) top = top.parent;
          const k = (top.parent?.name || "") + "/" + (top.name || top.type);
          const nmat = Array.isArray(o.material) ? Math.max(1, o.geometry?.groups?.length ?? 1) : 1;
          byGroup[k] = (byGroup[k] ?? 0) + nmat;
        }
      }
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const mt of mats) for (const val of Object.values(mt)) if (val && val.isTexture) texBytes(val);
      if (mats.length) for (const mt of mats) if (mt.uniforms) for (const u of Object.values(mt.uniforms)) if (u?.value?.isTexture) texBytes(u.value);
    });
    if (ctx.scene.environment) texBytes(ctx.scene.environment);
    const top = Object.entries(byGroup)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25);
    const info = ctx.renderer.info;
    const dpr = ctx.renderer.getPixelRatio();
    const size = ctx.renderer.getSize(new THREE.Vector2());
    const fb = size.x * size.y * dpr * dpr * 8; // colour + depth of the default framebuffer
    const shadow = ctx.renderer.shadowMap.enabled ? 2048 * 2048 * 4 : 0;
    return {
      fcp: fcp && Math.round(fcp),
      first3d: Math.round(first3d),
      detail: Math.round(v.stats.detailAt),
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd),
      calls,
      tris,
      fps: Math.round(fps * 10) / 10,
      p95: Math.round(p95 * 10) / 10,
      cpuFrame: Math.round(cpuFrame * 100) / 100,
      idleFps,
      longTaskMs: Math.round(window.__perfLong),
      gpuMB: Math.round(((geo + tex + fb + shadow) / 1048576) * 10) / 10,
      geoMB: Math.round((geo / 1048576) * 10) / 10,
      texMB: Math.round((tex / 1048576) * 10) / 10,
      textures: info.memory.textures,
      geometries: info.memory.geometries,
      programs: info.programs?.length ?? null,
      meshes,
      visibleMeshes,
      batches: (() => {
        let n = 0;
        ctx.scene.traverse((o) => o.name === "static-batches" && (n += o.children.length));
        return n;
      })(),
      dpr,
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
      topGroups: top,
    };
  });
  if (args.shots) {
    fs.mkdirSync(args.shots, { recursive: true });
    await page.screenshot({ path: path.join(args.shots, `${s.name}.png`) });
  }
  const r = {
    scenario: s.name,
    ...m,
    jsInitialKB: Math.round(bytes.js / 1024),
    jsLazyKB: Math.round(bytes.jsLazy / 1024),
    jsTotalKB: Math.round((bytes.js + bytes.jsLazy) / 1024),
    texKB: Math.round(bytes.tex / 1024),
    glbKB: Math.round(bytes.glb / 1024),
    jsonKB: Math.round(bytes.json / 1024),
    wireKB: Math.round(bytes.total / 1024),
    wallS: Math.round((Date.now() - t0) / 100) / 10,
    errors,
    files: args.files ? files.sort((a, b) => b.n - a.n).slice(0, 40) : undefined,
  };
  await context.close();
  return r;
}

// warm-up: the first request after `next start` pays for server cold start (DB, route compile caches)
if (!args["no-warmup"]) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const p = await ctx.newPage();
  await p.goto(pageUrl("high"), { waitUntil: "load", timeout: 120000 }).catch(() => {});
  await p.waitForFunction(() => window.__vt3d?.stats?.detailAt > 0, null, { timeout: 120000 }).catch(() => {});
  await ctx.close();
}

const results = [];
for (const s of SCENARIOS) {
  try {
    const r = await run(s);
    results.push(r);
    const { topGroups, files, ...short } = r;
    console.log(JSON.stringify(short));
    if (args.verbose) console.log(topGroups.map(([k, n]) => `   ${n}\t${k}`).join("\n"));
    if (files) console.log(files.map((f) => `   ${(f.n / 1024).toFixed(1)}KB ${f.enc} ${f.lazy ? "lazy" : "init"} ${f.u}`).join("\n"));
  } catch (e) {
    console.log(JSON.stringify({ scenario: s.name, error: String(e).slice(0, 300) }));
    results.push({ scenario: s.name, error: String(e) });
  }
}
await browser.close();

if (args.out) {
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify({ label: args.label ?? "", base: BASE, view: VIEW, at: new Date().toISOString(), results }, null, 2));
}
// table
const cols = ["scenario", "fcp", "first3d", "detail", "fps", "p95", "cpuFrame", "idleFps", "calls", "tris", "jsInitialKB", "jsTotalKB", "texKB", "glbKB", "gpuMB", "longTaskMs"];
console.log("\n" + cols.join("\t"));
for (const r of results) console.log(cols.map((c) => r[c] ?? "-").join("\t"));
if (HOLO) {
  // holo perf gate: < 80 draw calls high, < 50 low, 60 fps at low with 4x CPU (55 passes, frame jitter)
  const fails = [];
  for (const r of results) {
    if (r.error) fails.push(`${r.scenario}: ${String(r.error).slice(0, 80)}`);
    else {
      const max = /-low/.test(r.scenario) ? 50 : 80;
      if (r.calls >= max) fails.push(`${r.scenario}: ${r.calls} draw calls (budget < ${max})`);
      if (r.scenario === "desktop-low-4x" && r.fps < 55) fails.push(`${r.scenario}: ${r.fps} fps (budget 60)`);
      if (r.errors?.length) fails.push(`${r.scenario}: page errors ${r.errors.join(" | ").slice(0, 120)}`);
    }
  }
  console.log(fails.length ? `\nHOLO GATE: FAIL\n  ${fails.join("\n  ")}` : "\nHOLO GATE: PASS");
  if (fails.length) process.exitCode = 1;
}
