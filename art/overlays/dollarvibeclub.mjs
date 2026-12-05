// DollarVibeClub: string lights twinkle between the posts, the community board
// cycles launches and events.
import { C, SANS, onQuad, glow } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#F2C06B";

export default function overlay(meta) {
  const A = meta.anchors;
  const P = (k) => [A[k].x, A[k].y];
  const corner = P("corner");
  const parts = [];
  const strings = [[corner, P("post0")], [corner, P("post1")], [P("post0"), P("post2")], [P("post1"), P("post2")]];
  let n = 0;
  for (const [a, b] of strings) {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + 22;
    parts.push(`<path d="M${a[0]} ${a[1]} Q${mx} ${my + 22} ${b[0]} ${b[1]}" fill="none" stroke="#2A2E36" stroke-width="1"/>`);
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0];
      const y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * (my + 22) + t * t * b[1];
      parts.push(`<circle class="bulb b${n++ % 3}" cx="${x.toFixed(1)}" cy="${(y + 2).toFixed(1)}" r="2.3" fill="#FFE3A3"/><circle class="halo b${n % 3}" cx="${x.toFixed(1)}" cy="${(y + 2).toFixed(1)}" r="6" fill="url(#dvBulb)"/>`);
    }
  }
  const items = [["Buildathon", "tonight 20:00"], ["New neighbor", "moved in"], ["Launch day", "share yours"]];
  parts.push(onQuad(A.board, 110, 70, `<rect width="110" height="70" fill="#1C2430"/>
    <text x="8" y="13" font-family="${SANS}" font-size="6.5" font-weight="800" letter-spacing=".8" fill="${B}">COMMUNITY</text>
    ${items.map(([t, s], i) => `<g class="it i${i}"><rect x="8" y="${19 + i * 16}" width="94" height="13" rx="3" fill="#263142"/><circle cx="15" cy="${25.5 + i * 16}" r="3" fill="${[B, C.screens, "#E98AA8"][i]}"/>
      <text x="22" y="${24.5 + i * 16}" font-family="${SANS}" font-size="5.5" font-weight="700" fill="#fff">${t}</text><text x="22" y="${30 + i * 16}" font-family="${SANS}" font-size="4.3" fill="#9AA6B5">${s}</text></g>`).join("")}`, { id: "dvBoard" }));
  return pavilion(meta, "DollarVibeClub", { primary: B, accent: "#10151D" }, {
    defs: `<radialGradient id="dvBulb"><stop offset="0" stop-color="#FFD98A" stop-opacity=".7"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>`,
    body: parts.join("\n"),
    css: `.bulb,.halo{animation:tw 2.4s ease-in-out infinite}.b1{animation-delay:-.8s}.b2{animation-delay:-1.6s}
@keyframes tw{0%,100%{opacity:1}50%{opacity:.35}}
.it{animation:it 9s ease-in-out infinite}.i1{animation-delay:3s}.i2{animation-delay:6s}
@keyframes it{0%,25%,100%{transform:translateX(0)}8%{transform:translateX(3px)}}`,
  });
}
