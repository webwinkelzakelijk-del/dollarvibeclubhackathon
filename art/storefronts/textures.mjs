// T-2: CC0 detail textures for the storefronts (ambientCG, CC0 1.0 — licence checked on ambientcg.com/license).
// Downloads the 1K-JPG packs into art/vendor/ambientcg/ (gitignored), then packs the colour maps as
// GREYSCALE detail into ONE 512 px WebP: R = wood floor, G = concrete cladding, B = brushed metal.
// The store materials sample it triplanar (no UVs needed) and modulate their own colours with it.
//   node art/storefronts/textures.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = require("sharp");

const VENDOR = "art/vendor/ambientcg";
const OUT = "public/city3d/tex";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const ASSETS = [
  ["WoodFloor051", "R: interior wood floors"],
  ["Concrete034", "G: charcoal cladding / plaster walls"],
  ["Metal009", "B: brushed metal frames, shutters"],
];

const lic = await (await fetch("https://ambientcg.com/license", { headers: { "User-Agent": UA } })).text();
if (!/CC0/.test(lic)) throw new Error("ambientCG licence page does not state CC0");
fs.mkdirSync(VENDOR, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const sources = [];
const greys = [];
for (const [id, use] of ASSETS) {
  const dir = path.join(VENDOR, id);
  const zip = path.join(VENDOR, `${id}_1K-JPG.zip`);
  if (!fs.existsSync(zip)) {
    const res = await fetch(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`${id}: ${res.status}`);
    fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
  }
  fs.mkdirSync(dir, { recursive: true });
  execFileSync(process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "tar", ["-xf", zip, "-C", dir]);
  const color = fs.readdirSync(dir).find((f) => /_Color\.(jpg|png)$/i.test(f));
  if (!color) throw new Error(`${id}: no colour map`);
  // greyscale, contrast-normalised around mid grey so it modulates (x2) without shifting brightness
  greys.push(await sharp(path.join(dir, color)).resize(512, 512).greyscale().normalise({ lower: 2, upper: 98 }).linear(0.5, 64).raw().toBuffer());
  sources.push({ id: `ambientcg/${id}`, use, url: `https://ambientcg.com/view?id=${id}`, license: "CC0 1.0 Universal", licenseUrl: "https://ambientcg.com/license", retrieved: new Date().toISOString().slice(0, 10) });
  console.log("ok", id, color);
}
const px = Buffer.alloc(512 * 512 * 3);
for (let i = 0; i < 512 * 512; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = greys[c][i];
await sharp(px, { raw: { width: 512, height: 512, channels: 3 } }).webp({ quality: 82 }).toFile(path.join(OUT, "storefront-detail.webp"));
fs.writeFileSync("art/storefronts/sources.json", JSON.stringify({ sources }, null, 2) + "\n");
console.log("wrote", path.join(OUT, "storefront-detail.webp"), fs.statSync(path.join(OUT, "storefront-detail.webp")).size, "bytes");
