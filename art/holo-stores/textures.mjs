// Storefront detail atlas for the HOLO city's brand buildings (src/features/holo/blocks/storefront).
// CC0 1.0 ambientCG materials (licence checked on ambientcg.com/license and each asset page) are downloaded as the
// 1K-JPG packs into art/vendor/ambientcg/ (gitignored) and packed as GREYSCALE detail into ONE 256 px RGBA WebP:
//   R = brick (Bricks085) · G = concrete / plaster (Concrete034) · B = metal plates (MetalPlates006) · A = timber (WoodSiding008)
// Contrast-normalised around mid grey: the shader multiplies its flat toon albedo by (0.72 + 0.56 * detail), so the
// textures add surface character without changing the palette. Box UVs in world metres (no mesh UVs needed).
//   node art/holo-stores/textures.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = require("sharp");

const VENDOR = "art/vendor/ambientcg";
const OUT = "public/city3d/tex";
const NAME = "holo-storefront-detail.webp";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const SIZE = 256;
const ASSETS = [
  ["Bricks085", "R: brick walls (cafes, lofts, bookstores, workshops)"],
  ["Concrete034", "G: concrete / plaster walls, trims, roofs"],
  ["MetalPlates006", "B: metal cladding, rooftop plant, canopies"],
  ["WoodSiding008", "A: timber shopfronts, decks, water towers"],
];

const lic = await (await fetch("https://ambientcg.com/license", { headers: { "User-Agent": UA } })).text();
if (!/CC0/.test(lic)) throw new Error("ambientCG licence page does not state CC0");
fs.mkdirSync(VENDOR, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const sources = [];
const greys = [];
for (const [id, use] of ASSETS) {
  const page = await (await fetch(`https://ambientcg.com/view?id=${id}`, { headers: { "User-Agent": UA } })).text();
  if (!/CC0/.test(page)) throw new Error(`${id}: asset page does not state CC0`);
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
  greys.push(await sharp(path.join(dir, color)).resize(SIZE, SIZE).greyscale().normalise({ lower: 2, upper: 98 }).linear(0.5, 64).raw().toBuffer());
  sources.push({ id: `ambientcg/${id}`, use, url: `https://ambientcg.com/view?id=${id}`, license: "CC0 1.0 Universal", licenseUrl: "https://ambientcg.com/license", retrieved: new Date().toISOString().slice(0, 10) });
  console.log("ok", id, color);
}
const px = Buffer.alloc(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 4; c++) px[i * 4 + c] = greys[c][i];
const out = path.join(OUT, NAME);
await sharp(px, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality: 76, alphaQuality: 76, exact: true }).toFile(out);
fs.writeFileSync("art/holo-stores/sources.json", JSON.stringify({ output: out, sources }, null, 2) + "\n");
console.log("wrote", out, fs.statSync(out).size, "bytes");
