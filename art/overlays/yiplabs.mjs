// YipLabs.be: code lines scroll on the laptop, the site preview builds on the wall
// screen, wireframes pinned on the board.
import { C, SANS, MONO, onQuad, esc } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#2563EB";

export default function overlay(meta) {
  const A = meta.anchors;
  const code = [["<header>", "#9ED8FF"], ["  logo W", "#fff"], ["  <nav/>", "#9ED8FF"], ["<main>", "#9ED8FF"], ["  hero()", C.signs], ["  cta()", C.signs], ["</main>", "#9ED8FF"], ["wp.save", "#7EE2A8"]];
  const lines = (o) => code.map(([t, c], i) => `<text x="4" y="${o + i * 6.4}" font-family="${MONO}" font-size="4.8" font-weight="700" fill="${c}">${esc(t)}</text>`).join("");
  const parts = [onQuad(A.laptop, 56, 34, `<rect width="56" height="34" fill="#0F1E3D"/>
    <rect x="38" y="4" width="14" height="14" rx="3" fill="${B}"/><text x="45" y="14.5" text-anchor="middle" font-family="${SANS}" font-size="10" font-weight="900" fill="#fff">W</text>
    <g class="code">${lines(8)}${lines(59.2)}</g>`, { id: "ylLap" })];
  parts.push(onQuad(A.site, 140, 80, `<rect width="140" height="80" fill="#F7F9FF"/>
    <rect width="140" height="12" fill="#0F1E3D"/><rect x="6" y="3" width="6" height="6" rx="1.5" fill="${B}"/><text x="15" y="8.6" font-family="${SANS}" font-size="5" font-weight="800" fill="#fff">YipLabs.be</text>
    <g class="blk k1"><rect x="8" y="18" width="70" height="8" rx="2" fill="#0F1E3D"/><rect x="8" y="30" width="54" height="4" rx="2" fill="#9DB3E6"/></g>
    <g class="blk k2"><rect x="8" y="40" width="30" height="9" rx="4.5" fill="${B}"/></g>
    <g class="blk k3"><rect x="86" y="18" width="46" height="34" rx="3" fill="#DBEAFE"/><path d="M92 46 L104 32 L114 42 L120 36 L128 46Z" fill="#93B4F5"/></g>
    <g class="blk k4">${[0, 1, 2].map((i) => `<rect x="${8 + i * 42}" y="58" width="38" height="16" rx="3" fill="#EEF2FB"/>`).join("")}</g>`, { id: "ylSite" }));
  const wf = (x, y, w, h) => `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" fill="#fff" stroke="#9DB3E6" stroke-width=".8"/><rect x="3" y="3" width="${w - 6}" height="5" fill="#DBEAFE"/>
    <path d="M3 ${h - 4} L${w - 3} 11 M3 11 L${w - 3} ${h - 4}" stroke="#DBEAFE" stroke-width=".7"/><rect x="${w - 7}" y="-3" width="4" height="4" rx="2" fill="#E2574C"/></g>`;
  parts.push(onQuad(A.wireframes, 150, 95, `${wf(8, 10, 40, 34)}${wf(56, 8, 40, 34)}${wf(104, 12, 38, 30)}${wf(14, 52, 56, 34)}<g class="hl">${wf(80, 52, 56, 34)}</g>`, { id: "ylWf" }));
  return pavilion(meta, "YipLabs.be", { primary: B, accent: "#DBEAFE" }, {
    body: parts.join("\n"),
    css: `.code{animation:code 6s steps(8) infinite}@keyframes code{from{transform:translateY(0)}to{transform:translateY(-51.2px)}}
.blk{opacity:0;animation:blk 8s ease-out infinite}.k2{animation-delay:.8s}.k3{animation-delay:1.6s}.k4{animation-delay:2.4s}
@keyframes blk{0%{opacity:0;transform:translateY(3px)}8%,85%{opacity:1;transform:none}95%,100%{opacity:0}}
.hl{animation:hl 4s ease-in-out infinite}@keyframes hl{0%,100%{opacity:1}50%{opacity:.55}}`,
  });
}
