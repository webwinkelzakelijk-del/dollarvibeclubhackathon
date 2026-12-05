// Contact sheet: all ten seed rooms + the Tribe Center plaza on their plinths in the
// real p.10 square layout, rendered with resvg (proves edge-to-edge alignment).
//   node art/contact-sheet.mjs  ->  docs/art/contact-sheet.png (night) + contact-sheet-day.png
// resvg cannot decode WebP, so every embedded raster is swapped for PNG here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";
import { buildSvg, ROOMS } from "./compose.mjs";

const ART = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(ART, "..");
// p.10 layout, from src/db/seed-data.ts
const src = fs.readFileSync(path.join(ROOT, "src/db/seed-data.ts"), "utf8");
const POS = {};
for (const m of src.matchAll(/slug:\s*"([^"]+)",\s*x:\s*(-?\d+),\s*y:\s*(-?\d+)/g)) POS[m[1]] = [Number(m[2]), Number(m[3])];
const LOTS = [[3, 0], [3, 2], [1, 3], [-1, 2], [-2, 0], [0, -2], [2, -1], [-2, 1]];

const top = (x, y) => [(x - y) * 256, (x + y) * 128]; // cell top vertex, 512-canvas units
const b64 = (buf, t = "png") => `data:image/${t};base64,${buf.toString("base64")}`;
const svgToUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
const webpToPng = async (f) => b64(await sharp(f).png().toBuffer());

// Each room / the plaza is rendered on its own with resvg (static first frame), then
// everything is composited in painter's order at the exact canvas offsets.
const renderSvg = (svg, w) => new Resvg(svg, { fitTo: { mode: "width", value: w }, font: { loadSystemFonts: true, defaultFontFamily: "Arial" } }).render().asPng();

async function sheet(variant) {
  const X0 = -1180, Y0 = -620, W = 2360, H = 1560;
  const items = [];
  const plinth = await sharp(path.join(ROOT, `public/world/plinth-${variant}.webp`)).png().toBuffer();
  const lot = await sharp(path.join(ROOT, "public/world/lot-empty.webp")).png().toBuffer();
  for (const [x, y] of LOTS) {
    const [tx, ty] = top(x, y);
    items.push({ d: x + y - 0.5, input: lot, left: tx - 256, top: ty - 256 });
  }
  for (const slug of ROOMS) {
    const [x, y] = POS[slug];
    const [tx, ty] = top(x, y);
    const { svg } = await buildSvg(slug, { format: "png" });
    items.push({ d: x + y - 0.01, input: plinth, left: tx - 256, top: ty });
    items.push({ d: x + y, input: renderSvg(svg, 512), left: tx - 256, top: ty - 256 });
  }
  const { svg: plaza } = await buildSvg("plaza", { format: "png", variant });
  const [px, py] = top(0, 0);
  items.push({ d: 1, input: renderSvg(plaza, 1024), left: px - 512, top: py - 512 });
  items.sort((a, b) => a.d - b.d);
  const bg = variant === "night" ? "#10151D" : "#E9E4DA";
  const ink = variant === "night" ? "#F4F1E9" : "#10151D";
  const title = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="140">
<text x="40" y="64" font-family="Arial" font-weight="700" font-size="40" fill="${ink}">Vibe Tribe — seed district (${variant})</text>
<text x="40" y="104" font-family="Arial" font-size="24" fill="${ink}" opacity=".7">10 rooms + Tribe Center on the p.10 square layout · each piece rendered with resvg at its exact canvas offset</text></svg>`);
  const out = path.join(ROOT, "docs/art", variant === "night" ? "contact-sheet.png" : "contact-sheet-day.png");
  await sharp({ create: { width: W, height: H, channels: 4, background: bg } })
    .composite([...items.map((i) => ({ input: i.input, left: i.left - X0, top: i.top - Y0 })), { input: renderSvg(title.toString(), W), left: 0, top: 0 }])
    .png({ compressionLevel: 9 }).toFile(out);
  console.log(out, (fs.statSync(out).size / 1024).toFixed(0), "KB");
}

await sheet("night");
await sheet("day");
