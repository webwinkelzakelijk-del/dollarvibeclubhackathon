// Seamless iso ground tiles for the space between/under plots (one cell each).
//   node art/ground-tiles.mjs -> public/world/ground-night.webp, ground-day.webp (+ @2x)
// Canvas 512 x 256 (room-canvas px): the cell diamond fills it exactly:
//   top (256,0) right (512,128) bottom (256,256) left (0,128).
// The pattern lives in cell coordinates, so neighbouring tiles continue each other.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";
import { rng } from "./overlays/_lib.mjs";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "world");
// cell (u, v) in [0,1]^2 -> canvas px (u runs to the right-down edge, v to the left-down edge)
const P = (u, v) => [256 + (u - v) * 256, (u + v) * 128];
const poly = (pts) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
const quad = (u0, v0, u1, v1) => poly([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]);

function svg(variant) {
  const night = variant === "night";
  const rand = rng(night ? 3 : 4);
  const N = 6; // 6 x 6 pavers per cell
  const border = night ? 0 : 0.05; // lawn band on each edge (day)
  const shades = night ? ["#171E29", "#1A212D", "#151B25", "#1C2430"] : ["#E6E2DA", "#E1DDD4", "#EAE6DF", "#DEDAD1"];
  const seam = night ? "#0E131B" : "#C9C3B8";
  let s = "";
  // base (seam colour) covering the whole diamond, expanded 1px so tiles never show a hairline
  s += `<polygon points="${poly([[256, -1], [513, 128], [256, 257], [-1, 128]])}" fill="${seam}"/>`;
  if (!night) s += `<polygon points="${poly([[256, -1], [513, 128], [256, 257], [-1, 128]])}" fill="#93B87A"/>`;
  const a = border, b = 1 - border, g = 0.012; // g = half joint width
  if (!night) s += `<polygon points="${quad(a, a, b, b)}" fill="${seam}"/>`;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const u0 = a + ((b - a) * i) / N + g, u1 = a + ((b - a) * (i + 1)) / N - g;
      const v0 = a + ((b - a) * j) / N + g, v1 = a + ((b - a) * (j + 1)) / N - g;
      s += `<polygon points="${quad(u0, v0, u1, v1)}" fill="${shades[Math.floor(rand() * shades.length)]}"/>`;
    }
  if (!night) {
    // lawn: a little texture (darker blades) in the border band
    s += `<polygon points="${quad(0, 0, 1, a)}" fill="#8BB273"/><polygon points="${quad(0, b, 1, 1)}" fill="#8BB273"/>`;
    for (let k = 0; k < 90; k++) {
      const t = rand(), e = rand() * a, side = Math.floor(rand() * 4);
      const [u, v] = side === 0 ? [t, e] : side === 1 ? [t, 1 - e] : side === 2 ? [e, t] : [1 - e, t];
      const [x, y] = P(u, v);
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.8 + rand()).toFixed(1)}" fill="${rand() > 0.5 ? "#76A256" : "#9CC47A"}"/>`;
    }
  } else {
    // subtle light seams: a soft warm line on the cell edges (half on each tile)
    const e = [P(0, 0), P(1, 0), P(1, 1), P(0, 1)];
    s += `<polygon points="${poly(e)}" fill="none" stroke="#FFD9A0" stroke-opacity=".10" stroke-width="5"/>`;
    s += `<polygon points="${poly(e)}" fill="none" stroke="#FFE7C2" stroke-opacity=".32" stroke-width="1.2"/>`;
    // and a faint cool seam through the middle joints
    s += `<line x1="${P(0.5, 0)[0]}" y1="${P(0.5, 0)[1]}" x2="${P(0.5, 1)[0]}" y2="${P(0.5, 1)[1]}" stroke="#9FB4D8" stroke-opacity=".10" stroke-width="1"/>`;
    s += `<line x1="${P(0, 0.5)[0]}" y1="${P(0, 0.5)[1]}" x2="${P(1, 0.5)[0]}" y2="${P(1, 0.5)[1]}" stroke="#9FB4D8" stroke-opacity=".10" stroke-width="1"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="256" viewBox="0 0 512 256">
<defs><clipPath id="d"><polygon points="256,-1 513,128 256,257 -1,128"/></clipPath></defs><g clip-path="url(#d)">${s}</g></svg>`;
}

for (const v of ["night", "day"]) {
  const doc = svg(v);
  for (const [suf, w] of [["", 512], ["@2x", 1024]]) {
    const png = new Resvg(doc, { fitTo: { mode: "width", value: w } }).render().asPng();
    const f = path.join(OUT, `ground-${v}${suf}.webp`);
    await sharp(png).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(f);
    console.log(path.basename(f), (fs.statSync(f).size / 1024).toFixed(1), "KB");
  }
}
// seamless check: tile a 4x4 patch for both variants
for (const v of ["night", "day"]) {
  const tile = await sharp(path.join(OUT, `ground-${v}.webp`)).png().toBuffer();
  const comps = [];
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) comps.push({ input: tile, left: 768 + (x - y) * 256 - 256 + 0, top: (x + y) * 128 + 40 });
  await sharp({ create: { width: 2048, height: 1100, channels: 4, background: "#10151D" } }).composite(comps).png().toFile(`art/renders/_ground_${v}.png`);
}
