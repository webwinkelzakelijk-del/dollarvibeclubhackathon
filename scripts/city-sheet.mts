import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { SEED_BRANDS } from "../src/db/seed-data";
import { buildingSvg, resolveBuilding, VIEW } from "../src/features/city/building-svg";
const out = process.argv[2];
for (const mode of ["night", "day"]) {
  const d = mode === "day" ? 1 : 0;
  const cells = SEED_BRANDS.map((b, i) => {
    const r = resolveBuilding(b.profile, i * 7);
    const svg = buildingSvg(r, { id: "b" + i, daylight: d }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
    const x = (i % 5) * 310, y = Math.floor(i / 5) * 470 - 60;
    return `<g transform="translate(${x - VIEW.x} ${y - VIEW.y + 0})"><polygon points="0,192 128,128 256,192 128,256" fill="${d ? "#e9e3d6" : "#1d2530"}"/>${svg}<text x="128" y="290" text-anchor="middle" font-size="14" fill="${d ? "#333" : "#ccc"}" font-family="sans-serif">${b.slug} · ${r.style}/${r.rooftop}/${r.floors}</text></g>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1560" height="1080" viewBox="0 0 1560 1080"><rect width="1560" height="1080" fill="${d ? "#f4f1e9" : "#10151d"}"/>${cells}</svg>`;
  const png = new Resvg(svg, { font: { loadSystemFonts: true }, fitTo: { mode: "width", value: 1560 } }).render().asPng();
  fs.writeFileSync(`${out}/sheet-${mode}.png`, png);
}
console.log("ok");
