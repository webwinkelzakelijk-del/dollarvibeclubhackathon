// Vestige: dust motes drifting in a warm light shaft, a page flipping in the open
// book, sound rings from the horn speaker, a flickering oil lamp and a story
// "now playing" on the lectern terminal.
import { C, MONO, SANS, onQuad, glow, rng } from "./_lib.mjs";

export default function overlay({ anchors: A }) {
  const defs = [];
  const parts = [];
  const P = (k) => [A[k].x, A[k].y];

  // --- light shaft + dust motes
  const [tx, ty] = P("beam_top"), [fx, fy] = P("beam_floor");
  defs.push(`<linearGradient id="veBeam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.signs}" stop-opacity=".22"/><stop offset="1" stop-color="${C.signs}" stop-opacity="0"/></linearGradient>`);
  parts.push(`<polygon class="beam" points="${tx - 26},${ty} ${tx + 26},${ty} ${fx + 60},${fy} ${fx - 30},${fy}" fill="url(#veBeam)"/>`);
  const rand = rng(7);
  for (let i = 0; i < 16; i++) {
    const t = rand();
    const x = tx + (fx - tx) * t + (rand() - 0.5) * 50;
    const y = ty + (fy - ty) * t;
    const d = (5 + rand() * 6).toFixed(1);
    const delay = (-rand() * 8).toFixed(1);
    parts.push(`<circle class="mote" style="animation-duration:${d}s;animation-delay:${delay}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.8 + rand() * 1.1).toFixed(1)}" fill="${C.outline}"/>`);
  }

  // --- oil lamp flicker
  const [lx, ly] = P("flame");
  const gl = glow(lx, ly, 40, "#FFC070", { opacity: 0.5, cls: "flicker" });
  defs.push(gl.defs);
  parts.push(gl.el);

  // --- horn speaker sound rings
  const [hx, hy] = P("horn");
  for (let i = 0; i < 3; i++)
    parts.push(`<g transform="translate(${hx} ${hy}) rotate(-20)"><path class="ring r${i}" d="M0 -10 Q8 0 0 10" fill="none" stroke="${C.signs}" stroke-width="2" stroke-linecap="round"/></g>`);

  // --- page flip (right page turns over the spine)
  const sp = P("book_spine"), rt = P("book_rtop"), rb = P("book_rbot"), rr = P("book_right");
  const mid = [(rt[0] + rb[0]) / 2, (rt[1] + rb[1]) / 2];
  const o = [sp[0] + rt[0] - mid[0], sp[1] + rt[1] - mid[1]]; // spine end
  const u = [rr[0] - sp[0], rr[1] - sp[1]]; // spine -> outer edge
  const v = [rb[0] - rt[0], rb[1] - rt[1]]; // along the spine
  const page = `<path d="M0 0 H1 V1 H0 Z" fill="#F6ECD0" stroke="${C.ink}" stroke-width="1" vector-effect="non-scaling-stroke"/>
    <path d="M.2 .2 H.8 M.2 .4 H.75 M.2 .6 H.8 M.2 .8 H.6" stroke="#B9A57E" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  parts.push(`<g transform="matrix(${u[0].toFixed(3)} ${u[1].toFixed(3)} ${v[0].toFixed(3)} ${v[1].toFixed(3)} ${o[0].toFixed(2)} ${o[1].toFixed(2)})"><g class="flip">${page}</g></g>`);

  // --- lectern terminal (local 66 x 50): now playing + audio bars
  const W = 66, H = 50;
  const bars = Array.from({ length: 12 }, (_, i) => `<rect class="bar" style="animation-delay:${(-i * 0.13).toFixed(2)}s" x="${6 + i * 4.6}" y="30" width="3" height="12" rx="1" fill="${C.screens}"/>`).join("");
  const scr = `<rect width="${W}" height="${H}" fill="#143A3A"/>
    <text x="6" y="11" font-family="${SANS}" font-size="6.5" font-weight="800" fill="${C.signs}">VESTIGE</text>
    <text x="6" y="20" font-family="${MONO}" font-size="5" fill="${C.outline}">myth · chapter I</text>
    <path d="M${W - 13} 5 l7 4.5 -7 4.5z" fill="${C.outline}"/>
    ${bars}
    <rect x="6" y="45" width="${W - 12}" height="2" fill="${C.outline}" opacity=".25"/>
    <rect class="prog" x="6" y="45" width="${W - 12}" height="2" fill="${C.signs}"/>`;
  parts.push(onQuad(A.lect_screen, W, H, scr, { id: "veScr" }));

  const css = `
.beam{animation:beam 7s ease-in-out infinite}
@keyframes beam{0%,100%{opacity:.8}50%{opacity:1}}
.mote{animation-name:mote;animation-timing-function:ease-in-out;animation-iteration-count:infinite}
@keyframes mote{0%{transform:translate(0,0);opacity:0}25%{opacity:.9}50%{transform:translate(6px,-10px);opacity:.6}75%{opacity:.9}100%{transform:translate(-4px,-20px);opacity:0}}
.flicker{animation:flicker 2.3s steps(6) infinite}
@keyframes flicker{0%{opacity:1}20%{opacity:.8}40%{opacity:.95}60%{opacity:.75}80%{opacity:1}100%{opacity:.85}}
.ring{transform-origin:left center;opacity:0;animation:ring 2.4s ease-out infinite}
.r1{animation-delay:.8s}.r2{animation-delay:1.6s}
@keyframes ring{0%{transform:translateX(0) scale(.6);opacity:.9}100%{transform:translateX(26px) scale(1.6);opacity:0}}
.flip{transform-origin:0 0;animation:flip 6s ease-in-out infinite}
@keyframes flip{0%,30%{transform:scaleX(1);opacity:1}55%{transform:scaleX(-1);opacity:1}70%,100%{transform:scaleX(-1);opacity:0}}
.bar{transform-origin:center bottom;animation:bar 1.1s ease-in-out infinite alternate}
@keyframes bar{0%{transform:scaleY(.25)}100%{transform:scaleY(1)}}
.prog{transform-origin:left center;animation:prog 12s linear infinite}
@keyframes prog{from{transform:scaleX(0)}to{transform:scaleX(1)}}`;
  return { css, defs: defs.join(""), body: parts.join("\n") };
}
