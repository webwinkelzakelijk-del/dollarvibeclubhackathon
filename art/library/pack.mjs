// Optimise every public/city3d/library-<category>.raw.glb -> library-<category>.glb (meshopt,
// names kept: no flatten/join/instancing, POSITION not quantized), validate it, and merge the
// library index into public/city3d/manifest.json (kit.glb stays the core, loaded first).
//   node art/library/pack.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const DIR = "public/city3d";
const report = JSON.parse(fs.readFileSync("art/library/library-report.json", "utf8"));
const sources = JSON.parse(fs.readFileSync("art/library/sources.json", "utf8")).sources;
const packs = {};
for (const f of fs.readdirSync(DIR).filter((f) => /^library-.*\.raw\.glb$/.test(f))) {
  const cat = f.slice(8, -8);
  const out = path.join(DIR, `library-${cat}.glb`);
  execFileSync(process.execPath, ["art/city3d-optimize.mjs", path.join(DIR, f), out], { stdio: "pipe" });
  const bytes = fs.statSync(out).size;
  packs[cat] = { file: `library-${cat}.glb`, bytes, nodes: [] };
  console.log(`library-${cat}.glb`.padEnd(28), (bytes / 1024).toFixed(0).padStart(5), "KB", bytes > 1024 * 1024 ? "OVER 1 MB!" : "");
}
for (const [name, r] of Object.entries(report)) {
  if (!packs[r.category]) continue;
  packs[r.category].nodes.push(name);
}
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8"));
manifest.library = {
  note: "Lazy-loaded packs (load a pack only when its category is needed). Node names <prefix>__<variant>. Origin = foot on the ground, centred (flyers: craft centre). Vehicles/boats/flyers/maglev face +X. Sizes in cells [x, y(height), z]. All assets are CC0 (see LICENSES.md); every face uses the shared palette materials (L_*, P_*, C_*, Glass, Windows_Lit, Brand_Primary, Brand_Accent, LED_Brand).",
  packs,
  assets: Object.fromEntries(Object.entries(report).filter(([, r]) => packs[r.category]).map(([n, r]) => [n, { category: r.category, pack: `library-${r.category}.glb`, tris: r.tris, size: r.size, origin: r.origin, source: r.source }])),
  sources: sources.map((s) => ({ id: s.id, title: s.title, license: s.license, url: s.url })),
};
fs.writeFileSync(path.join(DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("manifest: library", Object.keys(manifest.library.assets).length, "assets in", Object.keys(packs).length, "packs");
