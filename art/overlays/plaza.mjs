// Tribe Center plaza (night + day variants). The arch's light strip breathes, light
// sweeps over the reflecting pool, bollards glow, the sign and the community board.
// The plaza draws its own plinth sides (vectors, matching public/world/plinth-*.webp).
import { C, SANS, onQuad, glow, rng } from "./_lib.mjs";

export default function overlay(meta) {
  const A = meta.anchors;
  const night = meta.variant !== "day";
  const P = (k) => [A[k].x, A[k].y];
  const defs = [];
  const back = [];
  const parts = [];

  // --- plinth sides (canvas 1024 x 1080; diamond front edges (0,768)-(512,1024)-(1024,768))
  const h = 56;
  const L = `0,768 512,1024 512,${1024 + h} 0,${768 + h}`, R = `512,1024 1024,768 1024,${768 + h} 512,${1024 + h}`;
  defs.push(night
    ? `<linearGradient id="pzL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#202A3B"/><stop offset="1" stop-color="#121924"/></linearGradient><linearGradient id="pzR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#151C29"/><stop offset="1" stop-color="#0C1119"/></linearGradient>`
    : `<linearGradient id="pzL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A3ABB5"/><stop offset="1" stop-color="#939BA6"/></linearGradient><linearGradient id="pzR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#737C88"/><stop offset="1" stop-color="#66707C"/></linearGradient>`);
  back.push(`<polygon points="${L}" fill="url(#pzL)"/><polygon points="${R}" fill="url(#pzR)"/>`);
  back.push(night
    ? `<polyline points="0,768 512,1024 1024,768" fill="none" stroke="#FFD9A0" stroke-width="7" stroke-opacity=".35"/><polyline points="0,768 512,1024 1024,768" fill="none" stroke="#FFF1D8" stroke-width="1.8"/><polyline points="0,${768 + h} 512,${1024 + h} 1024,${768 + h}" fill="none" stroke="#9FB4D8" stroke-width="1" stroke-opacity=".35"/>`
    : `<polyline points="0,768 512,1024 1024,768" fill="none" stroke="#FBF8F1" stroke-width="2.6"/>`);

  // --- arch glow
  const [ax, ay] = P("arch_center");
  const g = glow(ax, ay, 230, "#FFD9A8", { ry: 220, opacity: night ? 0.38 : 0.14, cls: "archGlow" });
  defs.push(g.defs);
  parts.push(g.el);
  const [lx, ly] = P("arch_left"), [rx, ry] = P("arch_right"), [tx, ty] = P("arch_top");
  const cx = 2 * tx - (lx + rx) / 2, cy = 2 * ty - (ly + ry) / 2;
  parts.push(`<path class="archLine" d="M${lx} ${ly} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${rx} ${ry}" fill="none" stroke="url(#pzSweep)" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="18 82"/>`);
  defs.push(`<linearGradient id="pzSweep" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#FFF6E6" stop-opacity="${night ? 0.9 : 0.6}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);

  // --- reflecting pool shimmer
  const rand = rng(5);
  for (let i = 0; i < 3; i++) {
    const [px, py] = P(`pool${i}`);
    parts.push(`<ellipse class="rip" style="animation-delay:${i * 1.3}s" cx="${px}" cy="${py}" rx="22" ry="11" fill="none" stroke="#DFF7F4" stroke-width="1.2"/>`);
  }
  const [pcx, pcy] = P("pool_c");
  for (let i = 0; i < 7; i++)
    parts.push(`<line class="glint" style="animation-delay:${(-rand() * 4).toFixed(2)}s" x1="${(pcx - 90 + rand() * 180).toFixed(1)}" y1="${(pcy - 40 + rand() * 80).toFixed(1)}" x2="${(pcx - 78 + rand() * 180).toFixed(1)}" y2="${(pcy - 40 + rand() * 80).toFixed(1)}" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`);

  // --- bollard glows
  for (let i = 0; i < 6; i++) {
    if (!A[`lamp${i}`]) continue;
    const [x, y] = P(`lamp${i}`);
    const lg = glow(x, y + 4, 30, "#FFD9A8", { ry: 16, opacity: night ? 0.6 : 0.12, cls: `lamp l${i % 3}` });
    defs.push(lg.defs);
    parts.push(lg.el);
  }

  // --- Tribe Center sign (local 220 x 44)
  parts.push(onQuad(A.sign, 220, 44, `<rect width="220" height="44" fill="#F4F2EE"/>
    <text x="110" y="30" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="22" letter-spacing=".5" fill="#10151D">Tribe Center</text>
    <rect class="signLine" x="78" y="36" width="64" height="2" rx="1" fill="${C.signs}"/>`, { id: "pzSign" }));

  // --- community board (local 110 x 70)
  const notes = [["Buildathon tonight", C.signs], ["New neighbor moved in", C.screens], ["Meet the owners", "#E98AA8"]];
  parts.push(onQuad(A.notice, 110, 70, `<rect width="110" height="70" fill="#1C2430"/>
    <text x="8" y="13" font-family="${SANS}" font-size="6.5" font-weight="800" letter-spacing=".8" fill="${C.signs}">TRIBE BOARD</text>
    ${notes.map(([t, c], i) => `<g class="nt n${i}"><rect x="8" y="${19 + i * 16}" width="94" height="13" rx="3" fill="#263142"/><circle cx="15" cy="${25.5 + i * 16}" r="3" fill="${c}"/><text x="22" y="${27.5 + i * 16}" font-family="${SANS}" font-size="5.8" font-weight="700" fill="#fff">${t}</text></g>`).join("")}`, { id: "pzBoard" }));

  const css = `
.archGlow{animation:archGlow 6s ease-in-out infinite}
@keyframes archGlow{0%,100%{opacity:.7}50%{opacity:1}}
.archLine{animation:archLine 7s ease-in-out infinite}
@keyframes archLine{from{stroke-dashoffset:100}to{stroke-dashoffset:-100}}
.rip{transform-origin:center;opacity:0;animation:rip 4s ease-out infinite}
@keyframes rip{0%{transform:scale(.3);opacity:.8}100%{transform:scale(1.6);opacity:0}}
.glint{opacity:0;animation:glint 4s ease-in-out infinite}
@keyframes glint{0%,100%{opacity:0}50%{opacity:.7}}
.lamp{animation:lamp 5s ease-in-out infinite}.l1{animation-delay:-1.6s}.l2{animation-delay:-3.2s}
@keyframes lamp{0%,100%{opacity:.75}50%{opacity:1}}
.signLine{transform-origin:center;animation:signLine 6s ease-in-out infinite}
@keyframes signLine{0%,100%{transform:scaleX(.6)}50%{transform:scaleX(1)}}
.nt{animation:nt 9s ease-in-out infinite}.n1{animation-delay:3s}.n2{animation-delay:6s}
@keyframes nt{0%,25%,100%{transform:translateX(0)}8%{transform:translateX(3px)}}`;
  return { css, defs: defs.join(""), back: back.join(""), body: parts.join("\n") };
}
