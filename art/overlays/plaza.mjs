// Tribe Center plaza: the golden arch glows and sparkles, the fountain ripples and
// sprays, lamps breathe, the sign shimmers and notes on the board take turns.
import { C, SANS, onQuad, glow, rng } from "./_lib.mjs";

export default function overlay({ anchors: A }) {
  const defs = [];
  const back = [];
  const parts = [];
  const P = (k) => [A[k].x, A[k].y];

  // --- arch glow (drawn first so props stay readable)
  const [ax, ay] = P("arch_center");
  const g = glow(ax, ay, 250, "#FFD27A", { ry: 230, opacity: 0.42, cls: "archGlow" });
  defs.push(g.defs);
  parts.push(g.el);
  const g2 = glow(ax, ay + 40, 120, "#FFE7B0", { ry: 150, opacity: 0.35, cls: "archCore" });
  defs.push(g2.defs);
  parts.push(g2.el);

  // sparkles along the arch curve (quadratic through feet and crown)
  const [lx, ly] = P("arch_left"), [rx, ry] = P("arch_right"), [tx, ty] = P("arch_top");
  const cx = 2 * tx - (lx + rx) / 2, cy = 2 * ty - (ly + ry) / 2;
  const rand = rng(11);
  for (let i = 0; i < 14; i++) {
    const t = (i + 0.5) / 14;
    const x = (1 - t) ** 2 * lx + 2 * (1 - t) * t * cx + t ** 2 * rx + (rand() - 0.5) * 30;
    const y = (1 - t) ** 2 * ly + 2 * (1 - t) * t * cy + t ** 2 * ry + (rand() - 0.5) * 20 - 10;
    const s = (3 + rand() * 4).toFixed(1);
    parts.push(`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path class="spark" style="animation-delay:${(-rand() * 3).toFixed(2)}s" d="M0 -${s} L${s / 4} 0 L0 ${s} L-${s / 4} 0Z M-${s} 0 L0 ${s / 4} L${s} 0 L0 -${s / 4}Z" fill="#FFF3D1"/></g>`);
  }

  // --- fountain: ripples on the basin + spray
  const [wx, wy] = P("fountain_water");
  const [w0x, w0y] = P("water_0");
  const k = Math.hypot(w0x - wx, 2 * (w0y - wy)); // projected radius of the basin
  for (let i = 0; i < 3; i++)
    parts.push(`<ellipse class="ripple" style="animation-delay:${i}s" cx="${wx}" cy="${wy}" rx="${(k * 0.9).toFixed(1)}" ry="${(k * 0.45).toFixed(1)}" fill="none" stroke="#E6FFFB" stroke-width="2"/>`);
  const [fx, fy] = P("fountain_top");
  for (let i = 0; i < 10; i++) {
    const dx = ((i % 5) - 2) * 9 + (i > 4 ? 4 : -4);
    parts.push(`<g transform="translate(${fx} ${fy})"><circle class="drop" style="--dx:${dx}px;animation-delay:${(i * 0.17).toFixed(2)}s" r="2.4" fill="#BFF3EE"/></g>`);
  }

  // --- lamps
  for (let i = 0; i < 6; i++) {
    if (!A[`lamp${i}`]) continue;
    const [x, y] = P(`lamp${i}`);
    const lg = glow(x, y, 46, "#FFD27A", { opacity: 0.55, cls: `lamp l${i % 3}` });
    defs.push(lg.defs);
    parts.push(lg.el);
  }

  // --- Tribe Center sign (local 200 x 52)
  defs.push(`<linearGradient id="tcShine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  const sign = `<rect width="200" height="52" rx="6" fill="#1C2430"/>
    <rect x="3" y="3" width="194" height="46" rx="5" fill="none" stroke="${C.signs}" stroke-width="2" opacity=".8"/>
    <text x="100" y="35" text-anchor="middle" font-family="${SANS}" font-weight="800" font-size="27" fill="${C.signs}">Tribe Center</text>
    <rect class="shine" x="-60" y="0" width="50" height="52" fill="url(#tcShine)"/>`;
  parts.push(onQuad(A.sign, 200, 52, sign, { id: "tcSign" }));

  // --- notice board (local 130 x 85): three notes take turns
  const notes = [
    { x: 8, y: 8, w: 52, h: 32, c: C.outline, t: ["Buildathon", "tonight"] },
    { x: 68, y: 10, w: 54, h: 30, c: C.signs, t: ["New", "neighbor!"] },
    { x: 18, y: 46, w: 60, h: 32, c: C.screens, t: ["Meet the", "owners"] },
    { x: 86, y: 48, w: 36, h: 30, c: "#E98AA8", t: ["$10", "vibes"] },
  ];
  const board = `<rect width="130" height="85" fill="#2E3846"/>` + notes.map((n, i) => `<g class="note n${i}">
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="2" fill="${n.c}"/>
      <circle cx="${n.x + n.w / 2}" cy="${n.y + 3}" r="2.2" fill="${C.red}"/>
      ${n.t.map((s, j) => `<text x="${n.x + 4}" y="${n.y + 14 + j * 9}" font-family="${SANS}" font-weight="700" font-size="7.5" fill="${C.ink}">${s}</text>`).join("")}</g>`).join("");
  parts.push(onQuad(A.notice, 130, 85, board, { id: "tcBoard" }));

  const css = `
.archGlow{animation:archGlow 5s ease-in-out infinite}
@keyframes archGlow{0%,100%{opacity:.7}50%{opacity:1}}
.archCore{animation:archGlow 5s ease-in-out infinite reverse}
.spark{transform-origin:center;opacity:0;animation:spark 3s ease-in-out infinite}
@keyframes spark{0%,100%{opacity:0;transform:scale(.3)}50%{opacity:1;transform:scale(1)}}
.ripple{transform-origin:center;opacity:0;animation:ripple 3s ease-out infinite}
@keyframes ripple{0%{transform:scale(.25);opacity:.9}100%{transform:scale(1);opacity:0}}
.drop{opacity:0;animation:drop 1.7s cubic-bezier(.3,.6,.6,1) infinite}
@keyframes drop{0%{transform:translate(0,0);opacity:0}10%{opacity:1}45%{transform:translate(calc(var(--dx)*.6),-26px)}100%{transform:translate(var(--dx),22px);opacity:0}}
.lamp{animation:lamp 4s ease-in-out infinite}
.l1{animation-delay:-1.3s}.l2{animation-delay:-2.6s}
@keyframes lamp{0%,100%{opacity:.75}50%{opacity:1}}
.shine{animation:shine 5s ease-in-out infinite}
@keyframes shine{0%,60%{transform:translateX(0)}100%{transform:translateX(320px)}}
.note{animation:note 8s ease-in-out infinite}
.n1{animation-delay:2s}.n2{animation-delay:4s}.n3{animation-delay:6s}
@keyframes note{0%,20%,100%{transform:translateY(0)}8%{transform:translateY(-3px)}}`;
  return { css, defs: defs.join(""), back: back.join(""), body: parts.join("\n") };
}
