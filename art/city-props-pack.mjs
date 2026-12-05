// Pack the decor renders (art/renders/decor-*.png, 1024 px = 2x room canvas) into
//   public/world/decor.webp (1x room-canvas px) + decor@2x.webp + decor.json
// decor.json: { scale, sprites: { name: { x, y, w, h, ax, ay } } } where (ax, ay) is the
// object's foot on the ground, relative to the sprite's top-left, in sheet px (1x).
// Draw at the same scale as room art (0.5 at TILE_W = 256) with the foot on the ground point.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ART, "..", "public", "city");
const R = path.join(ART, "renders", "city");
const names = fs.readdirSync(R).filter((f) => /^prop-.*.png$/.test(f)).map((f) => f.slice(5, -4));
const PAD = 4; // 2x px

const sprites = [];
for (const name of names) {
  const meta = JSON.parse(fs.readFileSync(path.join(R, `prop-${name}.json`), "utf8"));
  let img = sharp(path.join(R, `prop-${name}.png`));
  const { data, info } = await img.clone().raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 4) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  let buf = await img.png().toBuffer();
  const glow = meta.anchors.glow && (name.endsWith("-lit"));
  if (glow) {
    // a soft halo around the light head (Cycles bloom is clipped to the object's alpha)
    const gx = meta.anchors.glow.x * 2, gy = meta.anchors.glow.y * 2, r = name.startsWith("lamp") ? 70 : 40;
    const halo = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><defs><radialGradient id="g"><stop offset="0" stop-color="#FFE3B8" stop-opacity=".75"/><stop offset=".4" stop-color="#FFD9A0" stop-opacity=".25"/><stop offset="1" stop-color="#FFD9A0" stop-opacity="0"/></radialGradient></defs><ellipse cx="${gx}" cy="${gy}" rx="${r}" ry="${r * 0.8}" fill="url(#g)"/></svg>`);
    buf = await sharp(halo).composite([{ input: buf }]).png().toBuffer();
    x0 = Math.min(x0, gx - r); x1 = Math.max(x1, gx + r); y0 = Math.min(y0, gy - r); y1 = Math.max(y1, gy + r);
  }
  x0 = Math.max(0, Math.floor((x0 - PAD) / 2) * 2); y0 = Math.max(0, Math.floor((y0 - PAD) / 2) * 2);
  x1 = Math.min(info.width - 1, Math.ceil(x1 + PAD)); y1 = Math.min(info.height - 1, Math.ceil(y1 + PAD));
  let w = x1 - x0 + 1, h = y1 - y0 + 1;
  w += w % 2; h += h % 2;
  const crop = await sharp(buf).extract({ left: x0, top: y0, width: Math.min(w, info.width - x0), height: Math.min(h, info.height - y0) }).png().toBuffer();
  const foot = meta.anchors.foot;
  const bb = meta.anchors.billboard;
  const billboard = bb ? [bb.o, [bb.o[0] + bb.u[0], bb.o[1] + bb.u[1]], [bb.o[0] + bb.u[0] + bb.v[0], bb.o[1] + bb.u[1] + bb.v[1]], [bb.o[0] + bb.v[0], bb.o[1] + bb.v[1]]].map(([x, y]) => [+(x - x0 / 2).toFixed(1), +(y - y0 / 2).toFixed(1)]) : undefined;
  sprites.push({ name, crop, w2: w, h2: h, ax: foot.x - x0 / 2, ay: foot.y - y0 / 2, billboard });
}
// shelf pack (2x px), sheet width 1024
sprites.sort((a, b) => b.h2 - a.h2);
let X = 0, Y = 0, rowH = 0;
const SHEET_W = 1024;
for (const s of sprites) {
  if (X + s.w2 > SHEET_W) { X = 0; Y += rowH; rowH = 0; }
  s.x2 = X; s.y2 = Y; X += s.w2; rowH = Math.max(rowH, s.h2);
}
const H2 = Y + rowH + (Y + rowH) % 2;
const sheet2 = await sharp({ create: { width: SHEET_W, height: H2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(sprites.map((s) => ({ input: s.crop, left: s.x2, top: s.y2 }))).png().toBuffer();
await sharp(sheet2).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(path.join(OUT, "props@2x.webp"));
await sharp(sheet2).resize(SHEET_W / 2, H2 / 2, { kernel: "lanczos3" }).webp({ quality: 88, alphaQuality: 92, effort: 6 }).toFile(path.join(OUT, "props.webp"));
const json = {
  note: "Sheet px = room-canvas px (draw at 0.5 at TILE_W=256). props@2x.webp has every value x2. (ax, ay) = foot (ground props) or craft centre (flyer-*, drone, maglev-* are drawn at altitude). -f = moving screen down-right (grid +x), -b = up-left; mirror horizontally for the grid-y axis.",
  scale: 1,
  width: SHEET_W / 2,
  height: H2 / 2,
  sprites: Object.fromEntries(sprites.sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.name, { x: s.x2 / 2, y: s.y2 / 2, w: s.w2 / 2, h: s.h2 / 2, ax: +s.ax.toFixed(1), ay: +s.ay.toFixed(1), ...(s.billboard ? { billboard: s.billboard } : {}) }])),
};
fs.writeFileSync(path.join(OUT, "props.json"), JSON.stringify(json, null, 2) + "\n");
for (const f of ["props.webp", "props@2x.webp"]) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1), "KB");
console.log(Object.entries(json.sprites).map(([k, v]) => `${k}:${v.w}x${v.h}`).join(" "));
