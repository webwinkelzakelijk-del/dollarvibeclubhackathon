// Pack the city kit renders into public/city/*.webp + public/city/manifest.json
//   node art/city-pack.mjs
// Parts (art/renders/city/<part>.png, 1024 px) -> 512 px WebP (room-canvas px).
// <part>-mask.webp: white RGB + ALPHA = where the brand colour applies (CSS mask-image).
// <part>-lights.webp: lit windows only (night; mix-blend-mode: screen).
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ART, ROOT, SRC, GROUND_H, FLOOR_H } from "./city-lib.mjs";

const OUT = path.join(ROOT, "public", "city");
fs.mkdirSync(OUT, { recursive: true });
const STYLES = ["glass-tower", "office", "brick-loft", "storefront", "studio", "landmark"];
const ROOFS = ["flat", "garden", "terrace", "antenna", "billboard", "dome"];

const quad = (a) => a && a.type === "quad"
  ? [a.o, [a.o[0] + a.u[0], a.o[1] + a.u[1]], [a.o[0] + a.u[0] + a.v[0], a.o[1] + a.u[1] + a.v[1]], [a.o[0] + a.v[0], a.o[1] + a.v[1]]].map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)])
  : undefined;

async function webp(src, dst, opts) {
  if (!fs.existsSync(src)) return null;
  await sharp(src).resize(512, 512, { kernel: "lanczos3" }).webp(opts).toFile(dst);
  return path.basename(dst);
}

const manifest = JSON.parse(fs.existsSync(path.join(OUT, "manifest.json")) ? fs.readFileSync(path.join(OUT, "manifest.json"), "utf8") : "{}");
manifest.version = 1;
manifest.note = "See public/city/README.md. All px are room-canvas px (512 per cell); draw at s = TILE_W/512.";
manifest.geometry = {
  partCanvas: { width: 512, height: 512, cellTopAtBase: [256, 256] },
  tileCanvas: { width: 512, height: 256, cellTop: [256, 0] },
  block: { inset: 0.76, diamond: [[256, 286.7], [450.6, 384], [256, 481.3], [61.4, 384]] },
  groundFloorPx: GROUND_H, floorPx: FLOOR_H,
};
manifest.styles = {};
let total = 0;
const sizeOf = (f) => (f ? fs.statSync(path.join(OUT, f)).size : 0);
for (const style of STYLES) {
  const entry = {};
  for (const part of ["ground", "floor"]) {
    const name = `${style}-${part}`;
    const meta = JSON.parse(fs.readFileSync(path.join(SRC, `${name}.json`), "utf8"));
    const file = await webp(path.join(SRC, `${name}.png`), path.join(OUT, `${name}.webp`), { quality: 82, alphaQuality: 90, effort: 6 });
    const mask = await webp(path.join(SRC, `${name}-mask.png`), path.join(OUT, `${name}-mask.webp`), { quality: 60, alphaQuality: 80, effort: 6 });
    const lights = await webp(path.join(SRC, `${name}-lights.png`), path.join(OUT, `${name}-lights.webp`), { quality: 70, alphaQuality: 80, effort: 6 });
    entry[part] = { file, mask, lights, heightPx: part === "ground" ? GROUND_H : FLOOR_H, sign: quad(meta.anchors.sign), logo: quad(meta.anchors.logo), bytes: sizeOf(file) + sizeOf(mask) + sizeOf(lights) };
    total += entry[part].bytes;
  }
  manifest.styles[style] = entry;
}
manifest.roofs = {};
for (const roof of ROOFS) {
  const name = `roof-${roof}`;
  if (!fs.existsSync(path.join(SRC, `${name}.png`))) continue;
  const meta = JSON.parse(fs.readFileSync(path.join(SRC, `${name}.json`), "utf8"));
  const file = await webp(path.join(SRC, `${name}.png`), path.join(OUT, `${name}.webp`), { quality: 82, alphaQuality: 90, effort: 6 });
  const mask = await webp(path.join(SRC, `${name}-mask.png`), path.join(OUT, `${name}-mask.webp`), { quality: 60, alphaQuality: 80, effort: 6 });
  const lights = await webp(path.join(SRC, `${name}-lights.png`), path.join(OUT, `${name}-lights.webp`), { quality: 70, alphaQuality: 80, effort: 6 });
  manifest.roofs[roof] = { file, mask, lights, billboard: quad(meta.anchors.billboard), bytes: sizeOf(file) + sizeOf(mask) + sizeOf(lights) };
  total += manifest.roofs[roof].bytes;
}
// ---- city tiles: crop to the cell diamond (+1 px bleed) on the 512 x 256 tile canvas
const DIAMOND = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="256"><polygon points="256,-1 513,128 256,257 -1,128" fill="#fff"/></svg>');
async function tileWebp(src, dst, opts) {
  if (!fs.existsSync(src)) return null;
  const img = await sharp(src).resize(512, 256, { kernel: "lanczos3" }).ensureAlpha().composite([{ input: DIAMOND, blend: "dest-in" }]).png().toBuffer();
  await sharp(img).webp(opts).toFile(dst);
  return path.basename(dst);
}
manifest.tiles = {};
const tileNames = fs.readdirSync(SRC).filter((f) => /^tile-.*\.png$/.test(f) && !f.endsWith("-lights.png")).map((f) => f.slice(5, -4));
for (const t of tileNames) {
  const meta = JSON.parse(fs.readFileSync(path.join(SRC, `tile-${t}.json`), "utf8"));
  const file = await tileWebp(path.join(SRC, `tile-${t}.png`), path.join(OUT, `${t}.webp`), { quality: 80, alphaQuality: 90, effort: 6 });
  const lights = await tileWebp(path.join(SRC, `tile-${t}-lights.png`), path.join(OUT, `${t}-lights.webp`), { quality: 70, alphaQuality: 80, effort: 6 });
  manifest.tiles[t] = { file, lights, sign: quad(meta.anchors.sign), bytes: sizeOf(file) + sizeOf(lights) };
  console.log(("tile " + t).padEnd(26), (manifest.tiles[t].bytes / 1024).toFixed(1), "KB");
}
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
for (const [s, e] of Object.entries(manifest.styles)) console.log(s.padEnd(12), "ground", (e.ground.bytes / 1024).toFixed(1), "KB  floor", (e.floor.bytes / 1024).toFixed(1), "KB");
for (const [r, e] of Object.entries(manifest.roofs)) console.log(("roof-" + r).padEnd(14), (e.bytes / 1024).toFixed(1), "KB");
console.log("parts total", (total / 1024).toFixed(1), "KB");
