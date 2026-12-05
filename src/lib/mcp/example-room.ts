/**
 * A complete example room that follows the template exactly: a branded glass pavilion in the
 * Vibe Tribe business district (neutral architecture, the brand supplies the colour).
 * Generated from the iso helper so the geometry is correct by construction; agents get the SVG string.
 *
 *   P(u, v, h) = (256 + 256u - 256v, 256 + 128u + 128v - h)
 *   u: 0..1 along the floor edge top->right, v: 0..1 along top->left, h: height in px.
 */
import type { Brand, Mainframe } from "@/lib/profile";

export const EXAMPLE_BRAND: Brand = { primary: "#3B82F6", accent: "#DCE9FF" };

const P = (u: number, v: number, h = 0): [number, number] => [256 + 256 * u - 256 * v, 256 + 128 * u + 128 * v - h];
const r1 = (n: number) => Math.round(n * 10) / 10;
const pts = (...ps: [number, number][]) => ps.map(([x, y]) => `${r1(x)},${r1(y)}`).join(" ");

const LINE = "#1B222C"; // fine dark outline for furniture
const FRAME = "#F4F1E9"; // pavilion frame

/** Isometric box: top, left-visible face (v = v1) and right-visible face (u = u1). */
function box(u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, fills: [string, string, string], stroke = LINE) {
  const top = pts(P(u0, v0, h1), P(u1, v0, h1), P(u1, v1, h1), P(u0, v1, h1));
  const left = pts(P(u0, v1, h0), P(u1, v1, h0), P(u1, v1, h1), P(u0, v1, h1));
  const right = pts(P(u1, v0, h0), P(u1, v1, h0), P(u1, v1, h1), P(u1, v0, h1));
  return `<g stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"><polygon points="${left}" fill="${fills[1]}"/><polygon points="${right}" fill="${fills[2]}"/><polygon points="${top}" fill="${fills[0]}"/></g>`;
}

/** Soft floor shadow cast down-right (key light upper-left). */
function shadow(u0: number, u1: number, v0: number, v1: number, len: number) {
  return `<polygon points="${pts(P(u0, v1), P(u1, v1), P(u1, v0), P(u1 + len, v0 + len * 0.2), P(u1 + len, v1 + len * 0.2), P(u0 + len * 0.5, v1 + len * 0.2))}" fill="#1B222C" opacity="0.16"/>`;
}

/** Wall-plane quad on the back-left wall (u fixed) or back-right wall (v fixed). */
const quadU = (u: number, v0: number, v1: number, h0: number, h1: number) => pts(P(u, v1, h0), P(u, v0, h0), P(u, v0, h1), P(u, v1, h1));
const quadV = (v: number, u0: number, u1: number, h0: number, h1: number) => pts(P(u0, v, h0), P(u1, v, h0), P(u1, v, h1), P(u0, v, h1));

function plant(u: number, v: number, scale = 1) {
  const [x, y] = P(u, v);
  const s = scale;
  return `<g stroke="${LINE}" stroke-width="1.1" stroke-linejoin="round">
    <path d="M${x - 11 * s} ${y - 26 * s} L${x - 8 * s} ${y - 1} Q${x} ${y + 3} ${x + 8 * s} ${y - 1} L${x + 11 * s} ${y - 26 * s} Z" fill="#E9E4DA"/>
    <ellipse cx="${x}" cy="${y - 26 * s}" rx="${11 * s}" ry="${4 * s}" fill="#5B4632"/>
    <path d="M${x} ${y - 27 * s} L${x} ${y - 52 * s}" stroke="#5B4632" stroke-width="2"/>
    <circle cx="${x - 9 * s}" cy="${y - 58 * s}" r="${13 * s}" fill="#3F7D5C"/>
    <circle cx="${x + 9 * s}" cy="${y - 62 * s}" r="${14 * s}" fill="#4E9470"/>
    <circle cx="${x}" cy="${y - 76 * s}" r="${12 * s}" fill="#5FA88E"/>
  </g>`;
}

function person(u: number, v: number, h = 46) {
  const [x, y] = P(u, v);
  return `<g fill="#1B222C">
    <circle cx="${x}" cy="${y - h + 4}" r="4.2"/>
    <path d="M${x - 5.5} ${y - h + 10} Q${x} ${y - h + 7} ${x + 5.5} ${y - h + 10} L${x + 4.5} ${y - 16} L${x + 3} ${y} L${x + 0.8} ${y} L${x} ${y - 14} L${x - 0.8} ${y} L${x - 3} ${y} L${x - 4.5} ${y - 16} Z"/>
  </g>`;
}

function build(): { svg: string; mainframe: Mainframe } {
  const B = EXAMPLE_BRAND.primary;
  const A = EXAMPLE_BRAND.accent ?? "#F4F1E9";
  const lo = 0.08;
  const hi = 0.92;
  const H = 172; // pavilion height
  const floor = pts(P(0, 0), P(1, 0), P(1, 1), P(0, 1));
  const grid = [0.25, 0.5, 0.75]
    .map((t) => `<line x1="${r1(P(0, t)[0])}" y1="${r1(P(0, t)[1])}" x2="${r1(P(1, t)[0])}" y2="${r1(P(1, t)[1])}"/><line x1="${r1(P(t, 0)[0])}" y1="${r1(P(t, 0)[1])}" x2="${r1(P(t, 1)[0])}" y2="${r1(P(t, 1)[1])}"/>`)
    .join("");
  const [cx, cy] = P(0.5, 0.5);

  // back walls: glass with mullions, brand fascia band on top
  const mullU = [0.29, 0.5, 0.71].map((v) => `<line x1="${r1(P(lo, v, 0)[0])}" y1="${r1(P(lo, v, 0)[1])}" x2="${r1(P(lo, v, H - 26)[0])}" y2="${r1(P(lo, v, H - 26)[1])}"/>`).join("");
  const mullV = [0.29, 0.5, 0.71].map((u) => `<line x1="${r1(P(u, lo, 0)[0])}" y1="${r1(P(u, lo, 0)[1])}" x2="${r1(P(u, lo, H - 26)[0])}" y2="${r1(P(u, lo, H - 26)[1])}"/>`).join("");

  // name sign on the back-left fascia, skewed onto the wall plane
  const [sx, sy] = P(lo, 0.5, H - 18);
  const sign = `<g transform="matrix(1,-0.5,0,1,${r1(sx)},${r1(sy)})">
    <circle cx="-84" cy="-6" r="7.5" fill="none" stroke="#FFFFFF" stroke-width="2.2"/><circle cx="-84" cy="-6" r="2.6" fill="#FFFFFF"/>
    <text x="10" y="0" text-anchor="middle" font-family="Inter, Geist, sans-serif" font-size="17" font-weight="600" letter-spacing="1.4" fill="#FFFFFF">LUMEN STUDIO</text>
  </g>`;

  // brand screen on the back-right wall
  const [wx, wy] = P(0.5, lo + 0.003, 92);
  const wallScreen = `<polygon points="${quadV(lo + 0.003, 0.46, 0.82, 62, 122)}" fill="#0E131A" stroke="${LINE}" stroke-width="1.2"/>
  <polygon points="${quadV(lo + 0.004, 0.475, 0.805, 67, 117)}" fill="${B}" opacity="0.92"><animate attributeName="opacity" values="0.92;0.75;0.92" dur="4s" repeatCount="indefinite"/></polygon>
  <g transform="matrix(1,0.5,0,1,${r1(wx)},${r1(wy)})">
    <circle cx="10" cy="-6" r="9" fill="none" stroke="#FFFFFF" stroke-width="2.4"/><circle cx="10" cy="-6" r="3" fill="#FFFFFF"/>
    <rect x="28" y="-12" width="44" height="4" rx="2" fill="#FFFFFF"/><rect x="28" y="-3" width="30" height="4" rx="2" fill="#FFFFFF" opacity="0.7"/>
  </g>`;

  // reception desk = mainframe (desk + monitor)
  const desk = box(0.4, 0.66, 0.36, 0.5, 0, 40, ["#F4F1E9", "#E2DCD1", "#C8C1B4"]);
  const deskStripe = `<polygon points="${pts(P(0.4, 0.5, 14), P(0.66, 0.5, 14), P(0.66, 0.5, 21), P(0.4, 0.5, 21))}" fill="${B}"/>`;
  const mon = { u0: 0.47, u1: 0.61, v: 0.41, h0: 46, h1: 92 };
  const monitor = `${box(0.53, 0.55, 0.4, 0.42, 40, 46, ["#2A323D", "#1E252E", "#151B22"])}
  <polygon points="${quadV(mon.v, mon.u0, mon.u1, mon.h0, mon.h1)}" fill="#10151D" stroke="${LINE}" stroke-width="1.4" stroke-linejoin="round"/>
  <polygon points="${quadV(mon.v + 0.001, mon.u0 + 0.012, mon.u1 - 0.012, mon.h0 + 5, mon.h1 - 5)}" fill="#72C6BD"/>
  <g class="sweep"><polygon points="${quadV(mon.v + 0.002, mon.u0 + 0.03, mon.u0 + 0.06, mon.h0 + 6, mon.h1 - 6)}" fill="#FFFFFF" opacity="0.35"/></g>`;

  // lounge (front-left): sofa + low table
  const sofa = `${box(0.14, 0.24, 0.56, 0.86, 0, 14, ["#3A4350", "#2E3640", "#252C35"])}${box(0.14, 0.17, 0.56, 0.86, 14, 34, ["#46505E", "#38414D", "#2C343E"])}`;
  const table = box(0.3, 0.38, 0.66, 0.76, 0, 16, ["#F4F1E9", "#E2DCD1", "#C8C1B4"]);
  const book = box(0.32, 0.35, 0.69, 0.72, 16, 19, [B, B, B]);

  // product plinths (right side) with a brand-coloured lamp on top
  const plinthA = box(0.74, 0.82, 0.56, 0.64, 0, 36, ["#F4F1E9", "#E2DCD1", "#C8C1B4"]);
  const [lx, ly] = P(0.78, 0.6, 36);
  const lamp = `<g stroke="${LINE}" stroke-width="1.1"><path d="M${lx} ${ly} L${lx} ${ly - 22}" stroke="#2A323D" stroke-width="2"/><path d="M${lx - 10} ${ly - 20} Q${lx} ${ly - 36} ${lx + 10} ${ly - 20} Z" fill="${B}"/></g>
  <ellipse cx="${lx}" cy="${ly - 16}" rx="10" ry="4" fill="#FFE3A8" opacity="0.9"/>`;

  // front frame: corner posts + roof outline + thin brand band, faint front glass
  const corners: [number, number][] = [
    [hi, lo],
    [hi, hi],
    [lo, hi],
  ];
  const posts = corners.map(([u, v]) => `<line x1="${r1(P(u, v, 0)[0])}" y1="${r1(P(u, v, 0)[1])}" x2="${r1(P(u, v, H)[0])}" y2="${r1(P(u, v, H)[1])}"/>`).join("");
  const roof = pts(P(lo, lo, H), P(hi, lo, H), P(hi, hi, H), P(lo, hi, H));
  const frontBandL = pts(P(lo, hi, H - 9), P(hi, hi, H - 9), P(hi, hi, H), P(lo, hi, H));
  const frontBandR = pts(P(hi, lo, H - 9), P(hi, hi, H - 9), P(hi, hi, H), P(hi, lo, H));
  const glassL = pts(P(lo, hi, 0), P(hi, hi, 0), P(hi, hi, H - 9), P(lo, hi, H - 9));
  const glassR = pts(P(hi, lo, 0), P(hi, hi, 0), P(hi, hi, H - 9), P(hi, lo, H - 9));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <clipPath id="floorClip"><polygon points="${floor}"/></clipPath>
    <radialGradient id="warm" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFE2B0" stop-opacity="0.55"/><stop offset="1" stop-color="#FFE2B0" stop-opacity="0"/></radialGradient>
    <linearGradient id="glassBack" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${A}" stop-opacity="0.30"/><stop offset="1" stop-color="${A}" stop-opacity="0.10"/></linearGradient>
  </defs>
  <style>.sweep{animation:sweep 5s ease-in-out infinite}@keyframes sweep{0%,100%{opacity:0}50%{opacity:1}}.glow{animation:glow 4s ease-in-out infinite}@keyframes glow{0%,100%{opacity:.85}50%{opacity:1}}</style>
  <!-- floor: polished stone, fills the diamond exactly; no slab below it -->
  <polygon points="${floor}" fill="#E6E1D8"/>
  <g stroke="#CFC8BB" stroke-width="1">${grid}</g>
  <ellipse cx="${cx}" cy="${cy}" rx="230" ry="112" fill="url(#warm)" clip-path="url(#floorClip)"/>
  <!-- back walls: glass, mullions, brand fascia -->
  <polygon points="${quadU(lo, lo, hi, 0, H - 26)}" fill="url(#glassBack)" stroke="${FRAME}" stroke-width="1.2" stroke-opacity="0.8"/>
  <polygon points="${quadV(lo, lo, hi, 0, H - 26)}" fill="url(#glassBack)" stroke="${FRAME}" stroke-width="1.2" stroke-opacity="0.8"/>
  <g stroke="${FRAME}" stroke-width="1" opacity="0.55">${mullU}${mullV}</g>
  <polygon class="glow" points="${quadU(lo, lo, hi, H - 26, H)}" fill="${B}"/>
  <polygon class="glow" points="${quadV(lo, lo, hi, H - 26, H)}" fill="${B}" opacity="0.92"/>
  ${sign}
  ${wallScreen}
  <!-- interior, back to front -->
  ${plant(0.14, 0.42, 1.05)}
  ${shadow(0.4, 0.66, 0.36, 0.5, 0.08)}${shadow(0.74, 0.82, 0.56, 0.64, 0.06)}${shadow(0.14, 0.24, 0.56, 0.86, 0.05)}
  ${desk}${deskStripe}
  <!-- MAINFRAME: the reception screen visitors tap -->
  ${monitor}
  ${plinthA}${lamp}
  ${sofa}${table}${book}
  ${plant(0.86, 0.3, 0.9)}
  ${person(0.56, 0.64)}
  <!-- front frame and glass -->
  <polygon points="${glassL}" fill="#DCE9FF" opacity="0.07"/>
  <polygon points="${glassR}" fill="#DCE9FF" opacity="0.05"/>
  <polygon points="${frontBandL}" fill="${B}"/>
  <polygon points="${frontBandR}" fill="${B}" opacity="0.85"/>
  <g stroke="${FRAME}" stroke-width="2" stroke-linecap="round" fill="none">${posts}<polygon points="${roof}" stroke-linejoin="round"/></g>
</svg>`;

  // bounding box of desk + monitor in canvas px
  const ps = [P(mon.u0, mon.v, mon.h1), P(mon.u1, mon.v, mon.h1), P(0.4, 0.5, 0), P(0.66, 0.5, 0), P(0.66, 0.36, 0), P(0.4, 0.36, 40)];
  const minX = Math.floor(Math.min(...ps.map((p) => p[0])));
  const maxX = Math.ceil(Math.max(...ps.map((p) => p[0])));
  const minY = Math.floor(Math.min(...ps.map((p) => p[1])));
  const maxY = Math.ceil(Math.max(...ps.map((p) => p[1])));
  return { svg: svg.replace(/\n\s*\n/g, "\n"), mainframe: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

export const EXAMPLE_ROOM = build();

export const ISO_HELPER =
  "P(u, v, h) = (256 + 256*u - 256*v, 256 + 128*u + 128*v - h). u in 0..1 runs along the floor edge from the top vertex (256,256) to the right vertex (512,384); v in 0..1 runs from the top vertex to the left vertex (0,384); h is height above the floor in px. A box's visible faces are its top (h1), the left face at v = v1 and the right face at u = u1. Draw back-to-front (small u+v first). Text on the back-left wall (u fixed): transform=\"matrix(1,-0.5,0,1,x,y)\"; on the back-right wall (v fixed): transform=\"matrix(1,0.5,0,1,x,y)\".";
