// CoLateral: cards slide across the shared canvas wall screen, a LIVE dot on the
// camera, tool graphs on the bench monitors.
import { C, SANS, MONO, onQuad } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#72C6BD";

export default function overlay(meta) {
  const A = meta.anchors;
  const W = 160, H = 85;
  const card = (x, y, c, t, cls) => `<g class="${cls}"><rect x="${x}" y="${y}" width="40" height="26" rx="3" fill="#fff" stroke="#D5DBE1"/>
    <rect x="${x}" y="${y}" width="40" height="6" rx="3" fill="${c}"/><text x="${x + 4}" y="${y + 15}" font-family="${SANS}" font-size="5.5" font-weight="700" fill="#10151D">${t}</text>
    <rect x="${x + 4}" y="${y + 19}" width="24" height="1.6" fill="#C9D1DA"/></g>`;
  const parts = [onQuad(A.canvas, W, H, `<rect width="${W}" height="${H}" fill="#F4F2EE"/>
    <g opacity=".5" fill="#C9D1DA">${Array.from({ length: 60 }, (_, i) => `<circle cx="${6 + (i % 15) * 10.5}" cy="${8 + Math.floor(i / 15) * 21}" r=".7"/>`).join("")}</g>
    <text x="7" y="11" font-family="${SANS}" font-size="6" font-weight="800" fill="#10151D">Shared canvas</text>
    <path d="M47 36 C60 36 62 52 76 52" fill="none" stroke="${B}" stroke-width="1.2" stroke-dasharray="3 2" class="wire"/>
    ${card(8, 22, B, "Prompt", "c1")}${card(76, 40, C.signs, "AI tool", "c2")}${card(112, 14, "#E2574C", "Share", "c3")}`, { id: "coCanvas" })];
  const graph = (o) => `<rect width="44" height="26" fill="#123E3A"/><polyline class="gr" points="0,20 6,16 12,18 18,9 24,13 30,6 36,10 44,4" fill="none" stroke="${o}" stroke-width="1.4"/>`;
  parts.push(onQuad(A.monA, 44, 26, graph(B), { id: "coA" }));
  parts.push(onQuad(A.monB, 44, 26, graph(C.signs), { id: "coB" }));
  const l = A.live_dot;
  parts.push(`<g transform="translate(${l.x} ${l.y})"><rect x="-13" y="-17" width="26" height="9" rx="4.5" fill="#E2574C"/><text x="1.5" y="-10.6" text-anchor="middle" font-family="${SANS}" font-size="5.5" font-weight="800" fill="#fff">LIVE</text><circle class="liv" cx="-8.5" cy="-12.5" r="1.6" fill="#fff"/><circle class="liv" r="2.6" fill="#E2574C" stroke="#fff" stroke-width=".7"/></g>`);
  return pavilion(meta, "CoLateral", { primary: B, accent: "#F2C06B" }, {
    body: parts.join("\n"),
    css: `.c1{animation:c1 8s ease-in-out infinite}@keyframes c1{0%,100%{transform:translate(0,0)}40%,60%{transform:translate(18px,20px)}}
.c2{animation:c2 8s ease-in-out infinite}@keyframes c2{0%,100%{transform:translate(0,0)}40%,60%{transform:translate(-14px,-18px)}}
.c3{animation:c3 8s ease-in-out infinite}@keyframes c3{0%,100%{transform:translate(0,0)}40%,60%{transform:translate(-6px,30px)}}
.wire{animation:wire 1s linear infinite}@keyframes wire{to{stroke-dashoffset:-5}}
.liv{animation:liv 1.3s steps(1) infinite}@keyframes liv{0%,60%{opacity:1}61%,100%{opacity:.2}}
.gr{stroke-dasharray:60;animation:gr 3s ease-in-out infinite}@keyframes gr{0%{stroke-dashoffset:60}60%,100%{stroke-dashoffset:0}}`,
  });
}
