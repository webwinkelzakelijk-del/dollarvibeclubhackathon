// VITAL: a heart-rate line runs across the wall screen, the water glass ripples.
import { MONO, SANS, onQuad } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#22C55E";

export default function overlay(meta) {
  const A = meta.anchors;
  const W = 130, H = 75;
  const beat = (x0) => `L${x0 + 10} 48 L${x0 + 14} 48 L${x0 + 18} 28 L${x0 + 23} 62 L${x0 + 27} 44 L${x0 + 31} 48 L${x0 + 65} 48`;
  let d = "M0 48";
  for (let x = 0; x < W * 2; x += 65) d += " " + beat(x);
  const parts = [onQuad(A.hr, W, H, `<rect width="${W}" height="${H}" fill="#0E1A14"/>
    <text x="8" y="14" font-family="${SANS}" font-size="7" font-weight="700" letter-spacing="1" fill="${B}">HEART RATE</text>
    <text x="${W - 8}" y="16" text-anchor="end" font-family="${SANS}" font-size="12" font-weight="800" fill="#fff">128<tspan font-size="6" fill="#9FB0A6"> bpm</tspan></text>
    <g opacity=".15" stroke="#fff" stroke-width=".4">${[24, 36, 48, 60].map((y) => `<line x1="0" x2="${W}" y1="${y}" y2="${y}"/>`).join("")}</g>
    <g class="ecg"><path d="${d}" fill="none" stroke="${B}" stroke-width="1.8" stroke-linejoin="round"/></g>
    <rect x="${W - 34}" y="22" width="34" height="50" fill="url(#vtFade)"/>
    <g font-family="${SANS}" font-size="5.5" font-weight="700" fill="#9FB0A6"><text x="8" y="70">WATER 1.4 L</text><text x="52" y="70">MEALS 3</text></g>`, { id: "viHr" })];
  const w = A.water;
  for (let i = 0; i < 3; i++) parts.push(`<ellipse class="rip" style="animation-delay:${i * 0.8}s" cx="${w.x}" cy="${w.y}" rx="5" ry="2.5" fill="none" stroke="#E6FBFF" stroke-width=".9"/>`);
  parts.push(`<circle class="dropv" cx="${w.x}" cy="${w.y - 16}" r="1.3" fill="#BFF3FF"/>`);
  return pavilion(meta, "VITAL", { primary: B }, {
    defs: `<linearGradient id="vtFade" x1="0" x2="1"><stop offset="0" stop-color="#0E1A14" stop-opacity="0"/><stop offset="1" stop-color="#0E1A14"/></linearGradient>`,
    body: parts.join("\n"),
    css: `.ecg{animation:ecg 2.4s linear infinite}@keyframes ecg{from{transform:translateX(0)}to{transform:translateX(-65px)}}
.rip{transform-origin:center;opacity:0;animation:rip 2.4s ease-out infinite}@keyframes rip{0%{transform:scale(.2);opacity:.9}100%{transform:scale(1.15);opacity:0}}
.dropv{animation:dropv 2.4s ease-in infinite}@keyframes dropv{0%{transform:translateY(0);opacity:1}30%{transform:translateY(15px);opacity:1}31%,100%{opacity:0;transform:translateY(15px)}}`,
  });
}
