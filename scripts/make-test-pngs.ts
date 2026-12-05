/**
 * Test fixtures for the PNG upload route: npx tsx scripts/make-test-pngs.ts <outDir>
 *  room-512.png   valid transparent room (rendered with resvg)
 *  room-1024.png  same at 1024
 *  opaque.png     512x512 with a solid background
 *  wrong-size.png 600x400 transparent
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { FLOOR_POLYGON, PALETTE } from "../src/lib/room-template";
import { validateTransparentPng, PngRejected } from "../src/lib/png-validate";

const out = process.argv[2] ?? ".";
const { canvas, outline, signs, screens, shadows } = PALETTE;
const room = (bg = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${bg}
  <polygon points="${FLOOR_POLYGON}" fill="#1B2430" stroke="${outline}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M356 354 L430 318 L470 338 L396 374 Z" fill="${shadows}" opacity=".5"/>
  <path d="M304 328 L356 302 L408 328 L356 354 Z" fill="#24303D" stroke="${outline}" stroke-width="3"/>
  <path d="M304 328 L356 354 L356 378 L304 352 Z" fill="${canvas}" stroke="${outline}" stroke-width="3"/>
  <path d="M356 354 L408 328 L408 352 L356 378 Z" fill="#0E131A" stroke="${outline}" stroke-width="3"/>
  <rect x="322" y="250" width="70" height="52" fill="${canvas}" stroke="${outline}" stroke-width="3"/>
  <rect x="329" y="257" width="56" height="38" fill="${screens}"/>
  <path d="M352 318V302M362 318V302M340 322H374" stroke="${outline}" stroke-width="3"/>
  <rect x="150" y="140" width="120" height="40" rx="6" fill="${signs}" stroke="${outline}" stroke-width="3"/>
  <path d="M175 160 l14 -9 v18 z" fill="${canvas}"/>
  <path d="M210 180 V300" stroke="${outline}" stroke-width="3"/>
</svg>`;
const render = (svg: string, w = 512) => Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: w }, font: { loadSystemFonts: false } }).render().asPng());

writeFileSync(`${out}/room-512.png`, render(room()));
writeFileSync(`${out}/room-1024.png`, render(room(), 1024));
writeFileSync(`${out}/opaque.png`, render(room(`<rect width="512" height="512" fill="#203040"/>`)));
writeFileSync(
  `${out}/wrong-size.png`,
  Buffer.from(new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><circle cx="300" cy="200" r="80" fill="red"/></svg>`).render().asPng()),
);
for (const f of ["room-512.png", "room-1024.png", "opaque.png", "wrong-size.png"]) {
  try {
    const i = validateTransparentPng(readFileSync(`${out}/${f}`));
    console.log(f.padEnd(15), "OK      ", `${i.width}x${i.height} colorType=${i.colorType} transparent=${(i.transparentRatio * 100).toFixed(1)}%`);
  } catch (e) {
    console.log(f.padEnd(15), "REJECTED", `[${(e as PngRejected).code}] ${(e as Error).message}`);
  }
}
