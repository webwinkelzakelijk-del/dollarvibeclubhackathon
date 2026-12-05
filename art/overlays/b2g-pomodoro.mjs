// B2G Pomodoro: the stopwatch hand sweeps, a painted cloud drifts across the easel
// landscape, the laptop counts down the focus session.
import { SANS, MONO, onQuad } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#E8604C";

export default function overlay(meta) {
  const A = meta.anchors;
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return `<line x1="${50 + Math.sin(a) * 38}" y1="${50 - Math.cos(a) * 38}" x2="${50 + Math.sin(a) * 43}" y2="${50 - Math.cos(a) * 43}" stroke="#3B3530" stroke-width="${i % 3 ? 1.2 : 2.4}"/>`;
  }).join("");
  const parts = [onQuad(A.clock, 100, 100, `${ticks}
    <path d="M50 50 L50 12 A38 38 0 0 1 82.9 31 Z" fill="${B}" opacity=".18"/>
    <g class="hand"><line x1="50" y1="56" x2="50" y2="14" stroke="${B}" stroke-width="2" stroke-linecap="round"/></g>
    <circle cx="50" cy="50" r="3.2" fill="#3B3530"/>
    <text x="50" y="72" text-anchor="middle" font-family="${SANS}" font-size="7" font-weight="700" fill="#3B3530">FOCUS</text>`, { id: "bgClock", clip: false })];
  parts.push(onQuad(A.painting, 96, 68, `<rect width="96" height="68" fill="#BFE0F2"/><circle cx="72" cy="18" r="8" fill="#FFE1A8"/>
    <g class="cloud"><ellipse cx="20" cy="16" rx="12" ry="5" fill="#fff"/><ellipse cx="28" cy="13" rx="8" ry="5" fill="#fff"/></g>
    <path d="M0 50 L22 28 L38 42 L56 22 L80 44 L96 34 V68 H0Z" fill="#7FA7B8"/>
    <path d="M0 58 Q30 46 56 56 T96 52 V68 H0Z" fill="#7FB069"/><path d="M0 64 Q40 58 96 64 V68 H0Z" fill="#5E9A4E"/>`, { id: "bgPaint" }));
  parts.push(onQuad(A.laptop, 44, 26, `<rect width="44" height="26" fill="#FDE7D9"/><text x="22" y="16" text-anchor="middle" font-family="${MONO}" font-size="9" font-weight="800" fill="${B}">25:00</text>
    <rect x="6" y="20" width="32" height="2" rx="1" fill="#F3C7B5"/><rect class="pbar" x="6" y="20" width="32" height="2" rx="1" fill="${B}"/>`, { id: "bgLap" }));
  return pavilion(meta, "B2G Pomodoro", { primary: B, accent: "#FDE7D9" }, {
    body: parts.join("\n"),
    css: `.hand{transform-origin:50px 50px;transform-box:view-box;animation:hand 12s linear infinite}@keyframes hand{to{transform:rotate(360deg)}}
.cloud{animation:cloud 16s linear infinite}@keyframes cloud{from{transform:translateX(-36px)}to{transform:translateX(96px)}}
.pbar{transform-origin:left center;animation:pbar 25s linear infinite}@keyframes pbar{from{transform:scaleX(1)}to{transform:scaleX(0)}}`,
  });
}
