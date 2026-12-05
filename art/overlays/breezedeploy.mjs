// breezedeploy: a chat command types "deploy", the deploy progress bar fills and
// loops on the wall screen, the rocket model's exhaust flickers.
import { C, MONO, SANS, onQuad, glow } from "./_lib.mjs";
import { pavilion } from "./_pavilion.mjs";
const B = "#38A3F1";

export default function overlay(meta) {
  const A = meta.anchors;
  const parts = [];
  // wall screen (150 x 85): chat + progress
  parts.push(onQuad(A.wall, 150, 85, `<rect width="150" height="85" fill="#0F2A44"/>
    <text x="10" y="16" font-family="${SANS}" font-size="9" font-weight="800" fill="#fff">Deploy faster.</text>
    <rect x="10" y="24" width="86" height="16" rx="8" fill="#16395C"/>
    <text x="17" y="35" font-family="${MONO}" font-size="7.5" font-weight="700" fill="${B}">&gt;</text>
    <g class="type"><text x="25" y="35" font-family="${MONO}" font-size="7.5" font-weight="700" fill="#fff">deploy</text></g>
    <rect class="caret" x="56" y="28.5" width="3.5" height="8" fill="#fff"/>
    <g class="reply"><rect x="54" y="44" width="86" height="15" rx="7.5" fill="${B}"/>
    <text x="61" y="54" font-family="${SANS}" font-size="7" font-weight="700" fill="#fff">✓ your app is live</text></g>
    <rect x="10" y="68" width="130" height="5" rx="2.5" fill="#fff" opacity=".15"/>
    <rect class="bar" x="10" y="68" width="130" height="5" rx="2.5" fill="${B}"/>`, { id: "bdWall" }));
  // desk monitors: logs (50 x 28)
  const log = (o) => ["build ✓", "test ✓", "push ✓", "ship ✓"].map((t, i) => `<text x="3" y="${o + i * 7}" font-family="${MONO}" font-size="5" font-weight="700" fill="${i % 2 ? "#9ED8FF" : "#fff"}">${t}</text>`).join("");
  for (const k of ["mon0", "mon1"]) parts.push(onQuad(A[k], 50, 28, `<rect width="50" height="28" fill="#0E2238"/><g class="scroll">${log(8)}${log(36)}</g>`, { id: `bd${k}` }));
  // rocket exhaust
  const [ex, ey] = [A.exhaust.x, A.exhaust.y];
  const g = glow(ex, ey + 6, 26, "#FFB347", { ry: 14, opacity: 0.7, cls: "flick" });
  parts.push(g.el);
  parts.push(`<g transform="translate(${ex} ${ey})"><path class="flame" d="M-5 0 Q0 18 5 0 Z" fill="#FFD27A"/><path class="flame f2" d="M-3 0 Q0 11 3 0 Z" fill="#fff"/></g>`);
  return pavilion(meta, "breezedeploy", { primary: B }, {
    defs: g.defs, body: parts.join("\n"),
    css: `.type{clip-path:inset(0 100% 0 0);animation:type 6s steps(6) infinite}
@keyframes type{0%{clip-path:inset(0 100% 0 0)}30%,100%{clip-path:inset(0 0 0 0)}}
.caret{animation:caret 6s steps(6) infinite}@keyframes caret{0%{transform:translateX(-30px)}30%,100%{transform:translateX(0)}}
.reply{opacity:0;animation:reply 6s ease infinite}@keyframes reply{0%,40%{opacity:0;transform:translateY(4px)}50%,92%{opacity:1;transform:none}100%{opacity:0}}
.bar{transform-origin:left center;animation:fill 6s ease-in-out infinite}@keyframes fill{0%,35%{transform:scaleX(0)}85%,100%{transform:scaleX(1)}}
.scroll{animation:scroll 4s steps(4) infinite}@keyframes scroll{from{transform:translateY(0)}to{transform:translateY(-28px)}}
.flame{transform-origin:center top;animation:flame .18s steps(2) infinite alternate}.f2{animation-duration:.13s}
@keyframes flame{from{transform:scaleY(.75)}to{transform:scaleY(1.2)}}
.flick{animation:flick .4s steps(3) infinite alternate}@keyframes flick{from{opacity:.6}to{opacity:1}}`,
  });
}
