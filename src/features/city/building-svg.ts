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
  const lightsAttr = night === null ? `class="vtk-lights"` : `opacity="${r1(night)}"`;
  const nightAttr = (k: number) => (night === null ? `class="vtk-night" style="--k:${k}"` : `opacity="${r1(night * k)}"`);

  const defs = windowPatterns(id, b.style, fh, st);
  const shadow = `<polygon points="${pts([CX - HW + 26, CY + 8], [CX + 26, CY + HH + 8], [CX + HW + 34, CY + 4], [CX + 34, CY - HH + 4])}" fill="#05080d" opacity=".28"/>`;

  // ground floor
  const ground = [
    `<polygon points="${pts(L(0), B(0), B(GH), L(GH))}" fill="${st.groundL}"/>`,
    `<polygon points="${pts(B(0), R(0), R(GH), B(GH))}" fill="${st.groundR}"/>`,
    // shop glass + door (left = entrance side)
    `<g transform="${leftFrame(GH)}"><rect x="5" y="12" width="${r1(HW - 10)}" height="${GH - 14}" fill="${st.glass}"/><rect x="5" y="12" width="${r1(HW - 10)}" height="${GH - 14}" fill="${st.lit}" ${lightsAttr}/><rect x="${r1(HW / 2 - 6)}" y="14" width="12" height="${GH - 14}" fill="${shade(st.glass, -0.35)}"/><path d="M5 12h${r1(HW - 10)}" stroke="${b.accent}" stroke-width="1.4"/></g>`,
    `<g transform="${rightFrame(GH)}"><rect x="6" y="12" width="${r1(HW - 12)}" height="${GH - 16}" fill="${shade(st.glass, -0.15)}"/><rect x="6" y="12" width="${r1(HW - 12)}" height="${GH - 16}" fill="${st.lit}" ${lightsAttr} style="--o:.8"/></g>`,
    groundExtras(b, st),
    // sign band over the entrance
    `<g transform="${leftFrame(GH)}"><rect x="4" y="1.5" width="${r1(HW - 8)}" height="9" rx="1.5" fill="${st.sign}" stroke="${b.accent}" stroke-width=".8"/>${
      detail ? signText(b.signText, HW - 12, st.signInk) : ""
    }</g>`,
  ].join("");

  // body (all upper floors as one prism; floors read through the window pattern)
  const body =
    b.floors > 0
      ? [
          `<polygon points="${pts(L(GH), B(GH), B(top), L(top))}" fill="${st.left}"/>`,
          `<polygon points="${pts(B(GH), R(GH), R(top), B(top))}" fill="${st.right}"/>`,
          `<polygon points="${pts(L(GH), B(GH), B(top), L(top))}" fill="url(#${id}-wl)"/>`,
          `<polygon points="${pts(B(GH), R(GH), R(top), B(top))}" fill="url(#${id}-wr)"/>`,
          `<g ${lightsAttr}><polygon points="${pts(L(GH), B(GH), B(top), L(top))}" fill="url(#${id}-ll)"/><polygon points="${pts(B(GH), R(GH), R(top), B(top))}" fill="url(#${id}-lr)"/></g>`,
          // floor slab lines in accent
          `<path d="${floorLines(b.floors, fh)}" stroke="${st.trim}" stroke-width="1" fill="none" opacity=".75"/>`,
          // corner highlight (light edge like concept 17)
          `<path d="M${pts(B(GH))}L${pts(B(top))}" stroke="${st.edge}" stroke-width="1.2" opacity=".85"/>`,
          styleExtras(b, st, top, fh, detail, lightsAttr),
          detail && b.logo ? logoOnFacade(b.logo, top, fh) : "",
        ].join("")
      : "";

  const roof = roofSvg(b, st, top, detail, night);
  const darken = `<g fill="#0a1220"><polygon ${nightAttr(0.32)} points="${pts(L(0), B(0), B(top), L(top))}"/><polygon ${nightAttr(0.42)} points="${pts(B(0), R(0), R(top), B(top))}"/></g>`;

  const grow = o.growFrom !== undefined && o.growFrom < b.floors ? ` class="vtk-grow" style="--g:${r1((GH + o.growFrom * fh + 6) / (top + 6))};transform-origin:${CX - VIEW.x}px ${CY + HH - VIEW.y}px"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" width="${VIEW.w}" height="${VIEW.h}"><defs>${defs}</defs>${shadow}<g${grow}>${ground}${body}${darken}${roof}</g></svg>`;
}

/* --------------------------------- style colours --------------------------------- */
type Colours = { left: string; right: string; roof: string; groundL: string; groundR: string; glass: string; lit: string; win: string; trim: string; edge: string; sign: string; signInk: string };
function styleColours(b: ResolvedBuilding): Colours {
  const f = b.facade;
  let base: string;
  let glass = "#22313f";
  switch (b.style) {
    case "glass-tower":
      base = mix(f, "#8fb3cf", 0.55);
      glass = mix(f, "#1c3a52", 0.6);
      break;
    case "office":
      base = mix(f, "#ece6da", 0.62);
      break;
    case "brick-loft":
      base = mix(f, "#9a4a33", 0.55);
      break;
    case "storefront":
      base = mix(f, "#f3ece0", 0.45);
      break;
    case "studio":
      base = mix(f, "#1a2230", 0.62);
      break;
    case "landmark":
    default:
      base = mix(f, "#eee8dc", 0.75);
  }
  const ground = b.style === "glass-tower" ? mix(base, "#2a3644", 0.35) : shade(base, -0.06);
  return {
    left: base,
    right: shade(base, -0.26),
    roof: shade(base, 0.12),
    groundL: ground,
    groundR: shade(ground, -0.26),
    glass,
    lit: "#ffd48a",
    win: b.style === "glass-tower" ? shade(glass, 0.1) : b.style === "studio" ? mix(b.accent, "#0f141c", 0.55) : "#2a3644",
    trim: b.style === "studio" || b.style === "glass-tower" ? mix(b.accent, base, 0.3) : shade(base, -0.18),
    edge: luma(base) > 0.6 ? "#ffffff" : mix(b.accent, "#ffffff", 0.5),
    sign: mix(f, "#10151d", 0.55),
    signInk: "#ffffff",
  };
}

function windowPatterns(id: string, style: BuildingStyle, fh: number, st: Colours): string {
  // u spacing so windows tile the face evenly (face length HW)
  const n = style === "glass-tower" ? 6 : style === "landmark" ? 4 : 5;
  const ww = HW / n;
  const lw = (frame: string) => `patternUnits="userSpaceOnUse" width="${r1(ww)}" height="${fh}" patternTransform="${frame}"`;
  const lit = (frame: string) => `patternUnits="userSpaceOnUse" width="${r1(ww * 3)}" height="${fh * 2}" patternTransform="${frame}"`;
  const lf = leftFrame(GH);
  const rf = rightFrame(GH);
  let cell: string;
  let litCell: string;
  const w = (x: number, y: number, wd: number, h: number, fill: string, extra = "") => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(wd)}" height="${r1(h)}" fill="${fill}"${extra}/>`;
  switch (style) {
    case "glass-tower":
      cell = `${w(0, 0, ww, fh, st.win, ` opacity=".55"`)}<path d="M${r1(ww / 2)} 0v${fh}M0 ${fh - 0.5}h${r1(ww)}" stroke="${st.trim}" stroke-width=".7"/>`;
      litCell = [0, 1, 2, 3, 4, 5].map((i) => ([0, 2, 3, 4].includes(i) ? w((i % 3) * ww + 0.8, Math.floor(i / 3) * fh + 2, ww - 1.6, fh - 4, st.lit, ` opacity=".85"`) : "")).join("");
      break;
    case "brick-loft":
      cell = `${w(ww * 0.25, fh * 0.2, ww * 0.5, fh * 0.6, "#f3ead8")}${w(ww * 0.25 + 1, fh * 0.2 + 1, ww * 0.5 - 2, fh * 0.6 - 2, st.win)}`;
      litCell = [0, 1, 2, 3, 4, 5].map((i) => ([1, 3, 5].includes(i) ? w((i % 3) * ww + ww * 0.25 + 1, Math.floor(i / 3) * fh + fh * 0.2 + 1, ww * 0.5 - 2, fh * 0.6 - 2, st.lit) : "")).join("");
      break;
    case "landmark":
      cell = `${w(ww * 0.3, fh * 0.18, ww * 0.4, fh * 0.66, st.win)}<path d="M${r1(ww * 0.3)} ${r1(fh * 0.18)}q${r1(ww * 0.2)} -4 ${r1(ww * 0.4)} 0" fill="${st.win}"/>`;
      litCell = [0, 1, 2, 3, 4, 5].map((i) => ([0, 2, 4].includes(i) ? w((i % 3) * ww + ww * 0.3, Math.floor(i / 3) * fh + fh * 0.18, ww * 0.4, fh * 0.66, st.lit) : "")).join("");
      break;
    case "studio":
      cell = w(ww * 0.12, fh * 0.3, ww * 0.76, fh * 0.42, st.win);
      litCell = [0, 1, 2, 3, 4, 5].map((i) => ([0, 1, 4].includes(i) ? w((i % 3) * ww + ww * 0.12, Math.floor(i / 3) * fh + fh * 0.3, ww * 0.76, fh * 0.42, st.lit) : "")).join("");
      break;
    default: // office, storefront: ribbon windows
      cell = w(0.6, fh * 0.26, ww - 1.2, fh * 0.48, st.win);
      litCell = [0, 1, 2, 3, 4, 5].map((i) => ([0, 1, 3, 5].includes(i) ? w((i % 3) * ww + 0.6, Math.floor(i / 3) * fh + fh * 0.26, ww - 1.2, fh * 0.48, st.lit) : "")).join("");
  }
  return [
    `<pattern id="${id}-wl" ${lw(lf)}>${cell}</pattern>`,
    `<pattern id="${id}-wr" ${lw(rf)}>${cell}</pattern>`,
    `<pattern id="${id}-ll" ${lit(lf)}>${litCell}</pattern>`,
    `<pattern id="${id}-lr" ${lit(rf)}>${litCell}</pattern>`,
  ].join("");
}

function floorLines(floors: number, fh: number): string {
  let d = "";
  for (let i = 1; i < floors; i++) {
    const z = GH + i * fh;
    d += `M${pts(L(z))}L${pts(B(z))}L${pts(R(z))}`;
  }
  return d || "M0 0";
}

function signText(text: string, width: number, ink: string): string {
  const size = Math.max(4.5, Math.min(7.6, width / (Math.max(3, text.length) * 0.66)));
  return `<text x="${r1(HW / 2)}" y="8.4" text-anchor="middle" font-family="Geist, Inter, ui-sans-serif, system-ui, sans-serif" font-weight="700" font-size="${r1(size)}" letter-spacing=".5" fill="${ink}">${esc(text)}</text>`;
}

function groundExtras(b: ResolvedBuilding, st: Colours): string {
  if (b.style === "storefront") {
    // striped awning over the shop window (left face)
    const stripes = Array.from({ length: 7 }, (_, i) => `<rect x="${r1(5 + i * ((HW - 10) / 7))}" y="0" width="${r1((HW - 10) / 14)}" height="6" fill="#ffffff" opacity=".85"/>`).join("");
    return `<g transform="${leftFrame(GH - 11)}"><path d="M3 0h${r1(HW - 6)}l-3 7h${r1(-(HW - 12))}z" fill="${b.accent === "#F4F1E9" ? b.facade : b.accent}"/>${stripes}</g>`;
  }
  if (b.style === "landmark") {
    const cols = Array.from({ length: 5 }, (_, i) => `<rect x="${r1(6 + i * ((HW - 16) / 4))}" y="11" width="3.2" height="${GH - 11}" fill="#f7f3ea"/>`).join("");
    return `<g transform="${leftFrame(GH)}">${cols}</g>`;
  }
  return "";
}

function styleExtras(b: ResolvedBuilding, st: Colours, top: number, fh: number, detail: boolean, lightsAttr: string): string {
  if (b.style === "studio" && detail) {
    // LED screen on the right face, accent glow at night
    const h = Math.min(top - GH - 8, fh * 1.6);
    return `<g transform="${rightFrame(top - 6)}"><rect x="10" y="0" width="${r1(HW - 20)}" height="${r1(h)}" rx="1.5" fill="#0c1118" stroke="${b.accent}" stroke-width="1"/><rect x="12" y="2" width="${r1(HW - 24)}" height="${r1(h - 4)}" fill="${mix(b.facade, "#72c6bd", 0.35)}" opacity=".9"/><rect x="12" y="2" width="${r1(HW - 24)}" height="${r1(h - 4)}" fill="${b.facade}" ${lightsAttr}/></g>`;
  }
  if (b.style === "brick-loft") {
    // cornice
    return `<path d="M${pts(L(top - 3))}L${pts(B(top - 3))}L${pts(R(top - 3))}" stroke="#f3ead8" stroke-width="2" fill="none" opacity=".9"/>`;
  }
  if (b.style === "glass-tower") {
    // reflective sheen on the lit face
    return `<polygon points="${pts(L(GH), [CX - HW + 30, CY + 15 - GH], [CX - HW + 12, CY + 6 - top], L(top))}" fill="#ffffff" opacity=".12"/>`;
  }
  return "";
}

function logoOnFacade(logo: string, top: number, fh: number): string {
  const s = Math.min(24, fh * 0.95);
  const z = top - 5;
  return `<g transform="${rightFrame(z)}"><rect x="${r1(HW - s - 9)}" y="0" width="${r1(s + 4)}" height="${r1(s + 4)}" rx="3" fill="#ffffff"/><image href="${esc(logo)}" x="${r1(HW - s - 7)}" y="2" width="${r1(s)}" height="${r1(s)}" preserveAspectRatio="xMidYMid meet"/></g>`;
}

/* ------------------------------------- roofs ------------------------------------- */
function roofSvg(b: ResolvedBuilding, st: Colours, top: number, detail: boolean, night: number | null): string {
  const lid = `<polygon points="${pts(T(top), R(top), B(top), L(top))}" fill="${st.roof}"/>`;
  const parapet = `<polygon points="${pts(T(top), R(top), B(top), L(top))}" fill="none" stroke="${shade(st.roof, -0.2)}" stroke-width="1.6"/><path d="M${pts(L(top))}L${pts(B(top))}L${pts(R(top))}" stroke="${st.edge}" stroke-width="1" fill="none" opacity=".8"/>`;
  const inset = (k: number, z: number) => {
    const p = (x: number, y: number): P => [CX + (x - CX) * k, CY + (y - CY) * k - z];
    return pts(p(CX, CY - HH), p(CX + HW, CY), p(CX, CY + HH), p(CX - HW, CY));
  };
  const blink = night === null ? `class="vtk-blink"` : night > 0.5 ? "" : `opacity=".35"`;
  switch (b.rooftop) {
    case "garden": {
      const trees = detail
        ? [
            [-28, -6, 9],
            [14, -12, 8],
            [26, 6, 10],
            [-6, 12, 7],
          ]
            .map(([dx, dy, r]) => `<ellipse cx="${CX + dx}" cy="${CY + dy - top - 4}" rx="${r}" ry="${r * 0.8}" fill="#5f9b57"/><ellipse cx="${CX + dx - 2}" cy="${CY + dy - top - 6}" rx="${r * 0.6}" ry="${r * 0.45}" fill="#86c07a"/>`)
            .join("")
        : "";
      return `${lid}<polygon points="${inset(0.82, top)}" fill="#6f9f5f"/>${parapet}${trees}`;
    }
    case "terrace": {
      const umb = detail
        ? [
            [-20, 0],
            [18, -6],
          ]
            .map(([dx, dy]) => `<path d="M${CX + dx} ${CY + dy - top}v-12" stroke="#d9d2c4" stroke-width="1.2"/><ellipse cx="${CX + dx}" cy="${CY + dy - top - 12}" rx="11" ry="4.5" fill="${b.accent === "#F4F1E9" ? b.facade : b.accent}"/>`)
            .join("")
        : "";
      return `${lid}<polygon points="${inset(0.86, top)}" fill="#b98a5e"/>${parapet}<path d="M${pts(L(top + 6))}L${pts(B(top + 6))}L${pts(R(top + 6))}" stroke="#e8e2d6" stroke-width=".9" fill="none" opacity=".8"/>${umb}`;
    }
    case "antenna": {
      const mast = `<path d="M${CX + 10} ${CY - top - 4}v-52" stroke="#c9ced6" stroke-width="2"/><path d="M${CX + 4} ${CY - top - 30}h12M${CX + 6} ${CY - top - 42}h8" stroke="#c9ced6" stroke-width="1.2"/><circle cx="${CX + 10}" cy="${CY - top - 57}" r="2.6" fill="#ff4d4d" ${blink}/>`;
      return `${lid}<polygon points="${inset(0.55, top + 6)}" fill="${shade(st.roof, -0.1)}"/>${parapet}${detail ? mast : ""}`;
    }
    case "billboard": {
      const board = detail
        ? `<path d="M${CX - 22} ${CY - top + 4}v-14M${CX + 14} ${CY - top + 22}v-14" stroke="#9aa3ad" stroke-width="1.6"/><g transform="matrix(1 0.5 0 1 ${CX - 34} ${CY - top - 30})"><rect x="0" y="0" width="${r1(HW * 0.72)}" height="22" rx="2" fill="${st.sign}" stroke="${b.accent}" stroke-width="1"/>${signTextAt(b.signText, HW * 0.72, 22)}</g>`
        : "";
      return `${lid}${parapet}${board}`;
    }
    case "dome": {
      const dz = top + 6;
      const dome = `<polygon points="${inset(0.6, top + 0.5)}" fill="${shade(st.roof, -0.08)}"/><path d="M${CX - 34} ${CY - dz}a34 17 0 0 0 68 0v-6h-68z" fill="${shade(b.accent === "#F4F1E9" ? "#6fb3a9" : b.accent, -0.15)}"/><path d="M${CX - 34} ${CY - dz - 6}a34 36 0 0 1 68 0z" fill="${b.accent === "#F4F1E9" ? "#7cc2b8" : b.accent}"/><path d="M${CX - 22} ${CY - dz - 20}a26 30 0 0 1 18 -18" stroke="#ffffff" stroke-width="2" fill="none" opacity=".45"/><path d="M${CX} ${CY - dz - 42}v-8" stroke="#e8d7a6" stroke-width="2"/>`;
      return `${lid}${parapet}${dome}`;
    }
    default: {
      const units = detail ? `<polygon points="${inset(0.3, top + 7)}" fill="${shade(st.roof, -0.15)}"/><polygon points="${inset(0.3, top + 7)}" fill="none" stroke="${shade(st.roof, -0.3)}" stroke-width=".8" transform="translate(-18 4)"/>` : "";
      return `${lid}${parapet}${units}`;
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
