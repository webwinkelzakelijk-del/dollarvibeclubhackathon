// Build the world-map pieces Lane C draws around the rooms (see public/world/README.md):
//   public/world/slab-base.webp (+ @2x)     slab body under a room, 56 px tall
//   public/world/slab-segment.webp (+ @2x)  one stackable tower segment, 28 px tall
//   public/world/lot-empty.webp (+ @2x, .svg) an open lot: glowing dashed diamond
// Slab images use a SHIFTED canvas: diamond top vertex at (256, 0) of a 512x512 canvas.
// The lot uses the ROOM canvas: diamond top vertex at (256, 256), same as room art.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";

const ART = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ART, "..", "public", "world");
fs.mkdirSync(OUT, { recursive: true });
const CREAM = "#F4F1E9";

// 2 px cream paver-edge highlight on the two FRONT edges (left -> bottom -> right).
const edgeSvg = (S) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 512 512">
  <polyline points="0,128 256,256 512,128" fill="none" stroke="${CREAM}" stroke-opacity=".9" stroke-width="2" stroke-linejoin="round"/></svg>`);

async function slab(name) {
  const src = path.join(ART, "renders", `world-${name}.png`);
  const S2 = 1024;
  const hi = await sharp(src).resize(S2, S2).composite([{ input: edgeSvg(S2) }]).png().toBuffer();
  await sharp(hi).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(path.join(OUT, `${name}@2x.webp`));
  await sharp(hi).resize(512, 512, { kernel: "lanczos3" }).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(path.join(OUT, `${name}.webp`));
}

function lotSvg({ animated }) {
  const pts = "256,256 512,384 256,512 0,384";
  const inner = "256,272 480,384 256,496 32,384";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<title>Open lot — Vibe Tribe</title>
${animated ? `<style>.d{animation:march 1.6s linear infinite}.g{animation:glow 3s ease-in-out infinite}
@keyframes march{to{stroke-dashoffset:-36}}@keyframes glow{0%,100%{opacity:.55}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.d,.g{animation:none}}</style>` : ""}
<defs><radialGradient id="f" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#F2C06B" stop-opacity=".10"/><stop offset="1" stop-color="#F2C06B" stop-opacity="0"/></radialGradient>
<filter id="b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter></defs>
<polygon points="${pts}" fill="#0C1118" fill-opacity=".55"/>
<polygon points="${pts}" fill="url(#f)"/>
<g class="g"><polygon points="${inner}" fill="none" stroke="#F2C06B" stroke-width="7" stroke-opacity=".55" filter="url(#b)"/></g>
<polygon class="d" points="${inner}" fill="none" stroke="${CREAM}" stroke-width="3.5" stroke-dasharray="22 14" stroke-linecap="round" stroke-linejoin="round"/>
<g stroke="${CREAM}" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"><path d="M256 370v28M242 384h28"/></g>
</svg>`;
}

async function lot() {
  const still = lotSvg({ animated: false });
  for (const [suffix, w] of [["", 512], ["@2x", 1024]]) {
    const png = new Resvg(still, { fitTo: { mode: "width", value: w } }).render().asPng();
    await sharp(png).webp({ quality: 90, alphaQuality: 100 }).toFile(path.join(OUT, `lot-empty${suffix}.webp`));
  }
  fs.writeFileSync(path.join(OUT, "lot-empty.svg"), lotSvg({ animated: true }));
}

await slab("slab-base");
await slab("slab-segment");
await lot();
for (const f of fs.readdirSync(OUT)) console.log(f.padEnd(24), (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1), "KB");
