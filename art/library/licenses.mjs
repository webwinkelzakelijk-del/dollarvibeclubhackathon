// Writes public/city3d/LICENSES.md from art/library/sources.json (+ the library report).
import fs from "node:fs";
const src = JSON.parse(fs.readFileSync("art/library/sources.json", "utf8")).sources;
const report = JSON.parse(fs.readFileSync("art/library/library-report.json", "utf8"));
const used = {};
for (const [name, r] of Object.entries(report)) (used[r.source] ??= []).push(name);
let md = `# Third-party assets in the Vibe Tribe 3D city

Everything under \`public/city3d/\` is either **made by this project** (Blender Python scripts in
\`art/blender/**\` and \`art/library/**\`: the core kit \`kit.glb\`, all procedural parts) or a
**CC0 1.0 (public domain dedication)** third-party asset listed below. CC0 needs no attribution
and allows commercial use, modification and redistribution without conditions, so the whole
library can be transferred and sold. We credit the authors anyway.

Every third-party model was re-processed by \`art/library/build.py\` (re-materialed into the
project palette, rescaled, re-oriented, decimated where needed) and exported into the
\`library-*.glb\` packs. Licences were verified on ${new Date().toISOString().slice(0, 10)} on the official
pack page AND in the pack's own \`License.txt\` (evidence recorded in \`art/library/sources.json\`).
No CC-BY-NC, ShareAlike, editorial-only, game-ripped or AI-generated assets are included.

| Source | Author | Licence | Used for | Official page |
|---|---|---|---|---|
`;
for (const s of src) {
  const n = used[s.id]?.length ?? 0;
  md += `| ${s.title} | ${s.author} | ${s.license} | ${n} assets | ${s.url} |\n`;
}
md += `\n## Assets per source\n`;
for (const s of src) {
  if (!used[s.id]) continue;
  md += `\n### ${s.title} (${s.id})\n${used[s.id].sort().map((n) => `\`${n}\``).join(", ")}\n`;
}
md += `\n## Tools (not shipped as assets)\n- Blender 5.2 (GPL) — used as a tool; its output is not covered by the GPL.\n- glTF-Transform (MIT), meshoptimizer (MIT), sharp (Apache-2.0) — build-time dev dependencies.\n`;
fs.writeFileSync("public/city3d/LICENSES.md", md);
console.log("LICENSES.md:", src.length, "sources,", Object.keys(report).length, "assets");
