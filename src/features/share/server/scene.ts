import "server-only";
import { TILE_W, TILE_H, cellTop, roomArtBox, worldToCell } from "@/lib/iso";
import { PALETTE, PLAZA_CELLS, SLAB_HEIGHT } from "@/lib/room-template";
import type { RoomArt, ShareRoom } from "./data";
import { esc, fitText, roomArtDataUri, textWidth, wrap } from "./resvg";

const { canvas: INK, outline: CHALK, signs: SIGN, screens: SCREEN, shadows: SHADOW } = PALETTE;

/** World-units slab thickness per tower tile (SLAB_HEIGHT is in 512-canvas px). */
const SLAB_W = SLAB_HEIGHT * (TILE_W / 512);

export type View = { x: number; y: number; w: number; h: number };

/* ------------------------------------------------------------------ */
/* brand bits                                                          */
/* ------------------------------------------------------------------ */

/** The vibetribe mark: a little iso tile with a glowing screen. Drawn in a 40x40 box. */
export function logoMark(x: number, y: number, size: number): string {
  const s = size / 40;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M20 4 L38 13 L20 22 L2 13 Z" fill="${INK}" stroke="${CHALK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M2 13 L2 20 L20 29 L20 22 Z" fill="#1B2430" stroke="${CHALK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M38 13 L38 20 L20 29 L20 22 Z" fill="#131A23" stroke="${CHALK}" stroke-width="2.4" stroke-linejoin="round"/>
    <rect x="15" y="5" width="10" height="7" rx="1.5" fill="${SCREEN}" stroke="${CHALK}" stroke-width="1.6"/>
    <path d="M20 12 L20 15" stroke="${CHALK}" stroke-width="1.6"/>
  </g>`;
}

export function wordmark(x: number, y: number, size: number, opacity = 1): string {
  return `<g opacity="${opacity}">${logoMark(x, y - size * 0.95, size * 1.25)}<text x="${x + size * 1.45}" y="${y}" font-family="Geist" font-weight="700" font-size="${size}" fill="${CHALK}" letter-spacing="${-size * 0.02}">vibe<tspan fill="${SIGN}">tribe</tspan></text></g>`;
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[(m || 1) - 1]} ${y}`;
}

function cardBackground(w: number, h: number, glowX: number, glowY: number): string {
  // faint iso grid
  const lines: string[] = [];
  const step = 64;
  for (let i = -h; i < w + h; i += step) {
    lines.push(`M${i} 0 L${i + h * 2} ${h}`);
    lines.push(`M${i} ${h} L${i + h * 2} 0`);
  }
  return `<defs>
    <radialGradient id="glow" cx="${glowX}" cy="${glowY}" r="${Math.max(w, h) * 0.55}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${SCREEN}" stop-opacity="0.22"/>
      <stop offset="0.55" stop-color="${SCREEN}" stop-opacity="0.05"/>
      <stop offset="1" stop-color="${SCREEN}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fadeR" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${INK}" stop-opacity="0"/>
      <stop offset="1" stop-color="${INK}" stop-opacity="0.9"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="${INK}"/>
  <path d="${lines.join(" ")}" stroke="${CHALK}" stroke-opacity="0.035" stroke-width="1.5" fill="none"/>
  <rect width="${w}" height="${h}" fill="url(#glow)"/>`;
}


/* Concept-10 slab: per tower tile a blue-grey stone band over a brown earth layer; lit left face. */
type P = { x: number; y: number };
export function slabFaces(L: P, B: P, R: P, tileH: number, tiles: number, sw: number): string {
  const out: string[] = [];
  const quad = (a: P, b: P, d0: number, d1: number, fill: string) =>
    `<path d="M${a.x} ${a.y + d0} L${b.x} ${b.y + d0} L${b.x} ${b.y + d1} L${a.x} ${a.y + d1} Z" fill="${fill}"/>`;
  const faces: [P, P, { stone: string; earth: string; joint: string }][] = [
    [L, B, { stone: "#8193A4", earth: "#8B5A35", joint: "#4E5D6B" }],
    [B, R, { stone: "#5F7081", earth: "#68412A", joint: "#3B4753" }],
  ];
  for (let i = 0; i < tiles; i++) {
    const d = i * tileH;
    const band = tileH * 0.42;
    for (const [a, b, c] of faces) {
      out.push(quad(a, b, d, d + band, c.stone));
      out.push(quad(a, b, d + band, d + tileH, c.earth));
      // stone joints + pebbles
      let j = "";
      for (let k = 1; k < 4; k++) {
        const t = (k + (i % 2) * 0.5) / 4;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t + d;
        j += `M${x} ${y} L${x} ${y + band} `;
        const t2 = Math.min(0.95, t + 0.12);
        const x2 = a.x + (b.x - a.x) * t2;
        const y2 = a.y + (b.y - a.y) * t2 + d + band + (tileH - band) * 0.55;
        j += `M${x2 - tileH * 0.12} ${y2} l${tileH * 0.24} 0 `;
      }
      out.push(`<path d="${j}" stroke="${c.joint}" stroke-width="${sw * 0.7}" stroke-linecap="round" fill="none"/>`);
      out.push(`<path d="M${a.x} ${a.y + d + band} L${b.x} ${b.y + d + band}" stroke="#3A2A1E" stroke-opacity="0.6" stroke-width="${sw * 0.6}"/>`);
    }
    if (i > 0) out.push(`<path d="M${L.x} ${L.y + d} L${B.x} ${B.y + d} L${R.x} ${R.y + d}" stroke="#10151D" stroke-opacity="0.5" stroke-width="${sw * 0.8}" fill="none"/>`);
  }
  const h = tiles * tileH;
  out.push(`<path d="M${L.x} ${L.y} L${L.x} ${L.y + h} L${B.x} ${B.y + h} L${R.x} ${R.y + h} L${R.x} ${R.y} M${B.x} ${B.y} L${B.x} ${B.y + h}" fill="none" stroke="#10151D" stroke-width="${sw}" stroke-linejoin="round"/>`);
  return `<g>${out.join("")}</g>`;
}

/* ------------------------------------------------------------------ */
/* world pieces (world coordinates, see src/lib/iso.ts)                */
/* ------------------------------------------------------------------ */

function slabWorld(r: { x: number; y: number }, tiles: number, sw: number): string {
  const b = roomArtBox(r.x, r.y);
  // floor diamond in world units: canvas left (0,384)/2 → (0,192), bottom (128,256), right (256,192)
  return slabFaces({ x: b.left, y: b.top + 192 }, { x: b.left + 128, y: b.top + 256 }, { x: b.left + 256, y: b.top + 192 }, SLAB_W, tiles, sw);
}

function plazaWorld(sw: number): string {
  const T = cellTop(0, 0);
  const R = cellTop(2, 0);
  const B = cellTop(2, 2);
  const L = cellTop(0, 2);
  const c = { x: (T.x + B.x) / 2, y: (T.y + B.y) / 2 };
  const h = SLAB_W;
  const inset = (p: { x: number; y: number }, k: number) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k });
  const ring = [T, R, B, L].map((p) => inset(p, 0.72));
  const ring2 = [T, R, B, L].map((p) => inset(p, 0.3));
  const pts = (a: { x: number; y: number }[]) => a.map((p) => `${p.x},${p.y}`).join(" ");
  // tiled paving lines across the 2x2 plaza (4 cells)
  let grid = "";
  for (let i = 1; i < 8; i++) {
    const a = cellTop(i / 4, 0);
    const b = cellTop(i / 4, 2);
    const d = cellTop(0, i / 4);
    const e = cellTop(2, i / 4);
    grid += `M${a.x} ${a.y} L${b.x} ${b.y} M${d.x} ${d.y} L${e.x} ${e.y} `;
  }
  return `<g stroke-linejoin="round">
    ${slabFaces(L, B, R, h, 1, sw)}
    <polygon points="${pts([T, R, B, L])}" fill="#D8CDB9" stroke="#10151D" stroke-width="${sw}"/>
    <path d="${grid}" stroke="#A89A82" stroke-opacity="0.9" stroke-width="${sw * 0.7}" fill="none"/>
    <polygon points="${pts(ring)}" fill="#E6DDCB" fill-opacity="0.55" stroke="${SIGN}" stroke-width="${sw * 1.2}" stroke-dasharray="${sw * 4} ${sw * 3}"/>
    <polygon points="${pts(ring2)}" fill="#C9BCA5" stroke="#8E8069" stroke-width="${sw}"/>
    <ellipse cx="${c.x}" cy="${c.y}" rx="${TILE_W * 0.2}" ry="${TILE_H * 0.2}" fill="${SCREEN}" stroke="#5F7081" stroke-width="${sw * 1.6}"/>
    <ellipse cx="${c.x}" cy="${c.y - 2}" rx="${TILE_W * 0.08}" ry="${TILE_H * 0.08}" fill="#BDEBE5"/>
    <path d="M${c.x} ${c.y - 6} L${c.x} ${c.y - 46}" stroke="#10151D" stroke-width="${sw * 1.4}"/>
    <path d="M${c.x - 34} ${c.y - 64} h68 v22 h-68 Z" fill="${INK}" stroke="${SIGN}" stroke-width="${sw}"/>
    <text x="${c.x}" y="${c.y - 48}" text-anchor="middle" font-family="Geist" font-weight="700" font-size="12" letter-spacing="1" fill="${SIGN}">TRIBE CENTER</text>
  </g>`;
}

function openLots(rooms: ShareRoom[], sw: number): string {
  const occ = new Set<string>([...PLAZA_CELLS.map(([x, y]) => `${x},${y}`), ...rooms.map((r) => `${r.x},${r.y}`)]);
  const anchors = [...PLAZA_CELLS.map(([x, y]) => [x, y]), ...rooms.map((r) => [r.x, r.y])];
  const lots = new Map<string, [number, number]>();
  for (const [ax, ay] of anchors)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const k = `${ax + dx},${ay + dy}`;
      if (!occ.has(k)) lots.set(k, [ax + dx, ay + dy]);
    }
  let d = "";
  for (const [x, y] of lots.values()) {
    const T = cellTop(x, y);
    d += `M${T.x} ${T.y + 6} L${T.x + TILE_W / 2 - 12} ${T.y + TILE_H / 2} L${T.x} ${T.y + TILE_H - 6} L${T.x - TILE_W / 2 + 12} ${T.y + TILE_H / 2} Z `;
  }
  return d ? `<path d="${d}" fill="${SHADOW}" fill-opacity="0.08" stroke="${SHADOW}" stroke-opacity="0.8" stroke-width="${sw}" stroke-dasharray="${sw * 5} ${sw * 4}"/>` : "";
}

function groundGrid(view: View, sw: number): string {
  const corners = [
    worldToCell(view.x, view.y),
    worldToCell(view.x + view.w, view.y),
    worldToCell(view.x, view.y + view.h),
    worldToCell(view.x + view.w, view.y + view.h),
  ];
  const minX = Math.floor(Math.min(...corners.map((c) => c.x))) - 1;
  const maxX = Math.ceil(Math.max(...corners.map((c) => c.x))) + 1;
  const minY = Math.floor(Math.min(...corners.map((c) => c.y))) - 1;
  const maxY = Math.ceil(Math.max(...corners.map((c) => c.y))) + 1;
  if ((maxX - minX) * (maxY - minY) > 6000) return "";
  let d = "";
  for (let x = minX; x <= maxX; x++) {
    const a = cellTop(x, minY);
    const b = cellTop(x, maxY);
    d += `M${a.x} ${a.y} L${b.x} ${b.y} `;
  }
  for (let y = minY; y <= maxY; y++) {
    const a = cellTop(minX, y);
    const b = cellTop(maxX, y);
    d += `M${a.x} ${a.y} L${b.x} ${b.y} `;
  }
  return `<path d="${d}" stroke="${CHALK}" stroke-opacity="0.05" stroke-width="${sw}" fill="none"/>`;
}

function labelWorld(r: ShareRoom, scale: number): string {
  const b = roomArtBox(r.x, r.y);
  const cx = b.left + 128;
  const fs = Math.min(30, Math.max(12, 11 / scale));
  const name = r.profile.name.length > 22 ? `${r.profile.name.slice(0, 21)}…` : r.profile.name;
  const tw = textWidth(name, fs, true);
  const padX = fs * 0.7;
  const hgt = fs * 1.6;
  // inside the room's own floor diamond, near its front (bottom) corner
  const y = b.top + 256 - hgt - Math.max(8, hgt * 0.35);
  return `<g>
    <rect x="${cx - tw / 2 - padX}" y="${y}" width="${tw + padX * 2}" height="${hgt}" rx="${hgt / 2}" fill="${INK}" fill-opacity="0.88" stroke="${SIGN}" stroke-width="${Math.max(1, fs / 10)}"/>
    <text x="${cx}" y="${y + hgt * 0.68}" text-anchor="middle" font-family="Geist" font-weight="600" font-size="${fs}" fill="${SIGN}">${esc(name)}</text>
  </g>`;
}

/** World-space bounds of everything (plaza + rooms + slabs + labels). */
export function worldBounds(rooms: ShareRoom[]): View {
  let x0 = -TILE_W,
    x1 = TILE_W,
    y0 = -80,
    y1 = TILE_W + SLAB_W + 20;
  for (const r of rooms) {
    const b = roomArtBox(r.x, r.y);
    x0 = Math.min(x0, b.left);
    x1 = Math.max(x1, b.left + b.width);
    y0 = Math.min(y0, b.top);
    y1 = Math.max(y1, b.top + b.height + r.tiles * SLAB_W + 48);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function intersects(view: View, r: ShareRoom): boolean {
  const b = roomArtBox(r.x, r.y);
  const bottom = b.top + b.height + r.tiles * SLAB_W + 60;
  return b.left < view.x + view.w && b.left + b.width > view.x && b.top < view.y + view.h && bottom > view.y;
}

export function roomsInView(rooms: ShareRoom[], view: View): ShareRoom[] {
  return rooms.filter((r) => intersects(view, r));
}

/**
 * The map: plaza, open lots, rooms with tower slabs, name signs — as an SVG <g> in world coords,
 * to be placed under a transform that maps `view` onto the output.
 * `scale` = output px per world unit (decides raster size of each room and stroke widths).
 */
export async function mapLayer(rooms: ShareRoom[], art: Map<string, RoomArt>, view: View, scale: number, opts: { labels?: boolean; grid?: boolean } = {}): Promise<string> {
  const sw = Math.max(1.6, 1.1 / scale);
  const visible = roomsInView(rooms, view).sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);
  const px = Math.min(1024, TILE_W * scale);
  const parts: string[] = [];
  if (opts.grid !== false) parts.push(groundGrid(view, sw * 0.8));
  parts.push(openLots(rooms, sw));
  // the plaza sits at depth 0..2: draw rooms behind it first
  const behind = visible.filter((r) => r.x + r.y < 1);
  const front = visible.filter((r) => r.x + r.y >= 1);
  const drawRoom = async (r: ShareRoom) => {
    const uri = await roomArtDataUri(art.get(r.versionId), px);
    const b = roomArtBox(r.x, r.y);
    let s = slabWorld(r, r.tiles, sw);
    if (uri) s += `<image href="${uri}" x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" preserveAspectRatio="none"/>`;
    return s;
  };
  // Sequential on purpose: one room raster in memory at a time.
  for (const r of behind) parts.push(await drawRoom(r));
  parts.push(plazaWorld(sw));
  for (const r of front) parts.push(await drawRoom(r));
  if (opts.labels !== false) for (const r of visible) parts.push(labelWorld(r, scale));
  return parts.join("\n");
}

/* ------------------------------------------------------------------ */
/* cards                                                               */
/* ------------------------------------------------------------------ */

export const OG_W = 1200;
export const OG_H = 630;

/** 1200x630 Open Graph card for one room. */
export async function roomCardSvg(room: ShareRoom, art: RoomArt | undefined, host: string): Promise<string> {
  const p = room.profile;
  // hero render: chunkier slab than the map (concept-10 proportions)
  const CARD_SLAB = Math.max(SLAB_HEIGHT, 46);
  const slabH = room.tiles * CARD_SLAB; // canvas px
  const totalH = 512 + slabH;
  const S = Math.min(1.08, 590 / totalH);
  const artW = 512 * S;
  const ax = 44 + (540 - artW) / 2;
  const ay = (OG_H - totalH * S) / 2 + 6;
  const uri = await roomArtDataUri(art, artW * 1.5);

  // slab under the floor diamond in canvas coordinates
  const slab = slabFaces({ x: 0, y: 384 }, { x: 256, y: 512 }, { x: 512, y: 384 }, CARD_SLAB, room.tiles, 4);
  const shadow = `<ellipse cx="${256 + 30}" cy="${470 + slabH}" rx="230" ry="60" fill="#000" fill-opacity="0.22"/>`;

  // right column
  const X = 620;
  const colW = OG_W - X - 56;
  let y = 92;
  const out: string[] = [];
  out.push(`<rect x="${X}" y="${y - 30}" width="${textWidth(p.category.toUpperCase(), 17, true) + 34}" height="38" rx="19" fill="${SIGN}" fill-opacity="0.12" stroke="${SIGN}" stroke-opacity="0.6" stroke-width="1.5"/>`);
  out.push(`<text x="${X + 17}" y="${y - 5}" font-family="Geist" font-weight="600" font-size="17" letter-spacing="1.5" fill="${SIGN}">${esc(p.category.toUpperCase())}</text>`);
  y += 42;
  const name = fitText(p.name, [72, 66, 60, 54, 48, 42, 36], colW, 2, true);
  for (const line of name.lines) {
    y += name.size * 0.98;
    out.push(`<text x="${X - 2}" y="${y}" font-family="Geist" font-weight="700" font-size="${name.size}" letter-spacing="${-name.size * 0.025}" fill="${CHALK}">${esc(line)}</text>`);
  }
  y += 16;
  const tag = wrap(p.tagline, 30, colW, 3);
  for (const line of tag) {
    y += 38;
    out.push(`<text x="${X}" y="${y}" font-family="Geist" font-size="30" fill="${CHALK}" fill-opacity="0.82">${esc(line)}</text>`);
  }
  y += 44;
  const where = [p.region, p.country].filter(Boolean).join(", ");
  const byline = `${p.ownerName}  ·  ${where}`;
  out.push(`<circle cx="${X + 8}" cy="${y - 8}" r="6" fill="${SCREEN}"/>`);
  out.push(`<text x="${X + 24}" y="${y}" font-family="Geist" font-weight="600" font-size="24" fill="${SCREEN}">${esc(wrap(byline, 24, colW - 24, 1, true)[0])}</text>`);

  if (p.metric && y < 440) {
    const my = Math.max(y + 34, 400);
    const label = wrap(p.metric.label, 21, colW - 40, 1)[0];
    const vSize = 50;
    out.push(`<rect x="${X}" y="${my}" width="${colW}" height="104" rx="18" fill="${CHALK}" fill-opacity="0.04" stroke="${CHALK}" stroke-opacity="0.22" stroke-width="1.5"/>`);
    out.push(`<text x="${X + 24}" y="${my + 60}" font-family="Geist" font-weight="700" font-size="${vSize}" fill="${SIGN}" letter-spacing="-1">${esc(p.metric.value)}</text>`);
    const lx = X + 24 + textWidth(p.metric.value, vSize, true) + 18;
    out.push(`<text x="${lx}" y="${my + 48}" font-family="Geist" font-weight="600" font-size="21" fill="${CHALK}">${esc(label)}</text>`);
    out.push(`<text x="${lx}" y="${my + 76}" font-family="Geist" font-size="17" fill="${CHALK}" fill-opacity="0.55">as of ${esc(fmtDate(p.metric.asOf))}</text>`);
  }

  // footer: wordmark + url + votes
  const fy = OG_H - 40;
  out.push(wordmark(X, fy, 30));
  const url = `${host}/p/${room.slug}`;
  const urlSize = textWidth(url, 17) > colW - 220 ? 14 : 17;
  out.push(`<text x="${OG_W - 56}" y="${fy - 4}" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="${urlSize}" fill="${CHALK}" fill-opacity="0.6">${esc(url)}</text>`);
  if (room.netVotes > 0) {
    const vx = ax + 8;
    out.push(`<g transform="translate(${vx} 30)">
      <rect width="${textWidth(String(room.netVotes), 22, true) + 58}" height="40" rx="20" fill="${INK}" stroke="${SIGN}" stroke-width="2"/>
      <path d="M17 26 L26 12 L35 26 Z" fill="${SIGN}"/>
      <text x="44" y="28" font-family="Geist" font-weight="700" font-size="22" fill="${SIGN}">${room.netVotes}</text>
    </g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
  ${cardBackground(OG_W, OG_H, ax + artW / 2, ay + 300 * S)}
  <rect x="${X - 34}" y="0" width="${OG_W - X + 34}" height="${OG_H}" fill="${INK}" fill-opacity="0.55"/>
  <path d="M${X - 34} 40 L${X - 34} ${OG_H - 40}" stroke="${CHALK}" stroke-opacity="0.12" stroke-width="2" stroke-dasharray="6 8"/>
  <g transform="translate(${ax} ${ay}) scale(${S})">
    ${shadow}
    ${slab}
    ${uri ? `<image href="${uri}" x="0" y="0" width="512" height="512" preserveAspectRatio="none"/>` : `<polygon points="256,256 512,384 256,512 0,384" fill="${INK}" stroke="${CHALK}" stroke-width="4"/>`}
  </g>
  ${out.join("\n  ")}
  <rect x="3" y="3" width="${OG_W - 6}" height="${OG_H - 6}" rx="22" fill="none" stroke="${CHALK}" stroke-opacity="0.14" stroke-width="2"/>
</svg>`;
}

/** 1200x630 card of the whole world. */
export async function worldCardSvg(rooms: ShareRoom[], art: Map<string, RoomArt>, host: string): Promise<string> {
  const b = worldBounds(rooms);
  const area = { x: 30, y: 64, w: OG_W - 60, h: OG_H - 76 };
  const scale = Math.min(area.w / b.w, area.h / b.h);
  const ox = area.x + (area.w - b.w * scale) / 2 - b.x * scale;
  const oy = area.y + (area.h - b.h * scale) / 2 - b.y * scale;
  const layer = await mapLayer(rooms, art, b, scale, { labels: true, grid: false });
  const countries = new Set(rooms.map((r) => r.profile.country)).size;
  const stats = `${rooms.length} room${rooms.length === 1 ? "" : "s"} open  ·  ${countries} countr${countries === 1 ? "y" : "ies"}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
  ${cardBackground(OG_W, OG_H, OG_W / 2, OG_H * 0.62)}
  <g transform="translate(${ox} ${oy}) scale(${scale})">${layer}</g>
  ${wordmark(48, 76, 44)}
  <text x="50" y="112" font-family="Geist" font-size="22" fill="${CHALK}" fill-opacity="0.78">A world where any business can open a room.</text>
  <text x="${OG_W - 48}" y="62" text-anchor="end" font-family="Geist" font-weight="600" font-size="20" fill="${SCREEN}">${esc(stats)}</text>
  <text x="${OG_W - 48}" y="92" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="17" fill="${CHALK}" fill-opacity="0.55">${esc(host)}</text>
  <rect x="3" y="3" width="${OG_W - 6}" height="${OG_H - 6}" rx="22" fill="none" stroke="${CHALK}" stroke-opacity="0.14" stroke-width="2"/>
</svg>`;
}

/** Map snapshot of an arbitrary view. outW/outH in px; view in world units. */
export async function snapshotSvg(rooms: ShareRoom[], art: Map<string, RoomArt>, view: View, outW: number, outH: number, host: string): Promise<string> {
  const scale = outW / view.w;
  const layer = await mapLayer(rooms, art, view, scale, { labels: true, grid: true });
  const wmSize = Math.max(14, Math.min(26, outW / 48));
  const hostSize = wmSize * 0.62;
  const wmX = outW - wmSize * 6.6 - 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">
  <defs>
    <radialGradient id="vig" cx="50%" cy="50%" r="75%">
      <stop offset="0.6" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
    </radialGradient>
  </defs>
  <rect width="${outW}" height="${outH}" fill="${INK}"/>
  <g transform="scale(${scale}) translate(${-view.x} ${-view.y})">${layer}</g>
  <rect width="${outW}" height="${outH}" fill="url(#vig)"/>
  <g opacity="0.72">
    ${wordmark(wmX, outH - 18 - hostSize * 1.4, wmSize)}
    <text x="${outW - 16}" y="${outH - 14}" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="${hostSize}" fill="${CHALK}" fill-opacity="0.75">${esc(host)}</text>
  </g>
</svg>`;
}

/** Transparent hero: the room art standing on its concept-10 slab (for posters / print). */
export async function roomHeroSvg(room: ShareRoom, art: RoomArt | undefined, px = 1024): Promise<string> {
  const SL = Math.max(SLAB_HEIGHT, 46);
  const h = 512 + room.tiles * SL;
  const uri = await roomArtDataUri(art, px);
  const k = px / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${Math.round(h * k)}" viewBox="0 0 512 ${h}">
  ${slabFaces({ x: 0, y: 384 }, { x: 256, y: 512 }, { x: 512, y: 384 }, SL, room.tiles, 4)}
  ${uri ? `<image href="${uri}" x="0" y="0" width="512" height="512" preserveAspectRatio="none"/>` : `<polygon points="256,256 512,384 256,512 0,384" fill="#D8CDB9" stroke="${INK}" stroke-width="4"/>`}
</svg>`;
}
