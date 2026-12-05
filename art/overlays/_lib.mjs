// Shared helpers for the animated SVG overlay layers.
// Anchors come from the Blender render (art/renders/<slug>.json): planar rectangles
// are stored as affine frames (orthographic camera => a rectangle maps to a
// parallelogram exactly), so overlays are drawn flat in a local W x H box and
// placed with one matrix().

export const C = {
  canvas: "#10151D",
  outline: "#F4F1E9",
  signs: "#F2C06B",
  screens: "#72C6BD",
  shadows: "#566675",
  ink: "#141B26",
  red: "#E2574C",
  pink: "#E98AA8",
  blue: "#4E7FD1",
  purple: "#8D6BD6",
  green: "#5FA36A",
};

export const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
export const SANS = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

const r = (n) => Math.round(n * 1000) / 1000;

/** matrix() that maps a local W x H drawing onto the anchor quad. */
export function matrixFor(a, W, H) {
  return `matrix(${r(a.u[0] / W)} ${r(a.u[1] / W)} ${r(a.v[0] / H)} ${r(a.v[1] / H)} ${r(a.o[0])} ${r(a.o[1])})`;
}

let clipN = 0;
/** Place `inner` (drawn in a local W x H box) on quad anchor `a`, clipped to the box. */
export function onQuad(a, W, H, inner, { clip = true, id, cls = "", mask = true } = {}) {
  if (!a) throw new Error("missing quad anchor");
  const cid = id || `q${++clipN}`;
  const clipDef = clip ? `<clipPath id="${cid}"><rect width="${W}" height="${H}"/></clipPath>` : "";
  const g = `<g transform="${matrixFor(a, W, H)}"${cls ? ` class="${cls}"` : ""}>${clipDef}<g${clip ? ` clip-path="url(#${cid})"` : ""}>${inner}</g></g>`;
  // vtMask = visible pixels of the rendered screens, so props in front stay in front
  return mask ? `<g mask="url(#vtMask)">${g}</g>` : g;
}

/** Map a local point (lx, ly) of a W x H box on quad anchor a to canvas coords. */
export function quadPoint(a, W, H, lx, ly) {
  return [r(a.o[0] + (a.u[0] * lx) / W + (a.v[0] * ly) / H), r(a.o[1] + (a.u[1] * lx) / W + (a.v[1] * ly) / H)];
}

let gradN = 0;
/** Soft radial glow (no filters: cheap to animate). Returns { defs, el }. */
export function glow(x, y, rx, color, { ry, opacity = 0.55, cls = "" } = {}) {
  const id = `gl${++gradN}`;
  const defs = `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset=".45" stop-color="${color}" stop-opacity="${r(opacity * 0.35)}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  const el = `<ellipse${cls ? ` class="${cls}"` : ""} cx="${r(x)}" cy="${r(y)}" rx="${r(rx)}" ry="${r(ry ?? rx)}" fill="url(#${id})"/>`;
  return { defs, el };
}

/** Shared CSS: transform-box fix + reduced-motion opt-out. */
export const BASE_CSS = `:where([class]:not([transform])){transform-box:fill-box}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

export function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Deterministic pseudo-random (mulberry32) for scattered particles. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Floor-diamond test (512 room canvas): is (x, y) inside the floor? */
export function onFloor(x, y, S = 512) {
  return Math.abs(x - S / 2) / (S / 2) + Math.abs(y - (3 * S) / 4) / (S / 4) <= 1;
}
