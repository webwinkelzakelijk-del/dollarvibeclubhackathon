import type { Mainframe } from "@/lib/profile";
import { box, esc, hexToRgb, LINE, mix, onColor, P, pts, quadH, quadU, quadV, r1, seg, shade, shadow } from "./iso";

/**
 * The shared glass pavilion every kit builds on: floor, brand accent wall with the name sign,
 * a neutral (or brand) back-right wall, glass front panes with a thin brand light edge, and the
 * standing kiosk that is the room's mainframe. Kits fill in walls and furniture.
 */

export const LO = 0.06;
export const HI = 0.94;
export const WALL_H = 150;
export const T = 0.022; // wall thickness
export const IN_U = LO + T; // inner face of the back-left wall
export const IN_V = LO + T; // inner face of the back-right wall

export type FloorStyle = "stone" | "wood" | "dark" | "terrazzo";
export type RightWall = "neutral" | "brand" | "dark" | "warm";

export type KitCtx = {
  B: string; // brand primary
  A: string; // brand accent
  onB: string; // ink on brand
  name: string;
  category?: string;
  logoPng?: string; // data:image/png;base64,...
};

export type Item = { d: number; svg: string };
export type KitDraw = { wall: string; items: Item[]; front?: string };

/** Kiosk footprint (front-right). */
const K = { u0: 0.78, u1: 0.86, v0: 0.58, v1: 0.64, h: 104 };

function floorSvg(style: FloorStyle, ctx: KitCtx): string {
  const diamond = pts(P(0, 0), P(1, 0), P(1, 1), P(0, 1));
  const lines = (n: number, color: string, w = 1, both = true) => {
    const out: string[] = [];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      out.push(seg(P(0, t), P(1, t), color, w));
      if (both) out.push(seg(P(t, 0), P(t, 1), color, w));
    }
    return out.join("");
  };
  switch (style) {
    case "wood":
      return `<polygon points="${diamond}" fill="#C9A47A"/><g opacity="0.55">${lines(12, "#A9825A", 1, false)}</g>`;
    case "dark":
      return `<polygon points="${diamond}" fill="#2A313B"/><g opacity="0.8">${lines(6, "#343C47", 1)}</g>`;
    case "terrazzo": {
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const chips: string[] = [];
      const cols = [mix(ctx.B, "#E9E5DE", 0.55), "#BDB6AA", "#D8D2C8", mix(ctx.A, "#E9E5DE", 0.3)];
      for (let i = 0; i < 90; i++) {
        const [x, y] = P(0.04 + rnd() * 0.92, 0.04 + rnd() * 0.92);
        chips.push(`<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(1.4 + rnd() * 2.2)}" ry="${r1(0.8 + rnd() * 1.1)}" fill="${cols[i % cols.length]}"/>`);
      }
      return `<polygon points="${diamond}" fill="#ECE8E1"/>${chips.join("")}`;
    }
    default:
      return `<polygon points="${diamond}" fill="#ECE8E1"/><g opacity="0.9">${lines(6, "#D9D3C8", 1)}</g>`;
  }
}

function rightWallColor(kind: RightWall, ctx: KitCtx): string {
  switch (kind) {
    case "brand":
      return ctx.B;
    case "dark":
      return "#232A33";
    case "warm":
      return "#E6DDCF";
    default:
      return "#F1EEE8";
  }
}

/** Name sign (+ logo) on the brand wall, with a light sweep clipped to the sign band. */
function signSvg(ctx: KitCtx): string {
  const vMid = (IN_V + HI) / 2 + 0.01;
  const [x, y] = P(IN_U + 0.001, vMid, WALL_H - 34);
  const avail = (HI - IN_V - 0.1) * 256; // local x span usable for logo + text
  const logoW = ctx.logoPng ? 26 : 0;
  const gap = ctx.logoPng ? 8 : 0;
  let name = ctx.name.trim() || "Your business";
  const size = Math.max(11, Math.min(24, (avail - logoW - gap) / (name.length * 0.58)));
  while (name.length > 4 && name.length * 0.58 * size > avail - logoW - gap) name = name.slice(0, -2).trimEnd() + "…";
  const textW = Math.min(avail - logoW - gap, name.length * 0.58 * size);
  const total = logoW + gap + textW;
  const startX = -total / 2;
  const ink = ctx.onB;
  const cat = ctx.category?.trim();
  const catSize = Math.max(7, Math.min(9, size * 0.42));
  const logo = ctx.logoPng
    ? `<rect x="${r1(startX - 3)}" y="${r1(-size * 0.92 - 3)}" width="${logoW + 6}" height="${logoW + 6}" rx="6" fill="#FFFFFF" opacity="${ink === "#FFFFFF" ? 0.95 : 0}"/><image x="${r1(startX)}" y="${r1(-size * 0.92)}" width="${logoW}" height="${logoW}" preserveAspectRatio="xMidYMid meet" href="${ctx.logoPng}"/>`
    : "";
  return `<g transform="matrix(1,-0.5,0,1,${r1(x)},${r1(y)})">
    ${logo}
    <text x="${r1(startX + logoW + gap)}" y="0" text-anchor="start" font-family="Inter, Geist, Arial, sans-serif" font-size="${r1(size)}" font-weight="650" letter-spacing="0.3" fill="${ink}">${esc(name)}</text>
    ${cat ? `<text x="${r1(startX + logoW + gap)}" y="${r1(catSize + 6)}" text-anchor="start" font-family="Inter, Geist, Arial, sans-serif" font-size="${r1(catSize)}" font-weight="500" letter-spacing="1.6" fill="${ink}" opacity="0.72">${esc(cat.toUpperCase().slice(0, 32))}</text>` : ""}
    <g clip-path="url(#k-signclip)"><rect class="k-sweep" x="-40" y="-40" width="34" height="60" fill="url(#k-sweepgrad)"/></g>
  </g>
  <clipPath id="k-signclip"><rect x="${r1(-avail / 2 - 8)}" y="-34" width="${r1(avail + 16)}" height="52"/></clipPath>`;
}

function kiosk(ctx: KitCtx): Item {
  const { u0, u1, v0, v1, h } = K;
  const body = box(u0, u1, v0, v1, 4, h, "#F2EFEA", { top: ctx.B });
  const plinth = box(u0 - 0.006, u1 + 0.006, v0 - 0.006, v1 + 0.006, 0, 4, "#D5CFC5");
  const bezel = quadV(v1 + 0.0008, u0 + 0.008, u1 - 0.008, 34, h - 10);
  const scr = quadV(v1 + 0.0012, u0 + 0.014, u1 - 0.014, 38, h - 14);
  const bar = quadV(v1 + 0.0014, u0 + 0.014, u1 - 0.014, h - 24, h - 14);
  const [lx, ly] = P(u0 + 0.025, v1 + 0.0016, 70);
  const ui = `<g transform="matrix(1,0.5,0,1,${r1(lx)},${r1(ly)})"><circle cx="2" cy="-6" r="4" fill="#FFFFFF" opacity="0.95"/><rect x="-4" y="4" width="16" height="2.4" rx="1.2" fill="#FFFFFF" opacity="0.85"/><rect x="-4" y="10" width="11" height="2.4" rx="1.2" fill="#FFFFFF" opacity="0.6"/></g>`;
  const svg = `${shadow(u0, u1, v0, v1, 0.05, 0.2)}${plinth}${body}
  <polygon points="${bezel}" fill="#10151D"/>
  <polygon class="k-screen" points="${scr}" fill="#72C6BD"/>
  <polygon points="${bar}" fill="${ctx.B}" opacity="0.95"/>
  ${ui}
  <polygon class="k-glint" points="${quadV(v1 + 0.0016, u0 + 0.018, u0 + 0.03, 40, h - 16)}" fill="#FFFFFF" opacity="0.28"/>`;
  return { d: u1 + v1, svg };
}

export function kioskMainframe(): Mainframe {
  const { u0, u1, v0, v1, h } = K;
  const ps = [P(u0, v1, h), P(u1, v0, h), P(u0, v0, h), P(u1, v1, 0), P(u0, v1, 0), P(u1, v0, 0)];
  const pad = 8;
  const minX = Math.floor(Math.min(...ps.map((p) => p[0])) - pad);
  const maxX = Math.ceil(Math.max(...ps.map((p) => p[0])) + pad);
  const minY = Math.floor(Math.min(...ps.map((p) => p[1])) - pad);
  const maxY = Math.ceil(Math.max(...ps.map((p) => p[1])) + 2);
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export const KIT_CSS = `.k-glow{animation:k-glow 3.6s ease-in-out infinite}@keyframes k-glow{0%,100%{opacity:1}50%{opacity:.72}}
.k-screen{animation:k-screen 3s ease-in-out infinite}@keyframes k-screen{0%,100%{opacity:1}50%{opacity:.8}}
.k-sweep{opacity:0;animation:k-sweep 7s ease-in-out infinite}@keyframes k-sweep{0%{opacity:0;transform:translateX(-150px)}6%{opacity:.6}32%{opacity:0;transform:translateX(150px)}100%{opacity:0;transform:translateX(150px)}}
.k-onair{animation:k-onair 2.4s ease-in-out infinite}@keyframes k-onair{0%,100%{opacity:1}50%{opacity:.55}}
.k-led{animation:k-led 1.6s steps(2,start) infinite}@keyframes k-led{50%{opacity:.25}}
@media (prefers-reduced-motion:reduce){.k-glow,.k-screen,.k-sweep,.k-onair,.k-led{animation:none}}`;

export function buildPavilion(ctx: KitCtx, opts: { floor: FloorStyle; rightWall: RightWall }, draw: KitDraw): { svg: string; mainframe: Mainframe } {
  const rw = rightWallColor(opts.rightWall, ctx);
  const [br, bg, bb] = hexToRgb(ctx.B);
  const warm = opts.floor === "dark" ? "#FFD9A6" : "#FFE6BE";

  // back-right wall (v = LO..IN_V) covers the back corner; back-left (brand) wall (u = LO..IN_U)
  const backRight = box(LO, HI, LO, IN_V, 0, WALL_H, rw, { left: rw, top: shade(rw, 0.25), stroke: LINE });
  const brandFace = shade(ctx.B, -0.06);
  const backLeft = box(LO, IN_U, IN_V, HI, 0, WALL_H, ctx.B, { right: brandFace, top: shade(ctx.B, 0.3), left: shade(ctx.B, -0.1) });
  const seams = [1, 2, 3, 4]
    .map((k) => {
      const v = IN_V + ((HI - IN_V) * k) / 5;
      return seg(P(IN_U + 0.0006, v, 6), P(IN_U + 0.0006, v, WALL_H - 62), shade(ctx.B, -0.22), 1, ' stroke-opacity="0.6"');
    })
    .join("");
  const skirting = `${seams}<polygon points="${quadU(IN_U + 0.0005, IN_V, HI, 0, 6)}" fill="${shade(ctx.B, -0.3)}"/>`;
  const ledLine = `<polygon class="k-glow" points="${quadU(IN_U + 0.0008, IN_V + 0.04, HI - 0.04, WALL_H - 56, WALL_H - 54)}" fill="${luminanceSafeAccent(ctx)}"/>`;
  const wallTopLight = `<polyline points="${pts(P(LO, HI, WALL_H), P(LO, LO, WALL_H), P(HI, LO, WALL_H))}" fill="none" stroke="#F4F1E9" stroke-opacity="0.7" stroke-width="1.2"/>`;

  // front glass + frame + brand light edge
  const glassL = quadV(HI, LO, HI, 0, WALL_H);
  const glassR = quadU(HI, LO, HI, 0, WALL_H);
  const frame = "#F4F1E9";
  const posts = [
    [HI, LO],
    [HI, HI],
    [LO, HI],
  ]
    .map(([u, v]) => seg(P(u, v, 0), P(u, v, WALL_H), frame, 2, ' stroke-opacity="0.9" stroke-linecap="round"'))
    .join("");
  const mullions = [0.36, 0.64].map((t) => `${seg(P(LO + (HI - LO) * t, HI, 0), P(LO + (HI - LO) * t, HI, WALL_H), frame, 1, ' stroke-opacity="0.45"')}${seg(P(HI, LO + (HI - LO) * t, 0), P(HI, LO + (HI - LO) * t, WALL_H), frame, 1, ' stroke-opacity="0.45"')}`).join("");
  const topEdge = pts(P(LO, HI, WALL_H), P(HI, HI, WALL_H), P(HI, LO, WALL_H));
  const reflections = `${seg(P(0.22, HI, 30), P(0.34, HI, 120), "#FFFFFF", 6, ' stroke-opacity="0.07" stroke-linecap="round"')}${seg(P(0.3, HI, 20), P(0.36, HI, 66), "#FFFFFF", 3, ' stroke-opacity="0.08" stroke-linecap="round"')}${seg(P(HI, 0.3, 30), P(HI, 0.2, 110), "#FFFFFF", 6, ' stroke-opacity="0.06" stroke-linecap="round"')}`;

  const items = [...draw.items, kiosk(ctx)].sort((a, b) => a.d - b.d);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
<clipPath id="k-floor"><polygon points="${pts(P(0, 0), P(1, 0), P(1, 1), P(0, 1))}"/></clipPath>
<radialGradient id="k-warm" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${warm}" stop-opacity="0.5"/><stop offset="1" stop-color="${warm}" stop-opacity="0"/></radialGradient>
<radialGradient id="k-brandpool" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="rgb(${br},${bg},${bb})" stop-opacity="0.22"/><stop offset="1" stop-color="rgb(${br},${bg},${bb})" stop-opacity="0"/></radialGradient>
<linearGradient id="k-sweepgrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.85"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
</defs>
<style>${KIT_CSS}</style>
<g clip-path="url(#k-floor)">${floorSvg(opts.floor, ctx)}
<ellipse cx="${r1(P(0.5, 0.5)[0])}" cy="${r1(P(0.5, 0.5)[1])}" rx="220" ry="110" fill="url(#k-warm)"/>
<ellipse cx="${r1(P(0.2, 0.5)[0])}" cy="${r1(P(0.2, 0.5)[1])}" rx="150" ry="75" fill="url(#k-brandpool)"/></g>
${backRight}
${backLeft}${skirting}${ledLine}
${signSvg(ctx)}
${wallTopLight}
${draw.wall}
${items.map((i) => i.svg).join("\n")}
${draw.front ?? ""}
<polygon points="${glassL}" fill="#DCE9FF" opacity="0.06"/>
<polygon points="${glassR}" fill="#DCE9FF" opacity="0.045"/>
${reflections}
<g>${mullions}${posts}</g>
<polyline class="k-glow" points="${topEdge}" fill="none" stroke="${ctx.B}" stroke-width="5" stroke-opacity="0.35" stroke-linejoin="round"/>
<polyline points="${topEdge}" fill="none" stroke="${shade(ctx.B, 0.35)}" stroke-width="1.8" stroke-linejoin="round"/>
${seg(P(LO, HI, 0), P(HI, HI, 0), frame, 1.4, ' stroke-opacity="0.6"')}${seg(P(HI, HI, 0), P(HI, LO, 0), frame, 1.4, ' stroke-opacity="0.6"')}
</svg>`;
  return { svg: svg.replace(/\n\s*\n/g, "\n"), mainframe: kioskMainframe() };
}

/** LED strip colour under the sign: the accent, unless it is too close to the brand colour. */
function luminanceSafeAccent(ctx: KitCtx): string {
  const [a1, a2, a3] = hexToRgb(ctx.A);
  const [b1, b2, b3] = hexToRgb(ctx.B);
  const dist = Math.abs(a1 - b1) + Math.abs(a2 - b2) + Math.abs(a3 - b3);
  return dist < 90 ? (onColor(ctx.B) === "#FFFFFF" ? "#FFFFFF" : "#10151D") : ctx.A;
}

export { quadH };
