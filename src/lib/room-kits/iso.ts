/**
 * Isometric drawing kit for room kits. Everything is drawn on the 512x512 room template:
 *
 *   P(u, v, h) = (256 + 256u - 256v, 256 + 128u + 128v - h)
 *   u: 0..1 along the floor edge top -> right, v: 0..1 along top -> left, h: px above the floor.
 *
 * Key light from the upper left: box tops are lightest, the left-visible face (v = v1, facing
 * south-west) is mid, the right-visible face (u = u1, facing south-east) is darkest.
 */
export type Pt = [number, number];

export const P = (u: number, v: number, h = 0): Pt => [256 + 256 * u - 256 * v, 256 + 128 * u + 128 * v - h];
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const pts = (...ps: Pt[]) => ps.map(([x, y]) => `${r1(x)},${r1(y)}`).join(" ");
export const LINE = "#1B222C";

/* ---------------------------------- colour --------------------------------- */

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0xf2c06b;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]: [number, number, number]): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
/** t > 0 lightens toward white, t < 0 darkens toward a deep navy (keeps the night palette). */
export const shade = (c: string, t: number) => (t >= 0 ? mix(c, "#FFFFFF", t) : mix(c, "#0B1016", -t));
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Readable ink on top of a colour. */
export const onColor = (hex: string) => (luminance(hex) > 0.45 ? "#10151D" : "#FFFFFF");
export const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

/* ---------------------------------- shapes --------------------------------- */

type BoxOpts = { stroke?: string; sw?: number; top?: string; left?: string; right?: string; cls?: string };

/** Solid box from (u0,v0) to (u1,v1), h0..h1, auto-shaded from one base colour. */
export function box(u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, color: string, o: BoxOpts = {}): string {
  const top = pts(P(u0, v0, h1), P(u1, v0, h1), P(u1, v1, h1), P(u0, v1, h1));
  const left = pts(P(u0, v1, h0), P(u1, v1, h0), P(u1, v1, h1), P(u0, v1, h1));
  const right = pts(P(u1, v0, h0), P(u1, v1, h0), P(u1, v1, h1), P(u1, v0, h1));
  const st = o.stroke ?? LINE;
  const sw = o.sw ?? 1;
  return `<g${o.cls ? ` class="${o.cls}"` : ""} stroke="${st}" stroke-width="${sw}" stroke-linejoin="round" stroke-opacity="0.55"><polygon points="${left}" fill="${o.left ?? color}"/><polygon points="${right}" fill="${o.right ?? shade(color, -0.18)}"/><polygon points="${top}" fill="${o.top ?? shade(color, 0.14)}"/></g>`;
}

/** Plane at constant u (parallel to the back-left wall), spanning v0..v1 and h0..h1. */
export const quadU = (u: number, v0: number, v1: number, h0: number, h1: number) => pts(P(u, v1, h0), P(u, v0, h0), P(u, v0, h1), P(u, v1, h1));
/** Plane at constant v (parallel to the back-right wall), spanning u0..u1 and h0..h1. */
export const quadV = (v: number, u0: number, u1: number, h0: number, h1: number) => pts(P(u0, v, h0), P(u1, v, h0), P(u1, v, h1), P(u0, v, h1));
/** Floor rectangle (h = 0 or a raised surface). */
export const quadH = (u0: number, u1: number, v0: number, v1: number, h = 0) => pts(P(u0, v0, h), P(u1, v0, h), P(u1, v1, h), P(u0, v1, h));

/** Soft contact shadow cast down-right on the floor. */
export function shadow(u0: number, u1: number, v0: number, v1: number, len = 0.06, opacity = 0.14): string {
  return `<polygon points="${pts(P(u0, v1), P(u1, v1), P(u1, v0), P(u1 + len, v0 + len * 0.25), P(u1 + len, v1 + len * 0.25), P(u0 + len * 0.6, v1 + len * 0.25))}" fill="#0B1016" opacity="${opacity}"/>`;
}

/** Vertical cylinder (stool, pot, pedestal). r in floor units. */
export function cyl(u: number, v: number, r: number, h0: number, h1: number, color: string, topColor?: string): string {
  const [cx, yb] = P(u, v, h0);
  const yt = P(u, v, h1)[1];
  const rx = r * 362;
  const ry = r * 181;
  return `<g stroke="${LINE}" stroke-width="1" stroke-opacity="0.5"><path d="M${r1(cx - rx)} ${r1(yt)} L${r1(cx - rx)} ${r1(yb)} A${r1(rx)} ${r1(ry)} 0 0 0 ${r1(cx + rx)} ${r1(yb)} L${r1(cx + rx)} ${r1(yt)} Z" fill="${color}"/><ellipse cx="${r1(cx)}" cy="${r1(yt)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${topColor ?? shade(color, 0.16)}"/></g>`;
}

/** Round table: top disc on a slim stem. */
export function roundTable(u: number, v: number, r: number, h: number, top = "#F4F1E9"): string {
  return `${cyl(u, v, 0.012, 0, h - 2, "#2A323D")}${cyl(u, v, r, h - 3, h, shade(top, -0.12), top)}`;
}

/** Simple chair. facing "v" = seat back on the far (v0) side, "u" = back on the u0 side. */
export function chair(u: number, v: number, color: string, facing: "u" | "v" = "v"): string {
  const s = 0.035;
  const seat = box(u - s, u + s, v - s, v + s, 14, 19, color);
  const back = facing === "v" ? box(u - s, u + s, v - s, v - s + 0.012, 19, 38, color) : box(u - s, u - s + 0.012, v - s, v + s, 19, 38, color);
  const legs = `<line x1="${r1(P(u, v, 0)[0])}" y1="${r1(P(u, v, 0)[1])}" x2="${r1(P(u, v, 14)[0])}" y2="${r1(P(u, v, 14)[1])}" stroke="#2A323D" stroke-width="2"/>`;
  return facing === "v" ? `${legs}${back}${seat}` : `${legs}${back}${seat}`;
}

/** Potted plant with a soft round canopy. */
export function plant(u: number, v: number, s = 1, leaf = "#4E8F6E"): string {
  const [x, y] = P(u, v);
  const pot = cyl(u, v, 0.03 * s, 0, 22 * s, "#E9E4DA", "#5B4632");
  return `${pot}<g stroke="${LINE}" stroke-width="0.8" stroke-opacity="0.35">
    <path d="M${r1(x)} ${r1(y - 22 * s)} L${r1(x)} ${r1(y - 44 * s)}" stroke="#5B4632" stroke-width="2" stroke-opacity="1"/>
    <circle cx="${r1(x - 9 * s)}" cy="${r1(y - 52 * s)}" r="${r1(12 * s)}" fill="${shade(leaf, -0.15)}"/>
    <circle cx="${r1(x + 9 * s)}" cy="${r1(y - 56 * s)}" r="${r1(13 * s)}" fill="${leaf}"/>
    <circle cx="${r1(x - 1 * s)}" cy="${r1(y - 69 * s)}" r="${r1(11 * s)}" fill="${shade(leaf, 0.18)}"/>
  </g>`;
}

/** Elegant standing human silhouette for scale. */
export function person(u: number, v: number, color = "#1B222C", h = 50): string {
  const [x, y] = P(u, v);
  return `<g fill="${color}"><ellipse cx="${r1(x + 4)}" cy="${r1(y + 1)}" rx="9" ry="3" fill="#0B1016" opacity="0.18"/><circle cx="${r1(x)}" cy="${r1(y - h + 4)}" r="4.3"/><path d="M${r1(x - 5.6)} ${r1(y - h + 10)} Q${r1(x)} ${r1(y - h + 7)} ${r1(x + 5.6)} ${r1(y - h + 10)} L${r1(x + 4.6)} ${r1(y - 17)} L${r1(x + 3)} ${r1(y)} L${r1(x + 0.8)} ${r1(y)} L${r1(x)} ${r1(y - 15)} L${r1(x - 0.8)} ${r1(y)} L${r1(x - 3)} ${r1(y)} L${r1(x - 4.6)} ${r1(y - 17)} Z"/></g>`;
}

/** Text laid on a plane of constant u (back-left wall): reads up-right. */
export function textU(text: string, u: number, v: number, h: number, size: number, fill: string, o: { weight?: number; anchor?: "start" | "middle" | "end"; spacing?: number; opacity?: number } = {}): string {
  const [x, y] = P(u, v, h);
  return `<text transform="matrix(1,-0.5,0,1,${r1(x)},${r1(y)})" text-anchor="${o.anchor ?? "middle"}" font-family="Inter, Geist, Arial, sans-serif" font-size="${r1(size)}" font-weight="${o.weight ?? 600}" letter-spacing="${o.spacing ?? 0.4}" fill="${fill}"${o.opacity != null ? ` opacity="${o.opacity}"` : ""}>${esc(text)}</text>`;
}
/** Text laid on a plane of constant v (back-right wall): reads down-right. */
export function textV(text: string, u: number, v: number, h: number, size: number, fill: string, o: { weight?: number; anchor?: "start" | "middle" | "end"; spacing?: number; opacity?: number } = {}): string {
  const [x, y] = P(u, v, h);
  return `<text transform="matrix(1,0.5,0,1,${r1(x)},${r1(y)})" text-anchor="${o.anchor ?? "middle"}" font-family="Inter, Geist, Arial, sans-serif" font-size="${r1(size)}" font-weight="${o.weight ?? 600}" letter-spacing="${o.spacing ?? 0.4}" fill="${fill}"${o.opacity != null ? ` opacity="${o.opacity}"` : ""}>${esc(text)}</text>`;
}

/** Wall screen / frame on the back-right wall (constant v), with optional inner content colour. */
export function screenV(v: number, u0: number, u1: number, h0: number, h1: number, screen: string, cls = ""): string {
  const inset = 0.012;
  return `<polygon points="${quadV(v, u0, u1, h0, h1)}" fill="#151B23" stroke="${LINE}" stroke-width="1"/><polygon${cls ? ` class="${cls}"` : ""} points="${quadV(v, u0 + inset, u1 - inset, h0 + 4, h1 - 4)}" fill="${screen}"/>`;
}
/** Wall screen / frame on the back-left wall (constant u). */
export function screenU(u: number, v0: number, v1: number, h0: number, h1: number, screen: string, cls = ""): string {
  const inset = 0.012;
  return `<polygon points="${quadU(u, v0, v1, h0, h1)}" fill="#151B23" stroke="${LINE}" stroke-width="1"/><polygon${cls ? ` class="${cls}"` : ""} points="${quadU(u, v0 + inset, v1 - inset, h0 + 4, h1 - 4)}" fill="${screen}"/>`;
}

/** A line segment between two iso points. */
export const seg = (a: Pt, b: Pt, stroke: string, w = 1, extra = "") => `<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}" stroke="${stroke}" stroke-width="${w}"${extra}/>`;
