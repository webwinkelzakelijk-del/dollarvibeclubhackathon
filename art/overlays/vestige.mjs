// Vestige: dust motes in a warm light shaft, a page turning in the open book,
// sound rings from the horn speaker, "now playing" on the story screen.
import { C, MONO, SANS, onQuad, rng } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";

export default function overlay(meta) {
  const A = meta.anchors;
  const P = (k) => [A[k].x, A[k].y];
  const parts = [];
  const [tx, ty] = P("beam_top"), [fx, fy] = P("beam_floor");
  const back = [`<polygon class="beam" points="${tx - 22},${ty} ${tx + 22},${ty} ${fx + 55},${fy} ${fx - 30},${fy}" fill="url(#veBeam)"/>`];
  const rand = rng(7);
  for (let i = 0; i < 16; i++) {
    const t = rand();
    const x = tx + (fx - tx) * t + (rand() - 0.5) * 44, y = ty + (fy - ty) * t;
    back.push(`<circle class="mote" style="animation-duration:${(5 + rand() * 6).toFixed(1)}s;animation-delay:${(-rand() * 8).toFixed(1)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.7 + rand()).toFixed(1)}" fill="#FFF3D6"/>`);
  }
  const [hx, hy] = P("horn");
  for (let i = 0; i < 3; i++)
    parts.push(`<g transform="translate(${hx} ${hy}) rotate(-25)"><path class="ring r${i}" d="M0 -9 Q7 0 0 9" fill="none" stroke="#C9A04E" stroke-width="1.8" stroke-linecap="round"/></g>`);
  // page flip
  const sp = P("book_spine"), rt = P("book_rtop"), rb = P("book_rbot"), rr = P("book_right");
  const mid = [(rt[0] + rb[0]) / 2, (rt[1] + rb[1]) / 2];
  const o = [sp[0] + rt[0] - mid[0], sp[1] + rt[1] - mid[1]];
  const u = [rr[0] - sp[0], rr[1] - sp[1]], v = [rb[0] - rt[0], rb[1] - rt[1]];
  parts.push(`<g transform="matrix(${u.map((n) => n.toFixed(3)).join(" ")} ${v.map((n) => n.toFixed(3)).join(" ")} ${o[0].toFixed(2)} ${o[1].toFixed(2)})"><g class="flip">
    <path d="M0 0 H1 V1 H0 Z" fill="#F6ECD0" stroke="#8C6A43" stroke-width=".8" vector-effect="non-scaling-stroke"/>
    <path d="M.2 .2 H.8 M.2 .4 H.75 M.2 .6 H.8 M.2 .8 H.6" stroke="#B9A57E" stroke-width=".8" vector-effect="non-scaling-stroke"/></g></g>`);
  // story screen (90 x 55)
  const bars = Array.from({ length: 14 }, (_, i) => `<rect class="bar" style="animation-delay:${(-i * 0.13).toFixed(2)}s" x="${8 + i * 5.4}" y="32" width="3.4" height="13" rx="1" fill="#E9DCC3"/>`).join("");
  parts.push(onQuad(A.story, 90, 55, `<rect width="90" height="55" fill="#2A2218"/>
    <text x="8" y="13" font-family="${SANS}" font-size="6" font-weight="700" letter-spacing="1" fill="#C9A04E">NOW PLAYING</text>
    <text x="8" y="24" font-family="${SANS}" font-size="7.5" font-weight="700" fill="#F4F1E9">Myths, retold</text>${bars}
    <rect x="8" y="49" width="74" height="1.6" fill="#F4F1E9" opacity=".25"/><rect class="prog" x="8" y="49" width="74" height="1.6" fill="#C9A04E"/>`, { id: "veStory" }));
  return pavilion(meta, "Vestige", { primary: "#8C6A43", accent: "#E9DCC3" }, {
    defs: `<linearGradient id="veBeam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE2AE" stop-opacity=".22"/><stop offset="1" stop-color="#FFE2AE" stop-opacity="0"/></linearGradient>`,
    back: back.join(""), body: parts.join("\n"),
    css: `.beam{animation:beam 7s ease-in-out infinite}@keyframes beam{0%,100%{opacity:.75}50%{opacity:1}}
.mote{animation-name:mote;animation-timing-function:ease-in-out;animation-iteration-count:infinite}
@keyframes mote{0%{transform:translate(0,0);opacity:0}25%{opacity:.9}50%{transform:translate(6px,-10px);opacity:.6}75%{opacity:.9}100%{transform:translate(-4px,-20px);opacity:0}}
.ring{transform-origin:left center;opacity:0;animation:ring 2.6s ease-out infinite}.r1{animation-delay:.85s}.r2{animation-delay:1.7s}
@keyframes ring{0%{transform:translateX(0) scale(.6);opacity:.9}100%{transform:translateX(24px) scale(1.6);opacity:0}}
.flip{transform-origin:0 0;animation:flip 7s ease-in-out infinite}
@keyframes flip{0%,30%{transform:scaleX(1);opacity:1}55%{transform:scaleX(-1);opacity:1}70%,100%{transform:scaleX(-1);opacity:0}}
.bar{transform-origin:center bottom;animation:bar 1.2s ease-in-out infinite alternate}@keyframes bar{0%{transform:scaleY(.25)}100%{transform:scaleY(1)}}
.prog{transform-origin:left center;animation:prog 14s linear infinite}@keyframes prog{from{transform:scaleX(0)}to{transform:scaleX(1)}}`,
  });
}
