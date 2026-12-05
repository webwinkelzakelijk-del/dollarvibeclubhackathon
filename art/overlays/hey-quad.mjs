// Hey Quad: the retro phone rings (waves), the AI receptionist answers with a voice
// waveform on the wall screen.
import { SANS, MONO, onQuad } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#F97316";

export default function overlay(meta) {
  const A = meta.anchors;
  const W = 120, H = 72;
  const bars = Array.from({ length: 22 }, (_, i) => `<rect class="vb" style="animation-delay:${(-((i * 7) % 11) * 0.09).toFixed(2)}s" x="${14 + i * 4.3}" y="40" width="2.6" height="18" rx="1.3" fill="${B}"/>`).join("");
  const parts = [onQuad(A.ai, W, H, `<rect width="${W}" height="${H}" fill="#1E1A16"/>
    <circle cx="20" cy="18" r="9" fill="${B}"/><circle cx="17" cy="17" r="1.4" fill="#fff"/><circle cx="23" cy="17" r="1.4" fill="#fff"/>
    <path d="M16.5 21 Q20 23.5 23.5 21" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/>
    <text x="34" y="16" font-family="${SANS}" font-size="7" font-weight="800" fill="#fff">AI receptionist</text>
    <text x="34" y="25" font-family="${SANS}" font-size="5.5" fill="#E9D5C3">“Hey Quad, how can I help?”</text>${bars}`, { id: "hqAi" })];
  parts.push(onQuad(A.desk_mon, 40, 24, `<rect width="40" height="24" fill="#3B2A1A"/><text x="4" y="9" font-family="${MONO}" font-size="4.6" font-weight="700" fill="${B}">INCOMING</text><text class="blinkq" x="4" y="17" font-family="${MONO}" font-size="4.6" fill="#fff">routing…</text>`, { id: "hqMon" }));
  const p = A.phone;
  for (let i = 0; i < 3; i++)
    parts.push(`<g transform="translate(${p.x} ${p.y})"><g class="wave w${i}"><path d="M-9 -4 Q0 -12 9 -4" fill="none" stroke="${B}" stroke-width="1.6" stroke-linecap="round"/></g></g>`);
  return pavilion(meta, "Hey Quad", { primary: B, accent: "#FFF7ED" }, {
    body: parts.join("\n"),
    css: `.vb{transform-origin:center;animation:vb .9s ease-in-out infinite alternate}@keyframes vb{from{transform:scaleY(.2)}to{transform:scaleY(1)}}
.wave{transform-origin:center bottom;opacity:0;animation:wave 1.8s ease-out infinite}.w1{animation-delay:.3s}.w2{animation-delay:.6s}
@keyframes wave{0%{transform:translateY(0) scale(.6);opacity:0}20%{opacity:1}70%{transform:translateY(-8px) scale(1.4);opacity:0}100%{opacity:0}}
.blinkq{animation:bq 1.2s steps(1) infinite}@keyframes bq{0%,60%{opacity:1}61%,100%{opacity:.3}}`,
  });
}
