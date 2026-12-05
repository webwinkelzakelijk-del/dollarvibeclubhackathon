// T-2: optimise the storefront + interior packs and merge them into public/city3d/manifest.json
// (adds/updates library.packs.{storefronts,interiors} and their assets; other packs untouched).
//   node art/storefronts/pack.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const DIR = "public/city3d";
const report = JSON.parse(fs.readFileSync("art/blender/storefronts/storefronts-report.json", "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8"));
manifest.library ??= { packs: {}, assets: {} };
manifest.library.packs ??= {};
manifest.library.assets ??= {};
for (const cat of ["storefronts", "interiors"]) {
  const raw = path.join(DIR, `library-${cat}.raw.glb`);
  const out = path.join(DIR, `library-${cat}.glb`);
  execFileSync(process.execPath, ["art/city3d-optimize.mjs", raw, out], { stdio: "pipe" });
  fs.rmSync(raw);
  const bytes = fs.statSync(out).size;
  const nodes = Object.entries(report).filter(([, r]) => r.category === cat).map(([n]) => n);
  manifest.library.packs[cat] = { file: `library-${cat}.glb`, bytes, nodes };
  for (const n of nodes) {
    const r = report[n];
    manifest.library.assets[n] = { category: cat, pack: `library-${cat}.glb`, tris: r.tris, size: r.size, origin: r.origin, source: r.source };
  }
  console.log(`library-${cat}.glb`.padEnd(28), (bytes / 1024).toFixed(0).padStart(5), "KB", nodes.length, "nodes", bytes > 1024 * 1024 ? "OVER 1 MB!" : "");
}
fs.writeFileSync(path.join(DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
