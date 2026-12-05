// Render one composed room/plaza SVG (static first frame) to PNG with resvg, on the
// dark world canvas. resvg cannot decode WebP, so the raster is embedded as PNG here.
// Usage: node art/snapshot.mjs <slug> [scale]
import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { buildSvg } from "./compose.mjs";

const [slug, scale = "1"] = process.argv.slice(2);
const { svg, meta } = await buildSvg(slug, { format: "png" });
const S = meta.canvas;
const r = new Resvg(svg, { background: "#10151D", fitTo: { mode: "width", value: Math.round(S * Number(scale)) }, font: { loadSystemFonts: true, defaultFontFamily: "Arial" } });
const out = `art/renders/_snap_${slug}.png`;
fs.writeFileSync(out, r.render().asPng());
console.log(out);
