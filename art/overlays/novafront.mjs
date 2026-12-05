// NovaFront: booking calendar slots tick in one by one, portfolio slides cycle on
// the display, the easel shows a portfolio piece.
import { SANS, onQuad } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#7C5CFF";

export default function overlay(meta) {
  const A = meta.anchors;
  const W = 145, H = 82;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  let cells = "";
  let k = 0;
  const booked = [[0, 1], [1, 0], [1, 2], [2, 1], [3, 0], [3, 2], [4, 1], [2, 2]];
  days.forEach((d, i) => {
    const x = 8 + i * 27.4;
    cells += `<text x="${x + 12}" y="22" text-anchor="middle" font-family="${SANS}" font-size="5.5" font-weight="700" fill="#6B6290">${d}</text>`;
    for (let r = 0; r < 3; r++) cells += `<rect x="${x}" y="${27 + r * 17}" width="24" height="14" rx="2.5" fill="#EAE6FF"/>`;
  });
  booked.forEach(([c, r]) => {
    const x = 8 + c * 27.4, y = 27 + r * 17;
    cells += `<g class="slot" style="animation-delay:${(k++ * 0.9).toFixed(1)}s"><rect x="${x}" y="${y}" width="24" height="14" rx="2.5" fill="${B}"/><path d="M${x + 8} ${y + 7} l3 3 l6 -6" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></g>`;
  });
  const parts = [onQuad(A.calendar, W, H, `<rect width="${W}" height="${H}" fill="#F5F3FF"/>
    <text x="8" y="12" font-family="${SANS}" font-size="7" font-weight="800" fill="#2A2156">Bookings</text>${cells}`, { id: "nfCal" })];
  const slide = (c1, c2) => `<rect width="72" height="40" fill="${c1}"/><circle cx="52" cy="14" r="8" fill="${c2}"/><path d="M0 40 L24 20 L44 40Z" fill="${c2}" opacity=".7"/>`;
  parts.push(onQuad(A.display, 72, 40, `<g class="s1">${slide("#2A2156", "#E98AA8")}</g><g class="s2">${slide("#1F3A5A", "#F2C06B")}</g>`, { id: "nfDisp" }));
  parts.push(onQuad(A.portfolio, 76, 56, `<rect width="76" height="56" fill="#F4F1E9"/><rect x="6" y="6" width="64" height="44" fill="#EDE8FF"/>
    <circle cx="26" cy="24" r="10" fill="${B}" opacity=".85"/><rect x="40" y="16" width="24" height="5" rx="2" fill="#2A2156"/><rect x="40" y="25" width="18" height="4" rx="2" fill="#B8AEE6"/>`, { id: "nfPort" }));
  return pavilion(meta, "NovaFront", { primary: B, accent: "#F5F3FF" }, {
    body: parts.join("\n"),
    css: `.slot{opacity:0;animation:slot 9s ease-out infinite}
@keyframes slot{0%{opacity:0;transform:scale(.6)}6%{opacity:1;transform:scale(1)}85%{opacity:1}95%,100%{opacity:0}}
.slot{transform-origin:center}
.s2{animation:s2 8s ease-in-out infinite}@keyframes s2{0%,45%{opacity:0}55%,95%{opacity:1}100%{opacity:0}}`,
  });
}
