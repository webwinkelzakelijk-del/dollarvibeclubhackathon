// Shared helpers that emulate EXACTLY what the city renderer (Lane K) does in CSS:
//   tint  : brand colour layer, CSS-masked by <part>-mask, mix-blend-mode: multiply
//   night : part filtered (brightness .55, slight blue) + <part>-lights with mix-blend-mode: screen
// All coordinates are room-canvas px (512 per cell); part canvases are 512x512 with the
// cell's top vertex at (256, 256) at the part's BASE elevation.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ART = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(ART, "..");
export const SRC = path.join(ART, "renders", "city");
export const GROUND_H = 56, FLOOR_H = 44;

const cache = new Map();
async function load(file, w = 512) {
  const k = `${file}@${w}`;
  if (!cache.has(k)) cache.set(k, fs.existsSync(file) ? await sharp(file).resize(w, w * (await sharp(file).metadata()).height / (await sharp(file).metadata()).width).ensureAlpha().png().toBuffer() : null);
  return cache.get(k);
}

function hexRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** One part, tinted and (optionally) at night. Returns a 512x512 PNG buffer. */
export async function partImage(part, { color, night = false, dir = SRC, ext = "png" } = {}) {
  const main = await load(path.join(dir, `${part}.${ext}`));
  const mask = await load(path.join(dir, `${part}-mask.${ext}`));
  const lights = await load(path.join(dir, `${part}-lights.${ext}`));
  let img = sharp(main);
  if (color && mask) {
    const { data, info } = await sharp(mask).extractChannel(3).raw().toBuffer({ resolveWithObject: true }); // CSS mask-image uses ALPHA
    const c = hexRgb(color);
    const rgba = Buffer.alloc(info.width * info.height * 4);
    for (let i = 0; i < info.width * info.height; i++) { rgba[i * 4] = c.r; rgba[i * 4 + 1] = c.g; rgba[i * 4 + 2] = c.b; rgba[i * 4 + 3] = data[i]; }
    const tint = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
    if (!night) img = sharp(await img.composite([{ input: tint, blend: "multiply" }]).png().toBuffer());
    else {
      // night: darken the part, then the brand areas GLOW (tint, screen) + lit windows (screen)
      img = sharp(await img.linear([0.42, 0.46, 0.6, 1], [0, 0, 6, 0]).png().toBuffer());
      img = sharp(await img.composite([{ input: tint, blend: "multiply" }, { input: tint, blend: "screen" }]).png().toBuffer());
    }
  } else if (night) img = sharp(await img.linear([0.42, 0.46, 0.6, 1], [0, 0, 6, 0]).png().toBuffer());
  if (night && lights) img = sharp(await img.composite([{ input: lights, blend: "screen" }]).png().toBuffer());
  return img.png().toBuffer();
}

/** A full building: ground + (floors-1) floors + roof. Returns { buf, height, baseY }:
 *  the cell top vertex at ground level sits at (256, baseY) of the returned image. */
export async function building({ style, floors, roof, color, night = false, dir = SRC, ext = "png" }) {
  const parts = [{ part: `${style}-ground`, e: 0 }];
  for (let k = 1; k < floors; k++) parts.push({ part: `${style}-floor`, e: GROUND_H + FLOOR_H * (k - 1) });
  parts.push({ part: `roof-${roof}`, e: GROUND_H + FLOOR_H * (floors - 1) });
  const top = parts[parts.length - 1].e;
  const H = 512 + top;
  const comps = [];
  for (const p of parts) comps.push({ input: await partImage(p.part, { color, night, dir, ext }), left: 0, top: top - p.e });
  const buf = await sharp({ create: { width: 512, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).png().toBuffer();
  return { buf, height: H, baseY: top + 256 };
}
