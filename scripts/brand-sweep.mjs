// C-4 gate: the judge's share-link journey (e2e/share-link.spec.mjs) for EVERY live room, desktop + phone, in the
// default world (holo). Brief: every room must open from its share link and be enterable by clicking it on the map.
//   node scripts/brand-sweep.mjs --base http://localhost:3304 [--engine holo] [--only slug1,slug2]
// Exit 1 when any room fails. Report: e2e/artifacts/brand-sweep.json
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const BASE = arg("base", "http://localhost:3304").replace(/\/+$/, "");
const ENGINE = arg("engine", "holo");
const ONLY = arg("only", "");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const E2E = path.join(ROOT, "e2e");
const ART = path.join(E2E, "artifacts");
mkdirSync(ART, { recursive: true });

const world = await (await fetch(`${BASE}/api/world`)).json();
let rooms = Array.isArray(world) ? world : world.rooms;
if (ONLY) rooms = rooms.filter((r) => ONLY.split(",").includes(r.slug));
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const results = [];
for (const r of rooms) {
  const report = path.join(ART, `sweep-${r.slug}.json`);
  rmSync(report, { force: true });
  const t0 = Date.now();
  spawnSync(npx, ["--prefix", E2E, "playwright", "test", "share-link.spec.mjs", "-c", path.join(E2E, "playwright.config.mjs")], {
    cwd: E2E,
    env: { ...process.env, ENGINES: ENGINE, BASE_URL: BASE, ROOM_SLUG: r.slug, ROOM_NAME: r.profile?.name ?? "", PW_JSON_OUT: report },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  let rep = null;
  try {
    rep = JSON.parse(readFileSync(report, "utf8"));
  } catch {}
  const specs = (rep?.suites ?? []).flatMap((s) => s.specs ?? []);
  const tests = specs.flatMap((s) => s.tests ?? []);
  const per = tests.map((t) => {
    const res = t.results?.[t.results.length - 1];
    return { project: t.projectName, status: res?.status ?? "unknown", error: (res?.error?.message ?? "").split("\n")[0].slice(0, 160) };
  });
  const ok = per.length >= 2 && per.every((p) => p.status === "passed");
  results.push({ slug: r.slug, x: r.x, y: r.y, ok, ms: Date.now() - t0, per });
  console.log(`${ok ? "PASS" : "FAIL"} ${r.slug.padEnd(28)} (${r.x},${r.y}) ${per.map((p) => `${p.project}:${p.status}${p.error ? ` — ${p.error}` : ""}`).join("  ")}`);
}
writeFileSync(path.join(ART, "brand-sweep.json"), JSON.stringify(results, null, 1));
const bad = results.filter((r) => !r.ok);
console.log(`\nBRAND SWEEP: ${results.length - bad.length}/${results.length} rooms pass on desktop + phone${bad.length ? ` — FAIL: ${bad.map((b) => b.slug).join(", ")}` : ""}`);
process.exit(bad.length ? 1 : 0);
