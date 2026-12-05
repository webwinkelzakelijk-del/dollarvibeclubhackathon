import "server-only";
import fs from "node:fs";
import path from "node:path";
import { renderAsync, type ResvgRenderOptions } from "@resvg/resvg-js";
import { PNG } from "pngjs";
import type { Mainframe } from "./profile";
import { FLOOR, FLOOR_POLYGON, PALETTE, ROOM_CANVAS, SLAB_HEIGHT } from "./room-template";

/**
 * Server-side room preview: the agent's art composited on the world canvas, with the
 * slab the world renderer draws under it, ghost neighbour tiles and the declared
 * mainframe hotspot outlined. Returned to agents as an MCP image so they can SEE
 * their room and iterate, and served as PNG by /api/v1/drafts/:id/preview.png.
 *
 * Also runs pixel checks against the template (background transparency, stuff drawn
 * below the floor, empty mainframe box) and returns actionable warnings.
 */

// Geist (OFL) ships inside next; resolved at runtime, not traced by the bundler.
const FONT_CANDIDATES = [path.join(/*turbopackIgnore: true*/ process.cwd(), "node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf")];
const fontFiles = FONT_CANDIDATES.filter((f) => {
  try {
    return fs.existsSync(/*turbopackIgnore: true*/ f);
  } catch {
    return false;
  }
});

function fontOptions(): ResvgRenderOptions["font"] {
  const fam = fontFiles.length ? "Geist" : undefined;
  return {
    loadSystemFonts: true,
    fontFiles,
    defaultFontFamily: fam,
    sansSerifFamily: fam,
    defaultFontSize: 14,
  };
}

export type PreviewChecks = {
  coverage: number; // share of canvas pixels that are painted
  floorCoverage: number; // share of the floor diamond that is painted
  belowFloorPixels: number; // painted pixels below the floor's lower edges
  opaqueBackground: boolean;
  mainframeCoverage: number | null; // share of the mainframe box that is painted
};

export type RoomPreview = {
  png: Buffer;
  width: number;
  height: number;
  checks: PreviewChecks | null;
  warnings: string[];
};

const W = ROOM_CANVAS.width;
const H = ROOM_CANVAS.height;

/** y of the floor's lower edge at canvas x (left->bottom->right). */
function lowerEdgeY(x: number): number {
  return x <= FLOOR.bottom.x ? FLOOR.left.y + (x / FLOOR.bottom.x) * (FLOOR.bottom.y - FLOOR.left.y) : FLOOR.bottom.y - ((x - FLOOR.bottom.x) / (FLOOR.right.x - FLOOR.bottom.x)) * (FLOOR.bottom.y - FLOOR.right.y);
}
/** y of the floor's upper edge at canvas x (left->top->right). */
function upperEdgeY(x: number): number {
  return x <= FLOOR.top.x ? FLOOR.left.y - (x / FLOOR.top.x) * (FLOOR.left.y - FLOOR.top.y) : FLOOR.top.y + ((x - FLOOR.top.x) / (FLOOR.right.x - FLOOR.top.x)) * (FLOOR.right.y - FLOOR.top.y);
}

/** Render the room art alone at native 512x512 to RGBA. */
export async function rasterizeRoomSvg(svg: string): Promise<{ png: Buffer; rgba: Buffer }> {
  const img = await renderAsync(svg, { fitTo: { mode: "width", value: W }, font: fontOptions(), logLevel: "off" });
  return { png: Buffer.from(img.asPng()), rgba: Buffer.from(img.pixels) };
}

function decodePng(png: Buffer): { rgba: Buffer; width: number; height: number } | null {
  try {
    const p = PNG.sync.read(png);
    return { rgba: p.data, width: p.width, height: p.height };
  } catch {
    return null;
  }
}

function analyse(rgba: Buffer, mainframe: Mainframe | null): { checks: PreviewChecks; violations: Buffer | null } {
  const A = (x: number, y: number) => rgba[(y * W + x) * 4 + 3];
  const painted = (x: number, y: number) => A(x, y) > 24;
  let total = 0;
  let floorTotal = 0;
  let floorPainted = 0;
  let below = 0;
  const mask = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = painted(x, y);
      if (p) total++;
      const lo = lowerEdgeY(x + 0.5);
      const up = upperEdgeY(x + 0.5);
      if (y + 0.5 >= up && y + 0.5 <= lo) {
        floorTotal++;
        if (p) floorPainted++;
      }
      // 3px tolerance for anti-aliased outlines on the floor edge
      if (p && y > lo + 3) {
        below++;
        const i = (y * W + x) * 4;
        mask[i] = 255;
        mask[i + 1] = 70;
        mask[i + 2] = 70;
        mask[i + 3] = 200;
      }
    }
  }
  const corner = (cx: number, cy: number) => {
    let n = 0;
    for (let y = cy; y < cy + 6; y++) for (let x = cx; x < cx + 6; x++) if (A(x, y) > 200) n++;
    return n === 36;
  };
  const opaqueBackground = corner(0, 0) && corner(W - 6, 0) && corner(0, H - 6) && corner(W - 6, H - 6);

  let mainframeCoverage: number | null = null;
  if (mainframe) {
    const x0 = Math.max(0, Math.floor(mainframe.x));
    const y0 = Math.max(0, Math.floor(mainframe.y));
    const x1 = Math.min(W, Math.ceil(mainframe.x + mainframe.w));
    const y1 = Math.min(H, Math.ceil(mainframe.y + mainframe.h));
    let n = 0;
    let t = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        t++;
        if (painted(x, y)) n++;
      }
    mainframeCoverage = t ? n / t : 0;
  }
  return {
    checks: {
      coverage: total / (W * H),
      floorCoverage: floorTotal ? floorPainted / floorTotal : 0,
      belowFloorPixels: opaqueBackground ? 0 : below,
      opaqueBackground,
      mainframeCoverage,
    },
    violations: !opaqueBackground && below > 40 ? mask : null,
  };
}

function warningsFor(c: PreviewChecks, mainframe: Mainframe | null): string[] {
  const w: string[] = [];
  if (c.coverage < 0.01) w.push("The art is (almost) empty. Check that shapes have a fill or stroke and sit inside the 512x512 viewBox.");
  if (c.opaqueBackground) w.push("The background is not transparent. Remove the full-canvas background rect: only the floor diamond and the props should be painted.");
  if (!c.opaqueBackground && c.belowFloorPixels > 40)
    w.push(
      `${c.belowFloorPixels} painted pixels sit below the floor diamond (highlighted red). Do not draw slab thickness, walls or shadows under the floor's lower edges (0,384)->(256,512)->(512,384); the world draws the slab.`,
    );
  if (!c.opaqueBackground && c.floorCoverage < 0.6) w.push(`Only ${Math.round(c.floorCoverage * 100)}% of the floor diamond is painted. Fill the floor polygon 256,256 512,384 256,512 0,384 with your floor texture/colour.`);
  if (mainframe) {
    if (mainframe.x + mainframe.w > W || mainframe.y + mainframe.h > H) w.push("The mainframe box extends past the 512x512 canvas. Keep x+w and y+h within 512.");
    if (c.mainframeCoverage !== null && c.mainframeCoverage < 0.15)
      w.push("The mainframe box (dashed teal) is mostly empty. Move/resize it so it wraps the computer/terminal/screen you drew.");
  }
  return w;
}

export const DEFAULT_BRAND = "#F2C06B";
const HEX = /^#[0-9a-fA-F]{6}$/;
export const safeBrand = (c?: string | null) => (c && HEX.test(c) ? c : DEFAULT_BRAND);

/**
 * The world's night plinth under the floor: dark glass sides and a thin light edge in the
 * room's brand colour (gold fallback), with a soft reflection on the navy ground.
 */
function plinthSvg(S: number, brand: string): string {
  const L = FLOOR.left;
  const Bm = FLOOR.bottom;
  const R = FLOOR.right;
  const T = FLOOR.top;
  return `<defs>
    <linearGradient id="pl-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26303C"/><stop offset="1" stop-color="#121820"/></linearGradient>
    <linearGradient id="pl-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#19212B"/><stop offset="1" stop-color="#0C1117"/></linearGradient>
    <filter id="pl-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter>
    <filter id="pl-glow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3.5"/></filter>
  </defs>
  <polygon points="${L.x},${L.y + S + 6} ${Bm.x},${Bm.y + S + 6} ${R.x},${R.y + S + 6} ${Bm.x},${Bm.y + S - 40}" fill="${brand}" opacity="0.22" filter="url(#pl-blur)"/>
  <polygon points="${L.x},${L.y} ${Bm.x},${Bm.y} ${Bm.x},${Bm.y + S} ${L.x},${L.y + S}" fill="url(#pl-l)"/>
  <polygon points="${Bm.x},${Bm.y} ${R.x},${R.y} ${R.x},${R.y + S} ${Bm.x},${Bm.y + S}" fill="url(#pl-r)"/>
  <polyline points="${L.x},${L.y + S} ${Bm.x},${Bm.y + S} ${R.x},${R.y + S}" fill="none" stroke="${brand}" stroke-opacity="0.35" stroke-width="1.2"/>
  <line x1="${Bm.x}" y1="${Bm.y}" x2="${Bm.x}" y2="${Bm.y + S}" stroke="#F4F1E9" stroke-opacity="0.12" stroke-width="1"/>
  <polygon points="${T.x},${T.y} ${R.x},${R.y} ${Bm.x},${Bm.y} ${L.x},${L.y}" fill="none" stroke="${brand}" stroke-width="5" opacity="0.5" filter="url(#pl-glow)"/>`;
}

/** The plinth's front light edge, drawn over the art so it reads crisp. */
function plinthEdgeSvg(brand: string): string {
  const L = FLOOR.left;
  const Bm = FLOOR.bottom;
  const R = FLOOR.right;
  return `<polyline points="${L.x},${L.y} ${Bm.x},${Bm.y} ${R.x},${R.y}" fill="none" stroke="${brand}" stroke-width="5" opacity="0.55" filter="url(#pl-glow)"/>
  <polyline points="${L.x},${L.y} ${Bm.x},${Bm.y} ${R.x},${R.y}" fill="none" stroke="${brand}" stroke-width="1.8" stroke-linejoin="round"/>`;
}

export type PreviewInput = {
  art: { kind: "svg"; svg: string } | { kind: "png"; png: Buffer };
  mainframe?: Mainframe | null;
  label?: string; // e.g. "DRAFT · v3"
  title?: string; // business name
  /** Brand primary colour (#RRGGBB) for the plinth edge; falls back to gold. */
  brand?: string | null;
  /** Output width in px (default 600; keep small for 512 MiB instances). */
  width?: number;
};

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function renderRoomPreview(input: PreviewInput): Promise<RoomPreview> {
  const mainframe = input.mainframe ?? null;
  let roomPng: Buffer;
  let rgba: Buffer | null = null;
  if (input.art.kind === "svg") {
    const r = await rasterizeRoomSvg(input.art.svg);
    roomPng = r.png;
    rgba = r.rgba;
  } else {
    roomPng = input.art.png;
    const d = decodePng(roomPng);
    if (d && d.width === W && d.height === H) rgba = d.rgba;
  }

  let checks: PreviewChecks | null = null;
  let violationsPng: Buffer | null = null;
  if (rgba) {
    const a = analyse(rgba, mainframe);
    checks = a.checks;
    if (a.violations) {
      const p = new PNG({ width: W, height: H });
      a.violations.copy(p.data);
      violationsPng = PNG.sync.write(p);
    }
  }
  const warnings = checks ? warningsFor(checks, mainframe) : [];

  // Composite stage. Room canvas sits at (0,0)-(512,512) in these coordinates.
  const vb = { x: -84, y: -64, w: 680, h: 640 };
  const S = SLAB_HEIGHT;
  const ghost = (dx: number, dy: number) =>
    `<polygon points="${[FLOOR.top, FLOOR.right, FLOOR.bottom, FLOOR.left].map((p) => `${p.x + dx},${p.y + dy}`).join(" ")}" fill="#121922" stroke="#2A3442" stroke-width="1.2" opacity="0.7"/>`;
  const dots: string[] = [];
  for (let y = vb.y + 16; y < vb.y + vb.h; y += 32) for (let x = vb.x + 16; x < vb.x + vb.w; x += 32) dots.push(`<circle cx="${x}" cy="${y}" r="0.9" fill="#1A222D"/>`);
  const brand = safeBrand(input.brand);

  const mf = mainframe
    ? `<g>
        <rect x="${mainframe.x}" y="${mainframe.y}" width="${mainframe.w}" height="${mainframe.h}" rx="4" fill="${PALETTE.screens}" fill-opacity="0.08" stroke="${PALETTE.screens}" stroke-width="2" stroke-dasharray="7 5"/>
        <rect x="${mainframe.x}" y="${Math.max(-56, mainframe.y - 22)}" width="92" height="18" rx="4" fill="${PALETTE.screens}"/>
        <text x="${mainframe.x + 46}" y="${Math.max(-56, mainframe.y - 22) + 13}" text-anchor="middle" font-family="Geist, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2" fill="${PALETTE.canvas}">MAINFRAME</text>
      </g>`
    : "";

  const title = input.title ? esc(input.title.slice(0, 40)) : "Room preview";
  const label = esc((input.label ?? "PREVIEW").slice(0, 32));
  const warnBadge = warnings.length
    ? `<g><rect x="${vb.x + vb.w - 150}" y="${vb.y + 52}" width="134" height="22" rx="11" fill="#3A1E22" stroke="#FF6B6B" stroke-width="1.2"/><text x="${vb.x + vb.w - 83}" y="${vb.y + 67}" text-anchor="middle" font-family="Geist, sans-serif" font-size="11.5" fill="#FFB4B4">${warnings.length} check${warnings.length > 1 ? "s" : ""} to fix</text></g>`
    : `<g><rect x="${vb.x + vb.w - 150}" y="${vb.y + 52}" width="134" height="22" rx="11" fill="#173029" stroke="${PALETTE.screens}" stroke-width="1.2"/><text x="${vb.x + vb.w - 83}" y="${vb.y + 67}" text-anchor="middle" font-family="Geist, sans-serif" font-size="11.5" fill="${PALETTE.screens}">template checks ok</text></g>`;

  const composite = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${vb.w}" height="${vb.h}">
  <rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="${PALETTE.canvas}"/>
  ${dots.join("")}
  ${ghost(-256, -128)}${ghost(256, -128)}${ghost(-256, 128)}${ghost(256, 128)}
  <!-- night plinth drawn by the world renderer: dark glass + brand-coloured light edge -->
  ${plinthSvg(S, brand)}
  <polygon points="${FLOOR_POLYGON}" fill="#151C25" stroke="${PALETTE.shadows}" stroke-width="1" stroke-dasharray="4 6"/>
  <image x="0" y="0" width="${W}" height="${H}" xlink:href="data:image/png;base64,${roomPng.toString("base64")}"/>
  ${plinthEdgeSvg(brand)}
  ${violationsPng ? `<image x="0" y="0" width="${W}" height="${H}" xlink:href="data:image/png;base64,${violationsPng.toString("base64")}"/>` : ""}
  ${mf}
  <text x="${vb.x + 20}" y="${vb.y + 30}" font-family="Geist, sans-serif" font-size="12" font-weight="700" letter-spacing="2.4" fill="${PALETTE.signs}">VIBE TRIBE · ${label}</text>
  <circle cx="${vb.x + vb.w - 160}" cy="${vb.y + 63}" r="5" fill="${brand}" stroke="#F4F1E9" stroke-opacity="0.5"/>
  <text x="${vb.x + 20}" y="${vb.y + 54}" font-family="Geist, sans-serif" font-size="20" font-weight="600" fill="${PALETTE.outline}">${title}</text>
  ${warnBadge}
  <text x="${vb.x + 20}" y="${vb.y + vb.h - 16}" font-family="Geist, sans-serif" font-size="10.5" fill="#6E7C8A">512×512 canvas · neighbour plots shown dim · plinth + brand edge added by the world</text>
</svg>`;

  const outW = input.width ?? 600;
  const img = await renderAsync(composite, { fitTo: { mode: "width", value: outW }, font: fontOptions(), logLevel: "off" });
  return { png: Buffer.from(img.asPng()), width: img.width, height: img.height, checks, warnings };
}
