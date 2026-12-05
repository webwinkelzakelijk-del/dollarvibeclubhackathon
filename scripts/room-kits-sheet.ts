/**
 * Renders docs/art/room-kits.png: every room kit in three brand colour sets, on the night plinth.
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/room-kits-sheet.ts
 */
import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { KIT_IDS, KIT_SAMPLE_NAMES, getKit, renderKit } from "../src/lib/room-kits";

const font = { fontFiles: ["node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf"], loadSystemFonts: false, defaultFontFamily: "Geist", sansSerifFamily: "Geist" };
const ROWS: { label: string; brand: (id: string) => { primary: string; accent: string } }[] = [
  { label: "Kit default", brand: (id) => getKit(id)!.defaultBrand },
  { label: "#7C3AED plum", brand: () => ({ primary: "#7C3AED", accent: "#EDE4FF" }) },
  { label: "#EDEAE4 linen", brand: () => ({ primary: "#EDEAE4", accent: "#1C1F24" }) },
];
const CELL = 300;
const PAD_X = 150;
const HEAD = 150;
const W = PAD_X + KIT_IDS.length * CELL + 30;
const ROW_H = 250;
const H = HEAD + ROWS.length * ROW_H + 10;
const S = 28;

const cells: string[] = [];
ROWS.forEach((row, r) => {
  KIT_IDS.forEach((id, c) => {
    const b = row.brand(id);
    const { svg } = renderKit(id, b, KIT_SAMPLE_NAMES[id]);
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 512 }, font }).render().asPng();
    const x = PAD_X + c * CELL;
    const y = HEAD + r * ROW_H - 70;
    const k = (CELL - 20) / 512;
    cells.push(`<g transform="translate(${x + 10},${y}) scale(${k})">
      <polygon points="0,${384 + S + 6} 256,${512 + S + 6} 512,${384 + S + 6} 256,${512 + S - 40}" fill="${b.primary}" opacity="0.22" filter="url(#blur)"/>
      <polygon points="0,384 256,512 256,${512 + S} 0,${384 + S}" fill="url(#pl-l)"/>
      <polygon points="256,512 512,384 512,${384 + S} 256,${512 + S}" fill="url(#pl-r)"/>
      <image x="0" y="0" width="512" height="512" href="data:image/png;base64,${Buffer.from(png).toString("base64")}"/>
      <polyline points="0,384 256,512 512,384" fill="none" stroke="${b.primary === "#EDEAE4" ? "#F2C06B" : b.primary}" stroke-width="3"/>
    </g>`);
  });
});
const colLabels = KIT_IDS.map((id, c) => `<text x="${PAD_X + c * CELL + CELL / 2}" y="${HEAD - 14}" text-anchor="middle" font-size="17" fill="#F4F1E9">${getKit(id)!.name}</text>`).join("");
const rowLabels = ROWS.map((row, r) => {
  const y = HEAD + r * ROW_H + 100;
  const sw = r === 0 ? "" : `<circle cx="40" cy="${y - 22}" r="9" fill="${row.brand("office").primary}" stroke="#F4F1E9" stroke-opacity="0.4"/>`;
  return `${sw}<text x="32" y="${y + 4}" font-size="14" fill="#F4F1E9" opacity="0.75">${row.label}</text>`;
}).join("");
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Geist">
<defs>
<linearGradient id="pl-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26303C"/><stop offset="1" stop-color="#121820"/></linearGradient>
<linearGradient id="pl-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#19212B"/><stop offset="1" stop-color="#0C1117"/></linearGradient>
<filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter>
<radialGradient id="bg" cx="50%" cy="0%" r="90%"><stop offset="0" stop-color="#1A2333"/><stop offset="1" stop-color="#10151D"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<text x="32" y="52" font-size="13" letter-spacing="3" fill="#F2C06B">VIBE TRIBE · ROOM KITS</text>
<text x="32" y="88" font-size="28" fill="#F4F1E9">Seven branded pavilions. Any brand, any colour, one call.</text>
${colLabels}${rowLabels}${cells.join("\n")}
</svg>`;
fs.mkdirSync("docs/art", { recursive: true });
fs.writeFileSync("docs/art/room-kits.png", new Resvg(sheet, { font }).render().asPng());
console.log("wrote docs/art/room-kits.png", W, "x", H);
