import "server-only";
import { TILE_W, TILE_H, cellTop, roomArtBox, worldToCell } from "@/lib/iso";
import { PALETTE, PLAZA_CELLS, SLAB_HEIGHT } from "@/lib/room-template";
import { brandTone } from "../brand";
import type { RoomArt, ShareRoom } from "./data";
import { cacheKey, cachedRaster } from "./cache";
import { esc, fitText, logoDataUri, roomArtDataUri, roomArtPng, textWidth, wrap } from "./resvg";

/**
 * Night look ("expo pavilions"): calm navy ground, identical dark-glass plinths with a thin light
 * edge in each brand's colour, warm light pooling under the brand. The world is neutral; the brand
 * is the colour.
 */
const { canvas: INK, outline: CHALK, signs: SIGN, screens: SCREEN } = PALETTE;
const FACE_L = "#0A0E14";
const FACE_R = "#1B2430";

/** World-units plinth thickness per tower tile (SLAB_HEIGHT is in 512-canvas px). */
const SLAB_W = SLAB_HEIGHT * (TILE_W / 512);

export type View = { x: number; y: number; w: number; h: number };
type P = { x: number; y: number };

/* ------------------------------------------------------------------ */
/* brand bits                                                          */
/* ------------------------------------------------------------------ */

/** The vibetribe mark: a little glass plinth with a lit screen. Drawn in a 40x40 box. */
export function logoMark(x: number, y: number, size: number): string {
  const s = size / 40;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M2 13 L2 20 L20 29 L20 22 Z" fill="${FACE_L}" stroke="${CHALK}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M38 13 L38 20 L20 29 L20 22 Z" fill="${FACE_R}" stroke="${CHALK}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M20 4 L38 13 L20 22 L2 13 Z" fill="#141B25" stroke="${SIGN}" stroke-width="2.2" stroke-linejoin="round"/>
    <rect x="15" y="5" width="10" height="7" rx="1.5" fill="${SCREEN}"/>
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

function cardBackground(w: number, h: number, glowX: number, glowY: number, glow: string): string {
  const lines: string[] = [];
  const step = 64;
  for (let i = -h * 2; i < w + h; i += step) {
    lines.push(`M${i} 0 L${i + h * 2} ${h}`);
    lines.push(`M${i} ${h} L${i + h * 2} 0`);
  }
  return `<defs>
    <radialGradient id="glow" cx="${glowX}" cy="${glowY}" r="${Math.max(w, h) * 0.5}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${glow}" stop-opacity="0.26"/>
      <stop offset="0.5" stop-color="${glow}" stop-opacity="0.06"/>
      <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0C1118"/>
      <stop offset="1" stop-color="${INK}"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky)"/>
  <path d="${lines.join(" ")}" stroke="${CHALK}" stroke-opacity="0.03" stroke-width="1.2" fill="none"/>
  <rect width="${w}" height="${h}" fill="url(#glow)"/>`;
}

/** A soft glowing line: three passes (halo, glow, core). Cheap; no filters. */
function glowLine(d: string, color: string, sw: number, strength = 1): string {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${0.1 * strength}" stroke-width="${sw * 5}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="${color}" stroke-opacity="${0.28 * strength}" stroke-width="${sw * 2.4}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/**
 * Dark-glass plinth under a floor diamond (L, B, R = left, bottom, right floor vertices).
 * `tiles` stacked segments; `edge` = brand light along the top rim and a fainter one along the base.
 */
export function plinthFaces(L: P, B: P, R: P, tileH: number, tiles: number, sw: number, edge: string): string {
  const h = tiles * tileH;
  const out: string[] = [];
  out.push(`<path d="M${L.x} ${L.y} L${B.x} ${B.y} L${B.x} ${B.y + h} L${L.x} ${L.y + h} Z" fill="${FACE_L}"/>`);
  out.push(`<path d="M${B.x} ${B.y} L${R.x} ${R.y} L${R.x} ${R.y + h} L${B.x} ${B.y + h} Z" fill="${FACE_R}"/>`);
  // glass sheen on the right face
  out.push(
    `<path d="M${B.x} ${B.y} L${B.x + (R.x - B.x) * 0.35} ${B.y + (R.y - B.y) * 0.35} L${B.x + (R.x - B.x) * 0.2} ${B.y + (R.y - B.y) * 0.2 + h} L${B.x} ${B.y + h} Z" fill="${CHALK}" fill-opacity="0.04"/>`,
  );
  let seams = "";
  for (let i = 1; i < tiles; i++) {
    const d = i * tileH;
    seams += `M${L.x} ${L.y + d} L${B.x} ${B.y + d} L${R.x} ${R.y + d} `;
  }
  if (seams) out.push(glowLine(seams, edge, sw * 0.6, 0.6));
  out.push(`<path d="M${L.x} ${L.y} L${L.x} ${L.y + h} L${B.x} ${B.y + h} L${R.x} ${R.y + h} L${R.x} ${R.y} M${B.x} ${B.y} L${B.x} ${B.y + h}" fill="none" stroke="${CHALK}" stroke-opacity="0.35" stroke-width="${sw * 0.7}" stroke-linejoin="round"/>`);
  out.push(glowLine(`M${L.x} ${L.y + h} L${B.x} ${B.y + h} L${R.x} ${R.y + h}`, edge, sw * 0.7, 0.55));
  out.push(glowLine(`M${L.x} ${L.y} L${B.x} ${B.y} L${R.x} ${R.y}`, edge, sw));
  return `<g>${out.join("")}</g>`;
}

/** Light pooling on the ground in front of a plinth. */
function lightPool(cx: number, cy: number, rx: number, ry: number, color: string, id: string): string {
  return `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rx}" gradientTransform="translate(${cx} ${cy}) scale(1 ${ry / rx}) translate(${-cx} ${-cy})" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${color}" stop-opacity="0.38"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </radialGradient>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`;
}

/* ------------------------------------------------------------------ */
/* world pieces (world coordinates, see src/lib/iso.ts)                */
/* ------------------------------------------------------------------ */

function roomPlinth(r: ShareRoom, sw: number): string {
  const b = roomArtBox(r.x, r.y);
  const edge = brandTone(r.profile).onDark;
  // floor diamond in world units: canvas left (0,384)/2 → (0,192), bottom (128,256), right (256,192)
  return plinthFaces({ x: b.left, y: b.top + 192 }, { x: b.left + 128, y: b.top + 256 }, { x: b.left + 256, y: b.top + 192 }, SLAB_W, r.tiles, sw, edge);
}

function roomPool(r: ShareRoom): string {
  const b = roomArtBox(r.x, r.y);
  const edge = brandTone(r.profile).primary;
  return lightPool(b.left + 128, b.top + 256 + r.tiles * SLAB_W + 4, 150, 46, edge, `pool-${r.id}`);
}

function plazaWorld(sw: number): string {
  const T = cellTop(0, 0);
  const R = cellTop(2, 0);
  const B = cellTop(2, 2);
  const L = cellTop(0, 2);
  const c = { x: (T.x + B.x) / 2, y: (T.y + B.y) / 2 };
  const inset = (p: P, k: number) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k });
  const ring = [T, R, B, L].map((p) => inset(p, 0.74));
  const ring2 = [T, R, B, L].map((p) => inset(p, 0.34));
  const pts = (a: P[]) => a.map((p) => `${p.x},${p.y}`).join(" ");
  const loop = (a: P[]) => `M${a.map((p) => `${p.x} ${p.y}`).join(" L")} Z`;
  let grid = "";
  for (let i = 1; i < 8; i++) {
    const a = cellTop(i / 4, 0);
    const b = cellTop(i / 4, 2);
    const d = cellTop(0, i / 4);
    const e = cellTop(2, i / 4);
    grid += `M${a.x} ${a.y} L${b.x} ${b.y} M${d.x} ${d.y} L${e.x} ${e.y} `;
  }
  // a slim arch over the fountain (front leg + back leg + curve), warm light
  const archL = { x: c.x - 70, y: c.y + 2 };
  const archR = { x: c.x + 70, y: c.y - 2 };
  const arch = `M${archL.x} ${archL.y} C${archL.x} ${c.y - 120} ${archR.x} ${c.y - 124} ${archR.x} ${archR.y}`;
  return `<g stroke-linejoin="round">
    ${lightPool(c.x, c.y + 40, 300, 120, SIGN, "pool-plaza")}
    ${plinthFaces(L, B, R, SLAB_W, 1, sw, "#F7E6C4")}
    <polygon points="${pts([T, R, B, L])}" fill="#151C26"/>
    <path d="${grid}" stroke="${CHALK}" stroke-opacity="0.07" stroke-width="${sw * 0.6}" fill="none"/>
    ${glowLine(loop(ring), SIGN, sw * 0.7, 0.7)}
    <polygon points="${pts(ring2)}" fill="#101720" stroke="${CHALK}" stroke-opacity="0.25" stroke-width="${sw * 0.7}"/>
    <ellipse cx="${c.x}" cy="${c.y}" rx="${TILE_W * 0.19}" ry="${TILE_H * 0.19}" fill="${SCREEN}" fill-opacity="0.55" stroke="${SCREEN}" stroke-width="${sw}"/>
    <ellipse cx="${c.x}" cy="${c.y - 2}" rx="${TILE_W * 0.07}" ry="${TILE_H * 0.07}" fill="#D7F3EF" fill-opacity="0.9"/>
    ${glowLine(arch, "#F7E6C4", sw * 1.6, 0.9)}
    <text x="${c.x}" y="${c.y - 70}" text-anchor="middle" font-family="Geist" font-weight="600" font-size="15" fill="${CHALK}">Vibe Tribe</text>
    <text x="${c.x}" y="${c.y - 55}" text-anchor="middle" font-family="Geist" font-weight="600" font-size="7.5" letter-spacing="2" fill="${CHALK}" fill-opacity="0.7">TRIBE CENTER</text>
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
    d += `M${T.x} ${T.y + 8} L${T.x + TILE_W / 2 - 16} ${T.y + TILE_H / 2} L${T.x} ${T.y + TILE_H - 8} L${T.x - TILE_W / 2 + 16} ${T.y + TILE_H / 2} Z `;
  }
  return d ? `<path d="${d}" fill="${CHALK}" fill-opacity="0.015" stroke="${CHALK}" stroke-opacity="0.22" stroke-width="${sw * 0.8}" stroke-dasharray="${sw * 5} ${sw * 4}"/>` : "";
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
  return `<path d="${d}" stroke="${CHALK}" stroke-opacity="0.04" stroke-width="${sw}" fill="none"/>`;
}

function labelWorld(r: ShareRoom, scale: number): string {
  const b = roomArtBox(r.x, r.y);
  const tone = brandTone(r.profile);
  const cx = b.left + 128;
  const fs = Math.min(30, Math.max(12, 11 / scale));
  const name = r.profile.name.length > 22 ? `${r.profile.name.slice(0, 21)}…` : r.profile.name;
  const tw = textWidth(name, fs, true);
  const dot = fs * 0.32;
  const padX = fs * 0.75;
  const hgt = fs * 1.65;
  const w = tw + padX * 2 + dot * 2.6;
  // inside the room's own floor diamond, near its front (bottom) corner
  const y = b.top + 256 - hgt - Math.max(8, hgt * 0.35);
  const x0 = cx - w / 2;
  return `<g>
    <rect x="${x0}" y="${y}" width="${w}" height="${hgt}" rx="${hgt / 2}" fill="${INK}" fill-opacity="0.82" stroke="${tone.onDark}" stroke-opacity="0.85" stroke-width="${Math.max(1, fs / 12)}"/>
    <circle cx="${x0 + padX + dot * 0.6}" cy="${y + hgt / 2}" r="${dot}" fill="${tone.onDark}"/>
    <text x="${x0 + padX + dot * 2.6}" y="${y + hgt * 0.68}" font-family="Geist" font-weight="600" font-size="${fs}" fill="${CHALK}">${esc(name)}</text>
  </g>`;
}

/** World-space bounds of everything (plaza + rooms + plinths + labels). */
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
  return b.left - 30 < view.x + view.w && b.left + b.width + 30 > view.x && b.top < view.y + view.h && bottom > view.y;
}

export function roomsInView(rooms: ShareRoom[], view: View): ShareRoom[] {
  return rooms.filter((r) => intersects(view, r));
}

/**
 * The map: ground, open lots, plaza, rooms on brand-lit plinths, name signs — as an SVG fragment
 * in world coords. `scale` = output px per world unit (raster size of each room + stroke widths).
 */
export async function mapLayer(rooms: ShareRoom[], art: Map<string, RoomArt>, view: View, scale: number, opts: { labels?: boolean; grid?: boolean } = {}): Promise<string> {
  const sw = Math.max(1.4, 1.0 / scale);
  const visible = roomsInView(rooms, view).sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);
  const px = Math.min(512, TILE_W * scale); // the art canvas is 512: never rasterize rooms larger
  const parts: string[] = [];
  if (opts.grid !== false) parts.push(groundGrid(view, sw * 0.8));
  parts.push(openLots(rooms, sw));
  for (const r of visible) parts.push(roomPool(r));
  const behind = visible.filter((r) => r.x + r.y < 1);
  const front = visible.filter((r) => r.x + r.y >= 1);
  const drawRoom = async (r: ShareRoom) => {
    // map tiles come in 3 sizes and are cached per version: later snapshots reuse them
    const bucket = px <= 128 ? 128 : px <= 256 ? 256 : 512;
    const png = await cachedRaster(cacheKey("tile", r.versionId, bucket), () => roomArtPng(art.get(r.versionId), bucket));
    const uri = png ? `data:image/png;base64,${png.toString("base64")}` : null;
    const b = roomArtBox(r.x, r.y);
    let s = roomPlinth(r, sw);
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
/** hero renders use a chunkier plinth than the map */
const CARD_SLAB = Math.max(SLAB_HEIGHT, 46);

/** 1200x630 Open Graph card for one room, in the brand's colours. */
export async function roomCardSvg(room: ShareRoom, art: RoomArt | undefined, host: string): Promise<string> {
  const p = room.profile;
  const tone = brandTone(p);
  const slabH = room.tiles * CARD_SLAB;
  const totalH = 512 + slabH;
  const S = Math.min(1.06, 560 / totalH);
  const artW = 512 * S;
  const ax = 40 + (540 - artW) / 2;
  const ay = (OG_H - totalH * S) / 2 + 4;
  const [uri, logo] = await Promise.all([roomArtDataUri(art, artW * 1.5), logoDataUri(tone.logo, 112)]);

  const plinth = plinthFaces({ x: 0, y: 384 }, { x: 256, y: 512 }, { x: 512, y: 384 }, CARD_SLAB, room.tiles, 4, tone.onDark);
  const pool = lightPool(256, 512 + slabH + 8, 330, 70, tone.primary, "pool-card");

  const X = 620;
  const colW = OG_W - X - 56;
  let y = 92;
  const out: string[] = [];
  let chipX = X;
  if (logo) {
    out.push(`<rect x="${X}" y="${y - 44}" width="56" height="56" rx="14" fill="#FFFFFF" fill-opacity="0.06" stroke="${CHALK}" stroke-opacity="0.18" stroke-width="1.5"/>`);
    out.push(`<image href="${logo}" x="${X + 8}" y="${y - 36}" width="40" height="40" preserveAspectRatio="xMidYMid meet"/>`);
    chipX = X + 72;
  }
  const chip = p.category.toUpperCase();
  out.push(`<rect x="${chipX}" y="${y - 35}" width="${textWidth(chip, 16, true) + 44}" height="38" rx="19" fill="${tone.onDark}" fill-opacity="0.12" stroke="${tone.onDark}" stroke-opacity="0.55" stroke-width="1.5"/>`);
  out.push(`<circle cx="${chipX + 19}" cy="${y - 16}" r="5" fill="${tone.onDark}"/>`);
  out.push(`<text x="${chipX + 32}" y="${y - 10}" font-family="Geist" font-weight="600" font-size="16" letter-spacing="1.5" fill="${tone.onDark}">${esc(chip)}</text>`);
  y += 40;
  const name = fitText(p.name, [72, 66, 60, 54, 48, 42, 36], colW, 2, true);
  for (const line of name.lines) {
    y += name.size * 0.98;
    out.push(`<text x="${X - 2}" y="${y}" font-family="Geist" font-weight="700" font-size="${name.size}" letter-spacing="${-name.size * 0.025}" fill="${CHALK}">${esc(line)}</text>`);
  }
  y += 14;
  for (const line of wrap(p.tagline, 29, colW, 3)) {
    y += 38;
    out.push(`<text x="${X}" y="${y}" font-family="Geist" font-size="29" fill="${CHALK}" fill-opacity="0.8">${esc(line)}</text>`);
  }
  y += 42;
  const where = [p.region, p.country].filter(Boolean).join(", ");
  out.push(`<text x="${X}" y="${y}" font-family="Geist" font-weight="600" font-size="23" fill="${CHALK}" fill-opacity="0.62">${esc(wrap(`${p.ownerName}  ·  ${where}`, 23, colW, 1, true)[0])}</text>`);

  if (p.metric && y < 440) {
    const my = Math.max(y + 32, 396);
    const label = wrap(p.metric.label, 21, colW - 40, 1)[0];
    const vSize = 48;
    out.push(`<rect x="${X}" y="${my}" width="${colW}" height="100" rx="18" fill="${CHALK}" fill-opacity="0.035" stroke="${CHALK}" stroke-opacity="0.16" stroke-width="1.5"/>`);
    out.push(`<rect x="${X}" y="${my + 22}" width="4" height="56" rx="2" fill="${tone.onDark}"/>`);
    out.push(`<text x="${X + 26}" y="${my + 66}" font-family="Geist" font-weight="700" font-size="${vSize}" fill="${CHALK}" letter-spacing="-1">${esc(p.metric.value)}</text>`);
    const lx = X + 26 + textWidth(p.metric.value, vSize, true) + 18;
    out.push(`<text x="${lx}" y="${my + 46}" font-family="Geist" font-weight="600" font-size="21" fill="${CHALK}">${esc(label)}</text>`);
    out.push(`<text x="${lx}" y="${my + 74}" font-family="Geist" font-size="17" fill="${CHALK}" fill-opacity="0.5">as of ${esc(fmtDate(p.metric.asOf))}</text>`);
  }

  const fy = OG_H - 40;
  out.push(wordmark(X, fy, 28));
  const url = `${host}/p/${room.slug}`;
  const urlSize = textWidth(url, 17) > colW - 220 ? 14 : 17;
  out.push(`<text x="${OG_W - 56}" y="${fy - 3}" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="${urlSize}" fill="${CHALK}" fill-opacity="0.55">${esc(url)}</text>`);
  if (room.netVotes > 0) {
    out.push(`<g transform="translate(${ax + 8} 30)">
      <rect width="${textWidth(String(room.netVotes), 22, true) + 58}" height="40" rx="20" fill="${INK}" fill-opacity="0.8" stroke="${CHALK}" stroke-opacity="0.3" stroke-width="1.5"/>
      <path d="M17 26 L26 12 L35 26 Z" fill="${SIGN}"/>
      <text x="44" y="28" font-family="Geist" font-weight="700" font-size="22" fill="${CHALK}">${room.netVotes}</text>
    </g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
  ${cardBackground(OG_W, OG_H, ax + artW / 2, ay + 330 * S, tone.primary)}
  <rect x="${X - 34}" y="0" width="${OG_W - X + 34}" height="${OG_H}" fill="${INK}" fill-opacity="0.6"/>
  <defs><linearGradient id="rule" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone.onDark}" stop-opacity="0"/><stop offset="0.5" stop-color="${tone.onDark}" stop-opacity="0.7"/><stop offset="1" stop-color="${tone.onDark}" stop-opacity="0"/></linearGradient></defs>
  <rect x="${X - 35}" y="40" width="2" height="${OG_H - 80}" fill="url(#rule)"/>
  <g transform="translate(${ax} ${ay}) scale(${S})">
    ${pool}
    ${plinth}
    ${uri ? `<image href="${uri}" x="0" y="0" width="512" height="512" preserveAspectRatio="none"/>` : `<polygon points="256,256 512,384 256,512 0,384" fill="#151C26"/>`}
  </g>
  ${out.join("\n  ")}
  <rect x="3" y="3" width="${OG_W - 6}" height="${OG_H - 6}" rx="22" fill="none" stroke="${CHALK}" stroke-opacity="0.12" stroke-width="2"/>
</svg>`;
}

/** 1200x630 card of the whole district. */
export async function worldCardSvg(rooms: ShareRoom[], art: Map<string, RoomArt>, host: string): Promise<string> {
  const b = worldBounds(rooms);
  const area = { x: 30, y: 118, w: OG_W - 60, h: OG_H - 124 };
  const scale = Math.min(area.w / b.w, area.h / b.h);
  const ox = area.x + (area.w - b.w * scale) / 2 - b.x * scale;
  const oy = area.y + (area.h - b.h * scale) / 2 - b.y * scale;
  const layer = await mapLayer(rooms, art, b, scale, { labels: true, grid: false });
  const countries = new Set(rooms.map((r) => r.profile.country)).size;
  const stats = `${rooms.length} business${rooms.length === 1 ? "" : "es"} open  ·  ${countries} countr${countries === 1 ? "y" : "ies"}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
  ${cardBackground(OG_W, OG_H, OG_W / 2, OG_H * 0.6, SIGN)}
  <g transform="translate(${ox} ${oy}) scale(${scale})">${layer}</g>
  ${wordmark(48, 76, 44)}
  <text x="50" y="112" font-family="Geist" font-size="22" fill="${CHALK}" fill-opacity="0.75">The business district any brand can open a room in.</text>
  <text x="${OG_W - 48}" y="62" text-anchor="end" font-family="Geist" font-weight="600" font-size="20" fill="${CHALK}">${esc(stats)}</text>
  <text x="${OG_W - 48}" y="92" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="17" fill="${CHALK}" fill-opacity="0.5">${esc(host)}</text>
  <rect x="3" y="3" width="${OG_W - 6}" height="${OG_H - 6}" rx="22" fill="none" stroke="${CHALK}" stroke-opacity="0.12" stroke-width="2"/>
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
  <g opacity="0.7">
    ${wordmark(wmX, outH - 18 - hostSize * 1.4, wmSize)}
    <text x="${outW - 16}" y="${outH - 14}" text-anchor="end" font-family="Geist Mono" font-weight="500" font-size="${hostSize}" fill="${CHALK}" fill-opacity="0.75">${esc(host)}</text>
  </g>
</svg>`;
}

/** Transparent hero: the room standing on its brand-lit glass plinth (posters / print). */
export async function roomHeroSvg(room: ShareRoom, art: RoomArt | undefined, px = 1024): Promise<string> {
  const tone = brandTone(room.profile);
  const h = 512 + room.tiles * CARD_SLAB + 70;
  const uri = await roomArtDataUri(art, px);
  const k = px / 640;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${Math.round(h * k)}" viewBox="-64 0 640 ${h}">
  ${lightPool(256, 512 + room.tiles * CARD_SLAB + 10, 300, 52, tone.primary, "pool-hero")}
  ${plinthFaces({ x: 0, y: 384 }, { x: 256, y: 512 }, { x: 512, y: 384 }, CARD_SLAB, room.tiles, 4, tone.onDark)}
  ${uri ? `<image href="${uri}" x="0" y="0" width="512" height="512" preserveAspectRatio="none"/>` : `<polygon points="256,256 512,384 256,512 0,384" fill="#151C26"/>`}
</svg>`;
}
