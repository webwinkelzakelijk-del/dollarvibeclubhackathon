// TOMMYYIPXYZ studio: ON AIR pulse, a signal running across the big screen with a
// breathing play button, REC dot on the camera, a build log on the desk screen.
import { C, MONO, SANS, onQuad, glow } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";

const BRAND = { primary: "#E5322D", accent: "#FFFFFF" };

export default function overlay(meta) {
  const A = meta.anchors;
  const defs = [];
  const back = [];
  const parts = [];

  for (const [k, r, c, o] of [["ring", 44, "#FFF1DC", 0.4], ["softbox", 40, "#FFF4E2", 0.35]]) {
    if (!A[k]) continue;
    const g = glow(A[k].x, A[k].y, r, c, { opacity: o, cls: "breathe" });
    defs.push(g.defs);
    back.push(g.el);
  }

  // big screen (local 190 x 102)
  const W = 190, H = 102;
  const wave = Array.from({ length: 49 }, (_, i) => {
    const x = i * 8;
    const y = 80 + Math.sin((2 * Math.PI * 2 * x) / W) * 6 + Math.sin((2 * Math.PI * 5 * x) / W) * 2.5;
    return `${x},${y.toFixed(1)}`;
  }).join(" ");
  parts.push(onQuad(A.big_screen, W, H, `
    <rect width="${W}" height="${H}" fill="#151925"/>
    <rect width="${W}" height="${H}" fill="url(#tyVig)"/>
    <rect x="7" y="7" width="34" height="12" rx="2.5" fill="${C.red}"/>
    <circle class="blink" cx="13" cy="13" r="2.4" fill="#fff"/>
    <text x="18" y="16.6" font-family="${SANS}" font-weight="800" font-size="8" fill="#fff">LIVE</text>
    <text x="${W - 7}" y="16.5" text-anchor="end" font-family="${SANS}" font-weight="700" font-size="7" fill="#C9D1DA">TOMMYYIPXYZ</text>
    <g class="pulse"><rect x="${W / 2 - 22}" y="30" width="44" height="31" rx="9" fill="${C.red}"/><path d="M${W / 2 - 6} 37.5 L${W / 2 + 9} 45.5 L${W / 2 - 6} 53.5 Z" fill="#fff"/></g>
    <g class="signal"><polyline points="${wave}" fill="none" stroke="${C.signs}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></g>
    <rect x="7" y="${H - 8}" width="${W - 14}" height="2.5" rx="1.2" fill="#fff" opacity=".2"/>
    <rect class="progress" x="7" y="${H - 8}" width="${W - 14}" height="2.5" rx="1.2" fill="${C.red}"/>`, { id: "tyBig" }));
  defs.push(`<radialGradient id="tyVig" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#2A3350" stop-opacity=".9"/><stop offset="1" stop-color="#151925" stop-opacity="0"/></radialGradient>`);

  // ON AIR lightbox (local 88 x 27)
  const oa = A.onair;
  const ocx = oa.o[0] + (oa.u[0] + oa.v[0]) / 2, ocy = oa.o[1] + (oa.u[1] + oa.v[1]) / 2;
  const g2 = glow(ocx, ocy, 64, C.red, { ry: 42, opacity: 0.55, cls: "onairGlow" });
  defs.push(g2.defs);
  parts.push(g2.el);
  parts.push(onQuad(oa, 88, 27, `
    <rect width="88" height="27" fill="#5A1418"/>
    <rect class="onair" width="88" height="27" fill="#E8453C"/>
    <rect x="3.5" y="3.5" width="81" height="20" rx="4" fill="none" stroke="#FFE2C4" stroke-width="1.6"/>
    <text x="44" y="19.4" text-anchor="middle" font-family="${SANS}" font-weight="900" font-size="14" letter-spacing="1.4" fill="#FFF3E2">ON AIR</text>`, { id: "tyOnAir" }));

  // desk screen: build log (local 56 x 32)
  const lines = [["> prompt", C.signs], ["build app", "#fff"], ["✓ deploy", C.screens], ["fix bug", "#fff"], ["> prompt", C.signs], ["ship it", "#fff"], ["✓ live", C.screens], ["edit vid", "#fff"]];
  const txt = (o) => lines.map(([t, c], i) => `<text x="4" y="${o + i * 7.5}" font-family="${MONO}" font-size="5.6" font-weight="700" fill="${c}">${t}</text>`).join("");
  parts.push(onQuad(A.pc_screen, 56, 32, `<rect width="56" height="32" fill="#141B2B"/><g class="scroll">${txt(8)}${txt(68)}</g>`, { id: "tyPc" }));

  // REC dot
  const rec = A.rec_dot;
  parts.push(`<g transform="translate(${rec.x} ${rec.y})"><circle class="recHalo" r="6" fill="${C.red}" opacity=".35"/><circle class="blink" r="2.8" fill="${C.red}" stroke="#fff" stroke-width=".8"/></g>`);

  return pavilion(meta, "TOMMYYIPXYZ", BRAND, {
    defs: defs.join(""),
    back: back.join(""),
    body: parts.join("\n"),
    css: `
.breathe{animation:breathe 5s ease-in-out infinite}
@keyframes breathe{0%,100%{opacity:.75}50%{opacity:1}}
.blink{animation:blink 1.4s steps(1) infinite}
@keyframes blink{0%,60%{opacity:1}61%,100%{opacity:.2}}
.recHalo{transform-origin:center;animation:halo 1.4s ease-out infinite}
@keyframes halo{0%{transform:scale(.6);opacity:.6}100%{transform:scale(1.8);opacity:0}}
.onair{animation:onair 2.8s ease-in-out infinite}
@keyframes onair{0%,100%{opacity:1}50%{opacity:.6}}
.onairGlow{animation:onairGlow 2.8s ease-in-out infinite}
@keyframes onairGlow{0%,100%{opacity:1}50%{opacity:.4}}
.pulse{transform-origin:center;animation:pulse 2.8s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.signal{animation:signal 3.2s linear infinite}
@keyframes signal{from{transform:translateX(0)}to{transform:translateX(-190px)}}
.progress{transform-origin:left center;animation:progress 10s linear infinite}
@keyframes progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.scroll{animation:scroll 7s steps(8) infinite}
@keyframes scroll{from{transform:translateY(0)}to{transform:translateY(-60px)}}`,
  });
}
