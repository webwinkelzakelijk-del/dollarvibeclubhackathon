/**
 * Lane K (city) — vector building generator. PURE (no React, no DOM): the same SVG string is used
 * on the map (RoomExterior), in the building designer preview, and server-side (resvg) for the
 * MCP `design_building` preview PNG.
 *
 * Coordinates: the host's 256x256 room-art box for the cell (floor diamond: top 128,128 /
 * right 256,192 / bottom 128,256 / left 0,192). The building stands on an inset footprint and
 * overflows upward; the SVG's viewBox extends above the box (see VIEW).
 *
 * Light comes from the upper-left: the left (front-left) face is lit, the right face is in shade.
 * Night: lit windows + facade darkening are driven by the host's CSS var --d (0 night .. 1 day)
 * in the browser; server renders pass an explicit `daylight`.
 */
import type { Building } from "@/lib/profile";
import { towerTiles } from "@/lib/room-template";

export type BuildingStyle = Building["style"];
export type Rooftop = Building["rooftop"];

export type ResolvedBuilding = {
  style: BuildingStyle;
  baseFloors: number;
  floors: number; // base floors + vote growth (excluding the ground floor)
  facade: string;
  accent: string;
  signText: string;
  rooftop: Rooftop;
  logo: string | null;
  /** 3D only: LED accent colour when it must differ from the facade (neighbour hue separation) */
  led?: string;
};

type ProfileLike = {
  name: string;
  category?: string;
  brand?: { primary?: string; accent?: string; logo?: string };
  building?: Partial<Building>;
};

/** Pick a sensible style from the business category when no building spec exists. */
export function styleForCategory(category = ""): BuildingStyle {
  const c = category.toLowerCase();
  if (/(ai|tech|saas|software|cloud|dev|fintech|finance|bank|crypto|data|deploy|infra)/.test(c)) return "glass-tower";
  if (/(media|creator|youtube|video|music|podcast|stream|film|studio|photo)/.test(c)) return "studio";
  if (/(food|coffee|cafe|restaurant|retail|shop|store|beauty|fashion|florist|bakery|fitness|health|wellness)/.test(c)) return "storefront";
  if (/(design|creative|maker|craft|art|agency|brand|architecture)/.test(c)) return "brick-loft";
  if (/(education|community|culture|museum|history|nonprofit|charity|school|library|club)/.test(c)) return "landmark";
  return "office";
}

const ROOF_FOR: Record<BuildingStyle, Rooftop> = {
  "glass-tower": "antenna",
  office: "flat",
  "brick-loft": "terrace",
  storefront: "garden",
  studio: "billboard",
  landmark: "dome",
};

export function resolveBuilding(p: ProfileLike, netVotes = 0): ResolvedBuilding {
  const b = p.building ?? {};
  const style = (b.style as BuildingStyle) ?? styleForCategory(p.category);
  const baseFloors = clampInt(b.floors ?? 2, 1, 6);
  return {
    style,
    baseFloors,
    floors: Math.min(12, baseFloors + towerTiles(netVotes) - 1),
    facade: b.facade ?? p.brand?.primary ?? "#F2C06B",
    accent: b.accent ?? p.brand?.accent ?? "#F4F1E9",
    signText: (b.signText ?? p.name).toUpperCase().slice(0, 24),
    rooftop: (b.rooftop as Rooftop) ?? ROOF_FOR[style],
    logo: b.logoOnFacade === false ? null : (p.brand?.logo ?? null),
  };
}

/* ------------------------------------ colour ------------------------------------ */
function rgb(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "f2c06b";
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function hex([r, g, b]: [number, number, number]): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a);
  const B = rgb(b);
  return hex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
const shade = (c: string, t: number) => (t < 0 ? mix(c, "#0b0f16", -t) : mix(c, "#ffffff", t));
function luma(c: string): number {
  const [r, g, b] = rgb(c);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/* ----------------------------------- geometry ----------------------------------- */
/** SVG viewport relative to the 256x256 box: extends 340px above it for tall buildings. */
export const VIEW = { x: -24, y: -340, w: 304, h: 640 } as const;
const CX = 128;
const CY = 192;
const S = 0.64; // footprint scale inside the cell (the rest is sidewalk + street)
const HW = 128 * S; // 81.9
const HH = 64 * S; // 41
const GH = 32; // ground floor height
const FLOOR_H: Record<BuildingStyle, number> = { "glass-tower": 22, office: 24, "brick-loft": 26, storefront: 25, studio: 26, landmark: 28 };

type P = [number, number];
const L = (z: number): P => [CX - HW, CY - z];
const B = (z: number): P => [CX, CY + HH - z];
const R = (z: number): P => [CX + HW, CY - z];
const T = (z: number): P => [CX, CY - HH - z];
const pts = (...p: P[]) => p.map(([x, y]) => `${r1(x)},${r1(y)}`).join(" ");
const r1 = (n: number) => Math.round(n * 10) / 10;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Local frames: u along the face (0..HW), v downward from the given height. */
const leftFrame = (z: number) => `matrix(1 0.5 0 1 ${r1(CX - HW)} ${r1(CY - z)})`;
const rightFrame = (z: number) => `matrix(1 -0.5 0 1 ${CX} ${r1(CY + HH - z)})`;

export function buildingHeight(b: ResolvedBuilding): number {
  return GH + b.floors * FLOOR_H[b.style] + roofExtra(b.rooftop);
}
function roofExtra(r: Rooftop): number {
  return r === "dome" ? 46 : r === "antenna" ? 60 : r === "billboard" ? 34 : r === "terrace" ? 12 : r === "garden" ? 14 : 4;
}

export type RenderOpts = {
  /** unique prefix for pattern ids (several buildings share one document) */
  id: string;
  /** include sign text, logo and rooftop props (near zoom) */
  detail?: boolean;
  /** explicit day/night for server renders; omit in the browser (CSS var --d drives it) */
  daylight?: number;
  /** floors that just appeared (vote growth): they animate in */
  growFrom?: number;
};

/** The full building as an <svg> string sized to VIEW (place it at box offset VIEW.x/VIEW.y). */
export function buildingSvg(b: ResolvedBuilding, o: RenderOpts): string {
  const id = o.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const detail = o.detail !== false;
  const fh = FLOOR_H[b.style];
  const top = GH + b.floors * fh;
  const st = styleColours(b);
  const night = o.daylight === undefined ? null : 1 - o.daylight;
  // browser: CSS var --d drives these; server: explicit opacities
  const lights = night === null ? `class="vtk-lights"` : `opacity="${r1(night)}"`;
  const glow = night === null ? `class="vtk-glow"` : `opacity="${r1(0.45 + 0.55 * night)}"`;
  const dark = (k: number) => (night === null ? `class="vtk-night" style="--k:${k}"` : `opacity="${r1(night * k)}"`);

  const Lf = (z0: number, z1: number) => pts(L(z0), B(z0), B(z1), L(z1));
  const Rf = (z0: number, z1: number) => pts(B(z0), R(z0), R(z1), B(z1));
  const lidPts = pts(T(top), R(top), B(top), L(top));

  const shadow = `<polygon points="${pts([CX - HW + 26, CY + 8], [CX + 26, CY + HH + 8], [CX + HW + 34, CY + 4], [CX + 34, CY - HH + 4])}" fill="#04070c" opacity=".26"/>`;

  /* 1. materials */
  const base = [
    `<polygon points="${Lf(0, GH)}" fill="${st.groundL}"/>`,
    `<polygon points="${Rf(0, GH)}" fill="${st.groundR}"/>`,
    b.floors > 0 ? `<polygon points="${Lf(GH, top)}" fill="${st.left}"/><polygon points="${Rf(GH, top)}" fill="${st.right}"/>` : "",
    b.floors > 0 ? `<polygon points="${Lf(GH, top)}" fill="url(#${id}-wl)"/><polygon points="${Rf(GH, top)}" fill="url(#${id}-wr)"/>` : "",
    // shop glass (left = entrance) + side glazing
    `<g transform="${leftFrame(GH)}"><rect x="5" y="13" width="${r1(HW - 10)}" height="${GH - 15}" fill="${st.glass}"/><rect x="${r1(HW / 2 - 6)}" y="16" width="12" height="${GH - 16}" fill="${shade(st.glass, -0.4)}"/></g>`,
    `<g transform="${rightFrame(GH)}"><rect x="6" y="13" width="${r1(HW - 12)}" height="${GH - 17}" fill="${shade(st.glass, -0.12)}"/></g>`,
    groundExtras(b, st),
    `<polygon points="${lidPts}" fill="${st.roof}"/>`,
    // soft vertical light gradient on the lit face
    `<polygon points="${Lf(0, top)}" fill="url(#${id}-sheen)"/>`,
  ].join("");

  /* 2. night darkening (materials only) */
  const darken = `<g fill="#070d18"><polygon ${dark(0.5)} points="${Lf(0, top)}"/><polygon ${dark(0.62)} points="${Rf(0, top)}"/><polygon ${dark(0.55)} points="${lidPts}"/></g>`;

  /* 3. light: windows, LED lines, holographic sign, logo, roof */
  const lit = [
    `<g ${lights}><g transform="${leftFrame(GH)}"><rect x="5" y="13" width="${r1(HW - 10)}" height="${GH - 15}" fill="${st.lit}" opacity=".7"/></g><g transform="${rightFrame(GH)}"><rect x="6" y="13" width="${r1(HW - 12)}" height="${GH - 17}" fill="${st.lit}" opacity=".5"/></g>${
      b.floors > 0 ? `<polygon points="${Lf(GH, top)}" fill="url(#${id}-ll)"/><polygon points="${Rf(GH, top)}" fill="url(#${id}-lr)"/>` : ""
    }</g>`,
    ledLines(b, st, top, fh, glow),
    styleExtras(b, st, top, fh, detail, lights, glow),
    holoSign(b, st, detail, glow),
    detail && b.logo && b.floors > 0 ? logoOnFacade(b.logo, top, fh) : "",
    roofSvg(b, st, top, detail, night, glow),
  ].join("");

  const defs = windowPatterns(id, b.style, fh, st) + `<linearGradient id="${id}-sheen" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>`;
  const grow = o.growFrom !== undefined && o.growFrom < b.floors ? ` class="vtk-grow" style="--g:${r1((GH + o.growFrom * fh + 6) / (top + 6))};transform-origin:${CX - VIEW.x}px ${CY + HH - VIEW.y}px"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" width="${VIEW.w}" height="${VIEW.h}"><defs>${defs}</defs>${shadow}<g${grow}>${base}${darken}${lit}</g></svg>`;
}

/* --------------------------------- materials --------------------------------- */
type Colours = { left: string; right: string; roof: string; groundL: string; groundR: string; glass: string; lit: string; win: string; trim: string; led: string; holo: string };
function styleColours(b: ResolvedBuilding): Colours {
  // Futuristic material language: white / glass bodies; the BRAND is the light (LEDs, holo sign).
  const brand = b.facade;
  const led = luma(brand) < 0.22 ? mix(brand, "#ffffff", 0.45) : brand;
  let body: string;
  let win = "#2c3e52";
  switch (b.style) {
    case "glass-tower":
      body = mix("#c4d6e4", brand, 0.14);
      win = mix("#5f84a3", brand, 0.12);
      break;
    case "office":
      body = mix("#eef1f4", brand, 0.07);
      break;
    case "brick-loft":
      body = mix("#d8b39b", brand, 0.22);
      win = "#33363c";
      break;
    case "storefront":
      body = mix("#f3f0ea", brand, 0.14);
      break;
    case "studio":
      body = mix("#1f2734", brand, 0.16);
      win = "#0f151d";
      break;
    case "landmark":
    default:
      body = mix("#f7f5f0", brand, 0.05);
  }
  const ground = mix(body, "#26303c", b.style === "studio" ? 0.2 : 0.42);
  return {
    left: body,
    right: shade(body, -0.22),
    roof: shade(body, b.style === "studio" ? 0.08 : 0.06),
    groundL: ground,
    groundR: shade(ground, -0.25),
    glass: mix("#22344a", brand, 0.12),
    lit: "#ffe0a3",
    win,
    trim: shade(body, -0.14),
    led,
    holo: mix(led, "#ffffff", 0.25),
  };
}

function windowPatterns(id: string, style: BuildingStyle, fh: number, st: Colours): string {
  const n = style === "glass-tower" ? 6 : style === "landmark" ? 4 : 5;
  const ww = HW / n;
  const tile = (frame: string, w: number, h: number) => `patternUnits="userSpaceOnUse" width="${r1(w)}" height="${r1(h)}" patternTransform="${frame}"`;
  const lf = leftFrame(GH);
  const rf = rightFrame(GH);
  const w = (x: number, y: number, wd: number, h: number, fill: string, extra = "") => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(wd)}" height="${r1(h)}" fill="${fill}"${extra}/>`;
  // window geometry per style (x0, y0, width, height) within one ww x fh cell
  const g: Record<BuildingStyle, [number, number, number, number]> = {
    "glass-tower": [0.6, 1.5, ww - 1.2, fh - 3],
    office: [0.5, fh * 0.24, ww - 1, fh * 0.5],
    "brick-loft": [ww * 0.22, fh * 0.18, ww * 0.56, fh * 0.62],
    storefront: [0.5, fh * 0.22, ww - 1, fh * 0.52],
    studio: [ww * 0.08, fh * 0.3, ww * 0.84, fh * 0.4],
    landmark: [ww * 0.3, fh * 0.16, ww * 0.4, fh * 0.68],
  };
  const [x0, y0, wd, h] = g[style];
  const cell = style === "glass-tower" ? `${w(x0, y0, wd, h, st.win, ` opacity=".75"`)}<path d="M${r1(ww - 0.3)} 0v${fh}" stroke="#ffffff" stroke-opacity=".35" stroke-width=".6"/>` : w(x0, y0, wd, h, st.win);
  const litOn = style === "glass-tower" ? [0, 2, 3, 4] : style === "studio" ? [0, 1, 4] : style === "landmark" ? [0, 2, 4] : [0, 1, 3, 5];
  const litCell = [0, 1, 2, 3, 4, 5].map((i) => (litOn.includes(i) ? w((i % 3) * ww + x0, Math.floor(i / 3) * fh + y0, wd, h, st.lit, ` opacity=".62"`) : "")).join("");
  return [
    `<pattern id="${id}-wl" ${tile(lf, ww, fh)}>${cell}</pattern>`,
    `<pattern id="${id}-wr" ${tile(rf, ww, fh)}>${cell}</pattern>`,
    `<pattern id="${id}-ll" ${tile(lf, ww * 3, fh * 2)}>${litCell}</pattern>`,
    `<pattern id="${id}-lr" ${tile(rf, ww * 3, fh * 2)}>${litCell}</pattern>`,
  ].join("");
}

/** Brand-coloured LED lines: floor slabs + corner edges (glow = wide faint stroke under a thin bright one). */
function ledLines(b: ResolvedBuilding, st: Colours, top: number, fh: number, glow: string): string {
  let d = `M${pts(L(GH))}L${pts(B(GH))}L${pts(R(GH))}`;
  const every = b.style === "glass-tower" ? 1 : 2;
  for (let i = every; i < b.floors; i += every) {
    const z = GH + i * fh;
    d += `M${pts(L(z))}L${pts(B(z))}L${pts(R(z))}`;
  }
  d += `M${pts(L(top))}L${pts(B(top))}L${pts(R(top))}M${pts(B(0))}L${pts(B(top))}`;
  return `<g ${glow}><path d="${d}" stroke="${st.led}" stroke-width="3.4" stroke-opacity=".28" fill="none" stroke-linecap="round"/></g><path d="${d}" stroke="${st.holo}" stroke-width="1" fill="none" stroke-linecap="round"/>`;
}

/** Holographic sign above the entrance: translucent brand panel, bright frame, glowing text. */
function holoSign(b: ResolvedBuilding, st: Colours, detail: boolean, glow: string): string {
  const w = HW - 8;
  const size = Math.max(4.6, Math.min(7.8, (w - 6) / (Math.max(3, b.signText.length) * 0.64)));
  const text = detail
    ? `<text x="${r1(HW / 2)}" y="8.6" text-anchor="middle" font-family="Geist, Inter, ui-sans-serif, system-ui, sans-serif" font-weight="700" font-size="${r1(size)}" letter-spacing=".6" fill="#ffffff">${esc(b.signText)}</text>`
    : "";
  return `<g transform="${leftFrame(GH + 1)}"><g ${glow}><rect x="3" y="0" width="${r1(w)}" height="11" rx="2" fill="none" stroke="${st.led}" stroke-width="3" stroke-opacity=".3"/></g><rect x="4" y="0.5" width="${r1(w - 2)}" height="10" rx="1.6" fill="${mix(st.led, "#0b1320", 0.55)}" fill-opacity=".86" stroke="${st.holo}" stroke-width=".9"/>${text}</g>`;
}

function groundExtras(b: ResolvedBuilding, st: Colours): string {
  if (b.style === "storefront") {
    // brand canopy over the shop window
    return `<g transform="${leftFrame(GH - 11)}"><path d="M2 0h${r1(HW - 4)}l-4 6h${r1(-(HW - 12))}z" fill="${st.led}" opacity=".95"/><path d="M2 0h${r1(HW - 4)}" stroke="#ffffff" stroke-opacity=".6" stroke-width=".8"/></g>`;
  }
  if (b.style === "landmark") {
    const cols = Array.from({ length: 5 }, (_, i) => `<rect x="${r1(6 + i * ((HW - 16) / 4))}" y="12" width="3.2" height="${GH - 12}" fill="#fbfaf6"/>`).join("");
    return `<g transform="${leftFrame(GH)}">${cols}</g>`;
  }
  return "";
}

function styleExtras(b: ResolvedBuilding, st: Colours, top: number, fh: number, detail: boolean, lights: string, glow: string): string {
  if (b.style === "studio" && detail && b.floors > 0) {
    const h = Math.min(top - GH - 8, fh * 1.7);
    return `<g transform="${rightFrame(top - 6)}"><rect x="9" y="0" width="${r1(HW - 18)}" height="${r1(h)}" rx="1.5" fill="#06090e"/><rect x="11" y="2" width="${r1(HW - 22)}" height="${r1(h - 4)}" fill="${mix(st.led, "#0b1320", 0.25)}"/><rect x="11" y="2" width="${r1(HW - 22)}" height="${r1((h - 4) / 2)}" fill="#ffffff" opacity=".12"/><g ${glow}><rect x="8" y="-1" width="${r1(HW - 16)}" height="${r1(h + 2)}" rx="2" fill="none" stroke="${st.led}" stroke-width="3" stroke-opacity=".35"/></g></g>`;
  }
  if (b.style === "glass-tower") {
    return `<polygon points="${pts(L(GH), [CX - HW + 30, CY + 15 - GH], [CX - HW + 12, CY + 6 - top], L(top))}" fill="#ffffff" opacity=".14"/>`;
  }
  if (b.style === "brick-loft") {
    return `<path d="M${pts(L(top - 3))}L${pts(B(top - 3))}L${pts(R(top - 3))}" stroke="#f6eee2" stroke-width="2" fill="none" opacity=".85"/>`;
  }
  void lights;
  return "";
}

function logoOnFacade(logo: string, top: number, fh: number): string {
  const s = Math.min(24, fh * 0.95);
  return `<g transform="${rightFrame(top - 5)}"><rect x="${r1(HW - s - 9)}" y="0" width="${r1(s + 4)}" height="${r1(s + 4)}" rx="3" fill="#ffffff"/><image href="${esc(logo)}" x="${r1(HW - s - 7)}" y="2" width="${r1(s)}" height="${r1(s)}" preserveAspectRatio="xMidYMid meet"/></g>`;
}

/* ------------------------------------- roofs ------------------------------------- */
function roofSvg(b: ResolvedBuilding, st: Colours, top: number, detail: boolean, night: number | null, glow: string): string {
  const inset = (k: number, z: number) => {
    const p = (x: number, y: number): P => [CX + (x - CX) * k, CY + (y - CY) * k - z];
    return pts(p(CX, CY - HH), p(CX + HW, CY), p(CX, CY + HH), p(CX - HW, CY));
  };
  const blink = night === null ? `class="vtk-blink"` : "";
  const cy = CY - top;
  switch (b.rooftop) {
    case "garden": {
      const trees = detail
        ? [
            [-28, -6, 9],
            [14, -12, 8],
            [26, 6, 10],
            [-6, 12, 7],
          ]
            .map(([dx, dy, r]) => `<ellipse cx="${CX + dx}" cy="${cy + dy - 4}" rx="${r}" ry="${r * 0.8}" fill="#4f8f59"/><ellipse cx="${CX + dx - 2}" cy="${cy + dy - 6}" rx="${r * 0.6}" ry="${r * 0.45}" fill="#7fc07d"/>`)
            .join("")
        : "";
      return `<polygon points="${inset(0.84, top)}" fill="#5e9a5c"/>${trees}`;
    }
    case "terrace": {
      const lamps = detail ? `<g ${glow}><path d="M${pts(L(top + 7))}L${pts(B(top + 7))}L${pts(R(top + 7))}" stroke="#ffd98f" stroke-width="1.2" stroke-dasharray="1.5 4" fill="none"/></g>` : "";
      return `<polygon points="${inset(0.86, top)}" fill="#b98f66"/><path d="M${pts(L(top + 5))}L${pts(B(top + 5))}L${pts(R(top + 5))}" stroke="#ffffff" stroke-opacity=".55" stroke-width=".8" fill="none"/>${lamps}`;
    }
    case "antenna": {
      const spire = detail
        ? `<path d="M${CX - 5} ${cy - 2}L${CX} ${cy - 62}L${CX + 5} ${cy - 2}Z" fill="${shade(st.roof, -0.12)}"/><path d="M${CX} ${cy - 2}V${cy - 62}" stroke="${st.holo}" stroke-width=".8"/><g ${glow}><circle cx="${CX}" cy="${cy - 64}" r="5" fill="${st.led}" opacity=".35"/></g><circle cx="${CX}" cy="${cy - 64}" r="2.2" fill="#ffffff" ${blink}/>`
        : "";
      return `<polygon points="${inset(0.55, top + 5)}" fill="${shade(st.roof, -0.08)}"/>${spire}`;
    }
    case "billboard": {
      const board = detail
        ? `<g transform="matrix(1 0.5 0 1 ${CX - 36} ${cy - 30})"><g ${glow}><rect x="-1.5" y="-1.5" width="${r1(HW * 0.74 + 3)}" height="25" rx="3" fill="none" stroke="${st.led}" stroke-width="3.5" stroke-opacity=".3"/></g><rect x="0" y="0" width="${r1(HW * 0.74)}" height="22" rx="2" fill="${mix(st.led, "#0b1320", 0.5)}" fill-opacity=".72" stroke="${st.holo}" stroke-width="1"/>${signTextAt(b.signText, HW * 0.74, 22)}</g><path d="M${CX - 24} ${cy + 3}v-12M${CX + 12} ${cy + 20}v-12" stroke="${st.holo}" stroke-opacity=".5" stroke-width="1"/>`
        : "";
      return board;
    }
    case "dome": {
      const dz = cy - 6;
      return `<polygon points="${inset(0.62, top + 0.5)}" fill="${shade(st.roof, -0.06)}"/><path d="M${CX - 34} ${dz}a34 17 0 0 0 68 0v-5h-68z" fill="${shade(st.roof, -0.2)}"/><path d="M${CX - 34} ${dz - 5}a34 38 0 0 1 68 0z" fill="#dff1f4" fill-opacity=".55" stroke="${st.holo}" stroke-width="1"/><path d="M${CX} ${dz - 43}v38M${CX - 22} ${dz - 33}q22 8 44 0M${CX - 31} ${dz - 18}q31 9 62 0" stroke="${st.holo}" stroke-width=".8" fill="none" opacity=".85"/><g ${glow}><path d="M${CX - 34} ${dz - 5}a34 38 0 0 1 68 0z" fill="${st.led}" opacity=".22"/></g><path d="M${CX - 22} ${dz - 24}a26 30 0 0 1 16 -15" stroke="#ffffff" stroke-width="2" fill="none" opacity=".6"/>`;
    }
    default: {
      // flat roof -> landing pad
      const pad = `<ellipse cx="${CX}" cy="${cy}" rx="34" ry="17" fill="${shade(st.roof, -0.18)}"/><ellipse cx="${CX}" cy="${cy}" rx="34" ry="17" fill="none" stroke="${st.holo}" stroke-width="1.2"/><g ${glow}><ellipse cx="${CX}" cy="${cy}" rx="34" ry="17" fill="none" stroke="${st.led}" stroke-width="4" stroke-opacity=".3"/></g>${
        detail ? `<path d="M${CX - 9} ${cy - 1.5}l6 3M${CX + 3} ${cy - 4.5}l6 3M${CX - 6} ${cy}l12 -3" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity=".85" transform="translate(0 1)"/>` : ""
      }`;
      return pad;
    }
  }
}

function signTextAt(text: string, width: number, h: number): string {
  const size = Math.max(5, Math.min(11, (width - 6) / (Math.max(3, text.length) * 0.66)));
  return `<text x="${r1(width / 2)}" y="${r1(h / 2 + size * 0.36)}" text-anchor="middle" font-family="Geist, Inter, ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="${r1(size)}" letter-spacing=".6" fill="#ffffff">${esc(text)}</text>`;
}

function clampInt(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, Math.round(Number(n) || a)));
}
