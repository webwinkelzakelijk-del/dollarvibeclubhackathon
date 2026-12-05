/**
 * A complete example room that follows the template exactly. Generated from the iso helper
 * so the geometry is correct by construction; agents get the resulting SVG string.
 *
 *   P(u, v, h) = (256 + 256u - 256v, 256 + 128u + 128v - h)
 *   u: 0..1 along the floor edge top->right, v: 0..1 along top->left, h: height in px.
 */
import type { Mainframe } from "@/lib/profile";

const P = (u: number, v: number, h = 0): [number, number] => [256 + 256 * u - 256 * v, 256 + 128 * u + 128 * v - h];
const pts = (...ps: [number, number][]) => ps.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(" ");

const O = "#F4F1E9";
const SH = "#566675";

/** Isometric box: returns top, left-visible (v = v1) and right-visible (u = u1) faces. */
function box(u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, fills: [string, string, string]) {
  const top = pts(P(u0, v0, h1), P(u1, v0, h1), P(u1, v1, h1), P(u0, v1, h1));
  const left = pts(P(u0, v1, h0), P(u1, v1, h0), P(u1, v1, h1), P(u0, v1, h1));
  const right = pts(P(u1, v0, h0), P(u1, v1, h0), P(u1, v1, h1), P(u1, v0, h1));
  return `<polygon points="${left}" fill="${fills[1]}"/><polygon points="${right}" fill="${fills[2]}"/><polygon points="${top}" fill="${fills[0]}"/>
  <g fill="none" stroke="${O}" stroke-width="1.6" stroke-linejoin="round"><polygon points="${left}"/><polygon points="${right}"/><polygon points="${top}"/></g>`;
}

/** Shadow cast down-right (light from the upper left) on the floor. */
function shadow(u0: number, u1: number, v0: number, v1: number, len: number) {
  return `<polygon points="${pts(P(u1, v0), P(u1 + len, v0 + len * 0.15), P(u1 + len, v1 + len * 0.15), P(u1, v1), P(u0, v1), P(u0 + len * 0.6, v1 + len * 0.15))}" fill="${SH}" opacity="0.35"/>`;
}

function build(): { svg: string; mainframe: Mainframe } {
  const floor = pts(P(0, 0), P(1, 0), P(1, 1), P(0, 1));
  const planks = [0.2, 0.4, 0.6, 0.8].map((v) => `<line x1="${P(0, v)[0]}" y1="${P(0, v)[1]}" x2="${P(1, v)[0]}" y2="${P(1, v)[1]}"/>`).join("");
  const rug = pts(P(0.38, 0.42), P(0.78, 0.42), P(0.78, 0.82), P(0.38, 0.82));

  // desk + monitor (the mainframe)
  const desk = box(0.28, 0.62, 0.14, 0.34, 0, 44, ["#2A3542", "#222C38", "#19212B"]);
  const mon = { u0: 0.34, u1: 0.56, v: 0.2, h0: 50, h1: 118 };
  const monitorBack = pts(P(mon.u0, mon.v, mon.h0), P(mon.u1, mon.v, mon.h0), P(mon.u1, mon.v, mon.h1), P(mon.u0, mon.v, mon.h1));
  const screen = pts(P(mon.u0 + 0.015, mon.v, mon.h0 + 7), P(mon.u1 - 0.015, mon.v, mon.h0 + 7), P(mon.u1 - 0.015, mon.v, mon.h1 - 7), P(mon.u0 + 0.015, mon.v, mon.h1 - 7));
  const stand = box(0.43, 0.47, 0.19, 0.23, 44, 50, ["#2A3542", "#222C38", "#19212B"]);
  const scan = [P(mon.u0 + 0.03, mon.v, 92), P(mon.u1 - 0.03, mon.v, 92)];
  const scan2 = [P(mon.u0 + 0.03, mon.v, 80), P(mon.u1 - 0.08, mon.v, 80)];

  // server tower next to the desk
  const tower = box(0.66, 0.78, 0.12, 0.24, 0, 96, ["#2A3542", "#222C38", "#19212B"]);
  const leds = [30, 46, 62, 78].map((h, i) => {
    const [x, y] = P(0.78, 0.15 + (i % 2) * 0.03, h);
    return `<circle cx="${x}" cy="${y}" r="2.2" fill="${i % 2 ? "#F2C06B" : "#72C6BD"}"><animate attributeName="opacity" values="1;0.25;1" dur="${1.2 + i * 0.35}s" repeatCount="indefinite"/></circle>`;
  });

  // bookshelf on the back-left
  const shelf = box(0.04, 0.12, 0.42, 0.78, 0, 128, ["#2A3542", "#222C38", "#19212B"]);
  const shelfLines = [36, 70, 104].map((h) => `<polyline points="${pts(P(0.12, 0.42, h), P(0.12, 0.78, h))}"/>`).join("");
  const books = [0.46, 0.52, 0.57, 0.64, 0.7].map((v, i) => {
    const h = 40 + (i % 3) * 34;
    return `<polygon points="${pts(P(0.12, v, h), P(0.12, v + 0.035, h), P(0.12, v + 0.035, h + 24), P(0.12, v, h + 24))}" fill="${["#F2C06B", "#72C6BD", "#F4F1E9", "#566675", "#F2C06B"][i]}" opacity="0.85"/>`;
  });

  // plant in the front-left corner
  const [px, py] = P(0.2, 0.86);
  const plant = `<g stroke="${O}" stroke-width="1.6" stroke-linejoin="round">
    <path d="M${px - 16} ${py - 34} L${px - 12} ${py - 2} Q${px} ${py + 5} ${px + 12} ${py - 2} L${px + 16} ${py - 34} Z" fill="#222C38"/>
    <ellipse cx="${px}" cy="${py - 34}" rx="16" ry="6" fill="#19212B"/>
    <path d="M${px} ${py - 36} C ${px - 30} ${py - 60}, ${px - 24} ${py - 90}, ${px - 4} ${py - 96} C ${px - 2} ${py - 70}, ${px - 4} ${py - 52}, ${px} ${py - 36} Z" fill="#72C6BD" fill-opacity="0.55"/>
    <path d="M${px} ${py - 36} C ${px + 26} ${py - 56}, ${px + 30} ${py - 80}, ${px + 14} ${py - 92} C ${px + 6} ${py - 70}, ${px + 4} ${py - 54}, ${px} ${py - 36} Z" fill="#72C6BD" fill-opacity="0.35"/>
  </g>`;

  // hanging sign on a post (front-right)
  const [sx, sy] = P(0.9, 0.62);
  const sign = `<g stroke="${O}" stroke-width="1.6" stroke-linejoin="round">
    <line x1="${sx}" y1="${sy}" x2="${sx}" y2="${sy - 150}"/>
    <line x1="${sx}" y1="${sy - 146}" x2="${sx - 58}" y2="${sy - 146}"/>
    <rect x="${sx - 104}" y="${sy - 138}" width="92" height="34" rx="6" fill="#F2C06B"><animate attributeName="fill-opacity" values="1;0.8;1" dur="2.4s" repeatCount="indefinite"/></rect>
    <line x1="${sx - 92}" y1="${sy - 146}" x2="${sx - 92}" y2="${sy - 138}"/><line x1="${sx - 24}" y1="${sy - 146}" x2="${sx - 24}" y2="${sy - 138}"/>
  </g>
  <text x="${sx - 58}" y="${sy - 115.5}" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="700" fill="#10151D">OPEN</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <style>.scan{animation:scan 2.2s ease-in-out infinite}@keyframes scan{0%,100%{opacity:.35}50%{opacity:1}}</style>
  <!-- floor (fills the diamond exactly; no slab below it) -->
  <polygon points="${floor}" fill="#1E2834"/>
  <g stroke="${SH}" stroke-width="1" opacity="0.55">${planks}</g>
  <polygon points="${rug}" fill="#2A3542" stroke="${SH}" stroke-width="1.2"/>
  <polygon points="${floor}" fill="none" stroke="${O}" stroke-width="2" stroke-linejoin="round"/>
  <!-- shadows fall down-right -->
  ${shadow(0.28, 0.62, 0.14, 0.34, 0.12)}${shadow(0.66, 0.78, 0.12, 0.24, 0.16)}${shadow(0.04, 0.12, 0.42, 0.78, 0.1)}
  ${shelf}<g fill="none" stroke="${O}" stroke-width="1.2">${shelfLines}</g>${books.join("")}
  ${tower}${leds.join("")}
  ${desk}${stand}
  <!-- MAINFRAME: the monitor visitors tap -->
  <polygon points="${monitorBack}" fill="#10151D" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/>
  <polygon points="${screen}" fill="#72C6BD" opacity="0.9"/>
  <g class="scan" stroke="#10151D" stroke-width="3" stroke-linecap="round">
    <line x1="${scan[0][0]}" y1="${scan[0][1]}" x2="${scan[1][0]}" y2="${scan[1][1]}"/>
    <line x1="${scan2[0][0]}" y1="${scan2[0][1]}" x2="${scan2[1][0]}" y2="${scan2[1][1]}"/>
  </g>
  ${plant}
  ${sign}
</svg>`;

  // bounding box of the monitor + desk front, in canvas px
  const xs = [P(mon.u0, mon.v, mon.h1), P(mon.u1, mon.v, mon.h1), P(0.28, 0.34, 0), P(0.62, 0.34, 0), P(0.62, 0.14, 0)];
  const minX = Math.floor(Math.min(...xs.map((p) => p[0])));
  const maxX = Math.ceil(Math.max(...xs.map((p) => p[0])));
  const minY = Math.floor(Math.min(...xs.map((p) => p[1])));
  const maxY = Math.ceil(Math.max(...xs.map((p) => p[1])));
  return { svg: svg.replace(/\n\s*\n/g, "\n"), mainframe: { x: minX, y: minY, w: maxX - minX, h: maxY - minY } };
}

export const EXAMPLE_ROOM = build();

export const ISO_HELPER =
  "P(u, v, h) = (256 + 256*u - 256*v, 256 + 128*u + 128*v - h). u in 0..1 runs along the floor edge from the top vertex (256,256) to the right vertex (512,384); v in 0..1 runs from the top vertex to the left vertex (0,384); h is height above the floor in px. A box's visible faces are its top (h1), the left face at v = v1 and the right face at u = u1. Draw back-to-front (small u+v first).";
