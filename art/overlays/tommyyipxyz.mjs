// TOMMYYIPXYZ livestream studio: pulsing ON AIR sign, a signal running across the
// big screen, a breathing play button, REC dot on the camera, chat scrolling on the
// desk computer, ring-light glow and hearts floating up from the stream.
import { C, MONO, SANS, onQuad, glow } from "./_lib.mjs";

export default function overlay({ anchors: A }) {
  const defs = [];
  const parts = [];

  // --- ring light + screen spill glows (behind everything else)
  const ring = A.ring;
  const g1 = glow(ring.x, ring.y, 46, C.outline, { opacity: 0.32, cls: "breathe" });
  defs.push(g1.defs);
  parts.push(g1.el);

  // --- big screen (local 216 x 131)
  const W = 216, H = 126;
  const wave = Array.from({ length: 55 }, (_, i) => {
    const x = i * 8;
    const y = 100 + Math.sin((2 * Math.PI * 2 * x) / 216) * 7 + Math.sin((2 * Math.PI * 5 * x) / 216) * 3;
    return `${x},${y.toFixed(1)}`;
  }).join(" ");
  const big = `
    <defs><linearGradient id="tyBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2E46A0"/><stop offset="1" stop-color="#1B2A66"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#tyBg)"/>
    <g opacity=".18" stroke="${C.screens}" stroke-width=".6">${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${i * 11 + 4}" x2="${W}" y2="${i * 11 + 4}"/>`).join("")}</g>
    <g class="sweep"><rect x="-40" y="0" width="40" height="${H}" fill="${C.screens}" opacity=".10"/></g>
    <rect x="8" y="8" width="38" height="14" rx="3" fill="${C.red}"/>
    <circle class="blink" cx="15" cy="15" r="3" fill="${C.outline}"/>
    <text x="21" y="19" font-family="${SANS}" font-weight="800" font-size="9" fill="${C.outline}">LIVE</text>
    <text x="${W - 8}" y="19" text-anchor="end" font-family="${MONO}" font-weight="700" font-size="8" fill="${C.screens}">TOMMYYIPXYZ</text>
    <g class="pulse"><circle cx="${W / 2}" cy="58" r="24" fill="${C.red}"/><path d="M${W / 2 - 7} 46 L${W / 2 + 12} 58 L${W / 2 - 7} 70 Z" fill="${C.outline}"/></g>
    <circle class="ripple" cx="${W / 2}" cy="58" r="24" fill="none" stroke="${C.red}" stroke-width="2"/>
    <g class="signal"><polyline points="${wave}" fill="none" stroke="${C.signs}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></g>
    <rect x="8" y="${H - 9}" width="${W - 16}" height="3" rx="1.5" fill="${C.outline}" opacity=".25"/>
    <rect class="progress" x="8" y="${H - 9}" width="${W - 16}" height="3" rx="1.5" fill="${C.red}"/>`;
  parts.push(onQuad(A.big_screen, W, H, big, { id: "tyBig" }));

  // floating hearts from the screen's lower-right corner
  const [hx, hy] = [A.big_screen.o[0] + A.big_screen.u[0] * 0.86 + A.big_screen.v[0] * 0.8, A.big_screen.o[1] + A.big_screen.u[1] * 0.86 + A.big_screen.v[1] * 0.8];
  const heart = (c) => `<path d="M0 3 C0 -1 5 -1 5 2.5 C5 -1 10 -1 10 3 C10 7 5 9 5 11 C5 9 0 7 0 3Z" fill="${c}" stroke="${C.ink}" stroke-width=".8"/>`;
  [C.red, C.pink, C.signs].forEach((c, i) => {
    parts.push(`<g transform="translate(${(hx + i * 7 - 7).toFixed(1)} ${hy.toFixed(1)})"><g class="heart h${i}">${heart(c)}</g></g>`);
  });

  // --- ON AIR light box (local 82 x 24)
  const onair = `
    <rect width="92" height="32" fill="#5A1418"/>
    <rect class="onair" width="92" height="32" fill="#E2453C"/>
    <rect x="4" y="4" width="84" height="24" rx="5" fill="none" stroke="#FFE2C4" stroke-width="2"/>
    <text x="46" y="23" text-anchor="middle" font-family="${SANS}" font-weight="900" font-size="17" letter-spacing="1.5" fill="#FFF3E2">ON AIR</text>`;
  const oa = A.onair;
  const cx = oa.o[0] + (oa.u[0] + oa.v[0]) / 2, cy = oa.o[1] + (oa.u[1] + oa.v[1]) / 2;
  const g2 = glow(cx, cy, 70, C.red, { ry: 46, opacity: 0.55, cls: "onairGlow" });
  defs.push(g2.defs);
  parts.push(g2.el);
  parts.push(onQuad(oa, 92, 32, onair, { id: "tyOnAir" }));

  // --- desk computer: chat / build log scrolling (local 56 x 34)
  const lines = [
    ["> prompt", C.signs], ["build app", C.outline], ["✓ deploy", C.screens], ["fix bug #2", C.outline],
    ["> prompt", C.signs], ["ship it", C.outline], ["✓ live", C.screens], ["build app", C.outline],
  ];
  const txt = (o) => lines.map(([t, c], i) => `<text x="4" y="${o + i * 8}" font-family="${MONO}" font-size="6" font-weight="700" fill="${c}">${t}</text>`).join("");
  const pc = `<rect width="58" height="36" fill="#0E2A31"/><g class="scroll">${txt(8)}${txt(72)}</g>
    <rect class="caret" x="4" y="27" width="4" height="5" fill="${C.screens}"/>`;
  parts.push(onQuad(A.pc_screen, 58, 36, pc, { id: "tyPc" }));
  const pcA = A.pc_screen;
  const g3 = glow(pcA.o[0] + (pcA.u[0] + pcA.v[0]) / 2, pcA.o[1] + (pcA.u[1] + pcA.v[1]) / 2, 34, C.screens, { opacity: 0.25, cls: "breathe" });
  defs.push(g3.defs);
  parts.unshift(g3.el);

  // --- track spotlights + lantern
  for (const k of ["spot0", "spot1", "spot2", "lantern"]) {
    if (!A[k]) continue;
    const gg = glow(A[k].x, A[k].y + (k === "lantern" ? 0 : 6), k === "lantern" ? 30 : 22, "#FFD27A", { opacity: 0.6, cls: "breathe" });
    defs.push(gg.defs);
    parts.push(gg.el);
  }

  // --- REC dot on the camera
  const rec = A.rec_dot;
  parts.push(`<g transform="translate(${rec.x} ${rec.y})"><circle class="recHalo" r="7" fill="${C.red}" opacity=".35"/><circle class="blink" r="3.4" fill="${C.red}" stroke="${C.ink}" stroke-width="1"/></g>`);

  const css = `
.breathe{animation:breathe 4s ease-in-out infinite}
@keyframes breathe{0%,100%{opacity:.75}50%{opacity:1}}
.blink{animation:blink 1.2s steps(1) infinite}
@keyframes blink{0%,60%{opacity:1}61%,100%{opacity:.15}}
.recHalo{transform-origin:center;animation:halo 1.2s ease-out infinite}
@keyframes halo{0%{transform:scale(.6);opacity:.6}100%{transform:scale(1.8);opacity:0}}
.onair{animation:onair 2.4s ease-in-out infinite}
@keyframes onair{0%,100%{opacity:1}50%{opacity:.55}}
.onairGlow{animation:onairGlow 2.4s ease-in-out infinite}
@keyframes onairGlow{0%,100%{opacity:1}50%{opacity:.35}}
.pulse{transform-origin:center;animation:pulse 2.4s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
.ripple{transform-origin:center;animation:ripple 2.4s ease-out infinite}
@keyframes ripple{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}
.signal{animation:signal 3s linear infinite}
@keyframes signal{from{transform:translateX(0)}to{transform:translateX(-216px)}}
.sweep{animation:sweep 5s linear infinite}
@keyframes sweep{from{transform:translateX(0)}to{transform:translateX(300px)}}
.progress{transform-origin:left center;animation:progress 9s linear infinite}
@keyframes progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.scroll{animation:scroll 6s steps(8) infinite}
@keyframes scroll{from{transform:translateY(0)}to{transform:translateY(-64px)}}
.caret{animation:blink 1s steps(1) infinite}
.heart{opacity:0;animation:heart 4.5s ease-out infinite}
.h1{animation-delay:1.5s}.h2{animation-delay:3s}
@keyframes heart{0%{transform:translate(0,0) scale(.6);opacity:0}15%{opacity:1}100%{transform:translate(-10px,-60px) scale(1.1);opacity:0}}`;
  return { css, defs: defs.join(""), body: parts.join("\n") };
}
