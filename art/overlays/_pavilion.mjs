// Shared overlay pieces for the branded pavilions: the lightbox sign (brand name,
// monogram, flicker-on at load then a calm breathing glow and a light sweep) and the
// kiosk screen (the mainframe: brand header + "Meet the owner").
import { C, SANS, onQuad, glow, esc } from "./_lib.mjs";

const quadCenter = (a) => [a.o[0] + (a.u[0] + a.v[0]) / 2, a.o[1] + (a.u[1] + a.v[1]) / 2];
const quadLen = (vec) => Math.hypot(vec[0], vec[1]);

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Readable ink on a brand colour. */
export const inkOn = (hex) => (luminance(hex) > 0.45 ? "#10151D" : "#FFFFFF");

export function sign(A, name, brand, { W = 254, H = 44, mono } = {}) {
  const a = A.sign;
  const ink = inkOn(brand.primary);
  const m = mono ?? name.replace(/[^A-Za-z0-9]/g, "")[0]?.toUpperCase() ?? "•";
  const fs = Math.min(H * 0.56, ((W - H - 22) / Math.max(4, name.length)) * 1.75);
  const est = name.length * fs * 0.6;
  const fit = est > W - H - 22 ? ` textLength="${W - H - 22}" lengthAdjust="spacingAndGlyphs"` : "";
  const inner = `<rect width="${W}" height="${H}" fill="${brand.primary}"/>
    <rect class="sgFlick" width="${W}" height="${H}" fill="#fff" opacity=".0"/>
    <g class="sgOn">
      <rect x="8" y="${(H - (H - 14)) / 2}" width="${H - 14}" height="${H - 14}" rx="${(H - 14) * 0.24}" fill="none" stroke="${ink}" stroke-width="2.4"/>
      <text x="${8 + (H - 14) / 2}" y="${H / 2 + (H - 14) * 0.2}" text-anchor="middle" font-family="${SANS}" font-weight="800" font-size="${((H - 14) * 0.58).toFixed(1)}" fill="${ink}">${esc(m)}</text>
      <text x="${H + 6}" y="${(H / 2 + fs * 0.36).toFixed(1)}" font-family="${SANS}" font-weight="700" font-size="${fs.toFixed(1)}" letter-spacing=".3" fill="${ink}"${fit}>${esc(name)}</text>
    </g>
    <rect class="sgSweep" x="-70" y="0" width="60" height="${H}" fill="url(#sgSheen)"/>`;
  const [cx, cy] = quadCenter(a);
  const g = glow(cx, cy, quadLen(a.u) * 0.62, brand.primary, { ry: quadLen(a.v) * 2.4, opacity: 0.5, cls: "sgGlow" });
  return {
    defs: `<linearGradient id="sgSheen" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>${g.defs}`,
    body: `${g.el}\n${onQuad(a, W, H, inner, { id: "sgClip" })}`,
    css: `
.sgOn{animation:sgOn 1.6s steps(1) 1 both}
@keyframes sgOn{0%{opacity:.15}12%{opacity:1}18%{opacity:.25}30%{opacity:1}36%{opacity:.4}44%,100%{opacity:1}}
.sgGlow{animation:sgGlow 6s ease-in-out 1.6s infinite}
@keyframes sgGlow{0%,100%{opacity:.75}50%{opacity:1}}
.sgSweep{animation:sgSweep 9s ease-in-out 2s infinite}
@keyframes sgSweep{0%,70%{transform:translateX(0)}100%{transform:translateX(${W + 140}px)}}`,
  };
}

export function kiosk(A, name, brand, { tagline = "Meet the owner" } = {}) {
  const a = A.kiosk;
  const W = 34, H = 64;
  const ink = inkOn(brand.primary);
  const m = name.replace(/[^A-Za-z0-9]/g, "")[0]?.toUpperCase() ?? "•";
  const inner = `<rect width="${W}" height="${H}" fill="#F4F7FA"/>
    <rect width="${W}" height="20" fill="${brand.primary}"/>
    <circle cx="${W / 2}" cy="20" r="7" fill="#fff" stroke="${brand.primary}" stroke-width="1.6"/>
    <text x="${W / 2}" y="22.6" text-anchor="middle" font-family="${SANS}" font-weight="800" font-size="7" fill="${brand.primary}">${esc(m)}</text>
    <text x="${W / 2}" y="35" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="${Math.min(4.6, 46 / name.length).toFixed(2)}" fill="#10151D">${esc(name)}</text>
    <rect x="6" y="39" width="22" height="1.4" rx=".7" fill="#C9D1DA"/><rect x="9" y="42.5" width="16" height="1.4" rx=".7" fill="#C9D1DA"/>
    <g class="kBtn"><rect x="4" y="49" width="26" height="8" rx="4" fill="${C.signs}"/>
    <text x="${W / 2}" y="54.6" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="3.6" fill="#10151D">${esc(tagline)}</text></g>
    <rect class="kScan" x="0" y="0" width="${W}" height="10" fill="url(#kScanG)"/>`;
  const [cx, cy] = quadCenter(a);
  const g = glow(cx, cy, quadLen(a.u) * 1.6, "#CFE7F5", { ry: quadLen(a.v) * 0.9, opacity: 0.35, cls: "kGlow" });
  return {
    defs: `<linearGradient id="kScanG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".35"/></linearGradient>${g.defs}`,
    body: `${g.el}\n${onQuad(a, W, H, inner, { id: "kClip" })}`,
    css: `
.kBtn{transform-origin:center;animation:kBtn 3s ease-in-out infinite}
@keyframes kBtn{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.kScan{animation:kScan 5s linear infinite}
@keyframes kScan{from{transform:translateY(-12px)}to{transform:translateY(70px)}}
.kGlow{animation:sgGlow 4s ease-in-out infinite}`,
  };
}

/** Combine the sign + kiosk with room-specific pieces. */
export function pavilion(meta, name, brand, extra) {
  const s = sign(meta.anchors, name, brand);
  const k = kiosk(meta.anchors, name, brand);
  return {
    css: `${s.css}\n${k.css}\n${extra.css ?? ""}`,
    defs: `${s.defs}${k.defs}${extra.defs ?? ""}`,
    body: `${extra.back ?? ""}\n${s.body}\n${extra.body ?? ""}\n${k.body}`,
  };
}
