import { box, chair, cyl, LINE, luminance, mix, P, person, plant, pts, quadH, quadU, quadV, r1, roundTable, screenU, screenV, seg, shade, shadow, textV } from "./iso";
import { IN_V, type FloorStyle, type Item, type KitCtx, type KitDraw, type RightWall } from "./shell";

export type KitDef = {
  id: string;
  name: string;
  description: string;
  industries: string[];
  defaultBrand: { primary: string; accent: string };
  floor: FloorStyle;
  rightWall: RightWall;
  draw: (c: KitCtx) => KitDraw;
};

const item = (d: number, svg: string): Item => ({ d, svg });
const WALNUT = "#6E5039";
const WHITE = "#F4F1E9";
const STEEL = "#C9CED4";
const DARK = "#2A313B";

/** Monitor standing on a surface at height h0, panel at constant v facing the viewer. */
function monitor(u0: number, u1: number, v: number, h0: number, h1: number, screen: string, lines = 0, lineColor = "#FFFFFF"): string {
  const um = (u0 + u1) / 2;
  const stand = box(um - 0.008, um + 0.008, v - 0.006, v + 0.006, h0, h0 + 8, "#2A323D");
  const ls: string[] = [];
  for (let i = 0; i < lines; i++) {
    const hh = h1 - 10 - i * ((h1 - h0 - 16) / Math.max(1, lines));
    const len = [0.6, 0.85, 0.45, 0.7, 0.55][i % 5];
    ls.push(seg(P(u0 + 0.02, v + 0.002, hh), P(u0 + 0.02 + (u1 - u0 - 0.04) * len, v + 0.002, hh), lineColor, 1.6, ' stroke-opacity="0.85" stroke-linecap="round"'));
  }
  return `${stand}<polygon points="${quadV(v, u0, u1, h0 + 8, h1)}" fill="#151B23" stroke="${LINE}" stroke-width="1"/><polygon class="k-screen" points="${quadV(v + 0.001, u0 + 0.008, u1 - 0.008, h0 + 11, h1 - 3)}" fill="${screen}"/>${ls.join("")}`;
}

/** Books on a shelf face (constant v). */
function books(u0: number, u1: number, v: number, h: number, colors: string[]): string {
  const out: string[] = [];
  let u = u0;
  let i = 0;
  while (u < u1 - 0.012) {
    const w = 0.011 + ((i * 7) % 5) * 0.002;
    const bh = 16 + ((i * 11) % 7);
    out.push(`<polygon points="${quadV(v, u, u + w, h, h + bh)}" fill="${colors[i % colors.length]}"/>`);
    u += w + 0.003;
    i++;
  }
  return out.join("");
}

/** Flower cluster (blooms on stems) at a point and height. */
function blooms(u: number, v: number, h: number, cols: string[], s = 1): string {
  const [x, y] = P(u, v, h);
  const pos = [
    [-7, -8],
    [6, -10],
    [0, -16],
    [-3, -4],
    [9, -3],
  ];
  return `<g stroke="${LINE}" stroke-width="0.6" stroke-opacity="0.35">${pos.map(([dx, dy], i) => `<circle cx="${r1(x + dx * s)}" cy="${r1(y + dy * s)}" r="${r1((5 + (i % 2)) * s)}" fill="${cols[i % cols.length]}"/>`).join("")}<circle cx="${r1(x - 10 * s)}" cy="${r1(y - 1 * s)}" r="${r1(4 * s)}" fill="#5E9A72"/><circle cx="${r1(x + 12 * s)}" cy="${r1(y - 9 * s)}" r="${r1(3.6 * s)}" fill="#4E8A64"/></g>`;
}

/* ================================== kits =================================== */

const office: KitDef = {
  id: "office",
  name: "Office",
  description: "Calm, confident office: library wall, walnut desk, meeting table. For law, finance, consulting and agencies.",
  industries: ["law", "finance", "accounting", "consulting", "agency", "real estate", "insurance"],
  defaultBrand: { primary: "#1F4E3D", accent: "#C8A25A" },
  floor: "stone",
  rightWall: "warm",
  draw: (c) => {
    const shelf = box(0.18, 0.6, IN_V, IN_V + 0.07, 0, 108, WALNUT);
    const shelfFace = IN_V + 0.07;
    const shelves = [4, 38, 72].map((h) => `<polygon points="${quadV(shelfFace + 0.0005, 0.19, 0.59, h, h + 2)}" fill="${shade(WALNUT, 0.2)}"/>`).join("");
    const bk = [books(0.2, 0.58, shelfFace + 0.001, 6, [c.B, "#E9E1D0", c.A, "#8A6F55", "#3B4654"]), books(0.21, 0.5, shelfFace + 0.001, 40, ["#E9E1D0", c.B, "#5E4A39", c.A]), books(0.3, 0.58, shelfFace + 0.001, 74, [c.A, "#3B4654", c.B, "#E9E1D0"])].join("");
    const art = screenV(IN_V + 0.001, 0.66, 0.86, 62, 112, mix(c.B, "#FFFFFF", 0.15));
    const artMark = `<circle cx="${r1(P(0.76, IN_V + 0.002, 87)[0])}" cy="${r1(P(0.76, IN_V + 0.002, 87)[1])}" r="9" fill="none" stroke="${c.A}" stroke-width="2"/>`;
    const deskTop = box(0.36, 0.64, 0.3, 0.42, 30, 34, WALNUT);
    const deskBody = box(0.37, 0.63, 0.31, 0.41, 0, 30, shade(WALNUT, -0.1));
    const deskStripe = `<polygon points="${quadV(0.41 + 0.0008, 0.37, 0.63, 22, 25)}" fill="${c.A}"/>`;
    const lamp = cyl(0.6, 0.34, 0.008, 34, 52, "#2A323D") + cyl(0.6, 0.34, 0.025, 52, 58, c.A);
    const rug = `<polygon points="${quadH(0.12, 0.42, 0.52, 0.84)}" fill="${mix(c.B, "#ECE8E1", 0.55)}" opacity="0.8"/>`;
    return {
      wall: `${shelf}${shelves}${bk}${art}${artMark}`,
      items: [
        item(0.5, plant(0.13, 0.2, 1.05)),
        item(0.62, chair(0.5, 0.25, DARK, "v")),
        item(0.75, rug),
        item(1.0, `${shadow(0.36, 0.64, 0.3, 0.42, 0.06)}${deskBody}${deskTop}${deskStripe}${monitor(0.42, 0.54, 0.35, 34, 70, "#72C6BD", 3)}${lamp}`),
        item(1.05, `${chair(0.2, 0.6, c.B, "u")}${chair(0.3, 0.56, c.B, "v")}`),
        item(1.08, `${shadow(0.2, 0.34, 0.62, 0.76, 0.04)}${roundTable(0.27, 0.69, 0.07, 30, WHITE)}`),
        item(1.2, chair(0.3, 0.82, c.B, "v")),
        item(1.24, person(0.62, 0.62)),
        item(1.6, plant(0.6, 0.9, 0.9)),
      ],
    };
  },
};

const shop: KitDef = {
  id: "shop",
  name: "Shop",
  description: "Bright boutique: product wall, display table with blooms, counter. For retail, florists, fashion and gifts.",
  industries: ["retail", "florist", "fashion", "boutique", "gifts", "beauty", "e-commerce"],
  defaultBrand: { primary: "#D9667A", accent: "#FCE4EA" },
  floor: "terrazzo",
  rightWall: "neutral",
  draw: (c) => {
    const unit = box(0.16, 0.72, IN_V, IN_V + 0.06, 0, 112, "#E9E4DB");
    const face = IN_V + 0.06;
    const shelves = [30, 64, 98].map((h) => `<polygon points="${quadV(face + 0.0005, 0.17, 0.71, h, h + 2)}" fill="#CFC8BC"/>`).join("");
    const prods: string[] = [];
    const pc = [c.B, WHITE, c.A, shade(c.B, -0.25), "#D8CFC0"];
    [32, 66, 100].forEach((h, row) => {
      for (let i = 0; i < 6; i++) {
        const u = 0.19 + i * 0.087 + (row % 2) * 0.02;
        if (u > 0.66) continue;
        const ph = 12 + ((i + row) % 3) * 4;
        prods.push(box(u, u + 0.045, face - 0.035, face - 0.005, h, h + ph, pc[(i + row) % pc.length], { sw: 0.6 }));
      }
    });
    const vases = [0.32, 0.46, 0.6, 0.74]
      .map((v, i) => `${cyl(0.14, v, 0.026, 0, 26, i % 2 ? WHITE : shade(c.B, 0.4))}${blooms(0.14, v, 34, i % 2 ? [c.B, c.A, "#FFFFFF"] : [c.A, shade(c.B, 0.2), "#F6C9D2"], 0.9)}`)
      .join("");
    const table = `${shadow(0.36, 0.62, 0.38, 0.54, 0.05)}${box(0.37, 0.61, 0.39, 0.53, 0, 30, "#EDE8E0")}${box(0.36, 0.62, 0.38, 0.54, 30, 33, WHITE)}`;
    const onTable = `${box(0.4, 0.46, 0.42, 0.47, 33, 45, c.B)}${box(0.49, 0.53, 0.47, 0.51, 33, 41, c.A)}${cyl(0.56, 0.43, 0.022, 33, 52, WHITE)}${blooms(0.56, 0.43, 60, [c.B, "#FFFFFF", c.A], 1)}`;
    const counter = `${shadow(0.24, 0.46, 0.74, 0.84, 0.04)}${box(0.24, 0.46, 0.74, 0.84, 0, 36, WHITE, { left: WHITE })}<polygon points="${quadV(0.84 + 0.0008, 0.25, 0.45, 8, 28)}" fill="${c.B}"/>${box(0.3, 0.36, 0.76, 0.8, 36, 46, DARK)}`;
    return {
      wall: `${unit}${shelves}${prods.join("")}`,
      items: [item(0.6, vases), item(0.95, `${table}${onTable}`), item(1.2, person(0.62, 0.66)), item(1.3, counter), item(1.7, plant(0.66, 0.9, 0.85))],
    };
  },
};

const cafe: KitDef = {
  id: "cafe",
  name: "Café",
  description: "Warm café: espresso bar, menu board, pastry counter and bistro tables. For coffee, bakeries, restaurants and bars.",
  industries: ["coffee", "cafe", "bakery", "restaurant", "bar", "food", "drinks"],
  defaultBrand: { primary: "#C2622D", accent: "#F6E3C8" },
  floor: "wood",
  rightWall: "warm",
  draw: (c) => {
    const back = box(0.16, 0.74, IN_V, IN_V + 0.07, 0, 38, "#E9E3D8", { top: "#F7F3EC" });
    const machine = `${box(0.24, 0.38, IN_V + 0.01, IN_V + 0.06, 38, 66, STEEL)}${box(0.26, 0.36, IN_V + 0.05, IN_V + 0.062, 46, 52, "#2A323D")}<polygon points="${quadV(IN_V + 0.0605, 0.28, 0.34, 56, 62)}" fill="${c.B}"/>`;
    const grinder = `${box(0.42, 0.47, IN_V + 0.02, IN_V + 0.06, 38, 58, DARK)}${cyl(0.445, IN_V + 0.04, 0.018, 58, 70, shade(c.B, 0.2))}`;
    const cups = [0.52, 0.56, 0.6].map((u) => cyl(u, IN_V + 0.045, 0.01, 38, 45, WHITE)).join("");
    const board = screenV(IN_V + 0.001, 0.2, 0.7, 76, 132, "#1E252D");
    const chalk = [116, 106, 96, 86]
      .map((h, i) => `${seg(P(0.4, IN_V + 0.002, h), P(0.4 + [0.2, 0.15, 0.18, 0.12][i], IN_V + 0.002, h), "#F4F1E9", 1.4, ' stroke-opacity="0.75" stroke-linecap="round"')}${seg(P(0.62, IN_V + 0.002, h), P(0.66, IN_V + 0.002, h), c.A, 1.4, ' stroke-linecap="round"')}`)
      .join("");
    const menu = textV("MENU", 0.29, IN_V + 0.002, 104, 12, c.A, { weight: 700, spacing: 2 });
    const cupIcon = `<circle cx="${r1(P(0.29, IN_V + 0.002, 90)[0])}" cy="${r1(P(0.29, IN_V + 0.002, 90)[1])}" r="5" fill="none" stroke="#F4F1E9" stroke-width="1.4"/>`;
    const bar = `${shadow(0.3, 0.68, 0.32, 0.42, 0.05)}${box(0.3, 0.68, 0.33, 0.41, 0, 34, "#8E6A48")}<polygon points="${quadV(0.41 + 0.0008, 0.31, 0.67, 6, 30)}" fill="${c.B}"/>${box(0.29, 0.69, 0.32, 0.42, 34, 37, WHITE)}`;
    const vitrine = `${box(0.48, 0.64, 0.34, 0.4, 37, 39, "#E9E4DB")}<polygon points="${quadV(0.4, 0.48, 0.64, 39, 54)}" fill="#DCE9FF" opacity="0.35" stroke="#FFFFFF" stroke-opacity="0.7"/>${[0.51, 0.55, 0.59].map((u, i) => `<ellipse cx="${r1(P(u, 0.37, 42)[0])}" cy="${r1(P(u, 0.37, 42)[1])}" rx="6" ry="3" fill="${i % 2 ? c.A : "#D9A066"}"/>`).join("")}`;
    const t1 = `${shadow(0.18, 0.3, 0.56, 0.68, 0.03)}${chair(0.2, 0.55, WALNUT, "u")}${roundTable(0.24, 0.62, 0.05, 28, WHITE)}${chair(0.3, 0.66, WALNUT, "v")}`;
    const t2 = `${shadow(0.46, 0.58, 0.72, 0.84, 0.03)}${chair(0.46, 0.72, WALNUT, "u")}${roundTable(0.52, 0.79, 0.05, 28, WHITE)}${chair(0.58, 0.82, WALNUT, "v")}`;
    const cupOnTable = cyl(0.24, 0.62, 0.01, 28, 33, c.B) + cyl(0.52, 0.79, 0.01, 28, 33, WHITE);
    return {
      wall: `${board}${chalk}${menu}${cupIcon}${back}${machine}${grinder}${cups}`,
      items: [item(0.9, `${bar}${vitrine}`), item(1.0, person(0.5, 0.28)), item(1.15, t1), item(1.4, t2), item(1.45, cupOnTable), item(1.75, plant(0.18, 0.88, 0.95))],
    };
  },
};

const studio: KitDef = {
  id: "studio",
  name: "Studio",
  description: "Creator studio with a glowing ON AIR sign, acoustic wall, desk with mic and monitor, camera and softbox. For YouTubers, podcasts and media.",
  industries: ["creator", "youtube", "podcast", "media", "streaming", "music", "photography"],
  defaultBrand: { primary: "#E0302F", accent: "#FFFFFF" },
  floor: "dark",
  rightWall: "dark",
  draw: (c) => {
    const panels: string[] = [];
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 2; j++) {
        const u0 = 0.14 + i * 0.12;
        const h0 = 26 + j * 46;
        panels.push(`<polygon points="${quadV(IN_V + 0.001, u0, u0 + 0.1, h0, h0 + 40)}" fill="${(i + j) % 2 ? shade(c.B, -0.45) : "#323A45"}" stroke="${LINE}" stroke-width="0.8"/>`);
      }
    const onair = `<polygon class="k-onair" points="${quadV(IN_V + 0.002, 0.42, 0.66, 108, 132)}" fill="${luminance(c.B) > 0.45 ? "#E0302F" : c.B}" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="1"/>${textV("ON AIR", 0.54, IN_V + 0.003, 115, 13, "#FFFFFF", { weight: 800, spacing: 2 })}`;
    const glow = `<ellipse cx="${r1(P(0.54, IN_V, 120)[0])}" cy="${r1(P(0.54, IN_V, 120)[1])}" rx="52" ry="20" fill="${c.B}" opacity="0.18" class="k-onair"/>`;
    const desk = `${shadow(0.32, 0.66, 0.24, 0.36, 0.06)}${box(0.33, 0.65, 0.25, 0.35, 0, 30, "#232A33")}${box(0.32, 0.66, 0.24, 0.36, 30, 33, "#3A434F")}<polygon points="${quadV(0.36 + 0.0008, 0.33, 0.65, 24, 27)}" fill="${c.B}" class="k-glow"/>`;
    const mon = monitor(0.36, 0.52, 0.28, 33, 76, mix(c.B, "#10151D", 0.15), 0);
    const play = (() => {
      const [x, y] = P(0.44, 0.282, 54);
      return `<path d="M${r1(x - 4)} ${r1(y - 9)} L${r1(x + 7)} ${r1(y - 1)} L${r1(x - 4)} ${r1(y + 5)} Z" fill="#FFFFFF"/>`;
    })();
    const [mx, my] = P(0.6, 0.31, 33);
    const mic = `<path d="M${r1(mx)} ${r1(my)} L${r1(mx - 2)} ${r1(my - 26)} L${r1(mx - 18)} ${r1(my - 36)}" fill="none" stroke="#2A323D" stroke-width="2"/><rect x="${r1(mx - 24)}" y="${r1(my - 46)}" width="9" height="15" rx="4.5" fill="#1B222C" stroke="${STEEL}" stroke-width="0.8"/>`;
    const seat = `${cyl(0.49, 0.44, 0.03, 0, 18, "#2A323D")}${box(0.46, 0.52, 0.42, 0.48, 18, 23, c.B)}${box(0.46, 0.52, 0.47, 0.49, 23, 48, shade(c.B, -0.15))}`;
    const [tx, ty] = P(0.26, 0.66);
    const tripod = `<g stroke="#2A323D" stroke-width="1.8" fill="none"><path d="M${r1(tx)} ${r1(ty - 44)} L${r1(tx - 12)} ${r1(ty + 2)} M${r1(tx)} ${r1(ty - 44)} L${r1(tx + 12)} ${r1(ty + 1)} M${r1(tx)} ${r1(ty - 44)} L${r1(tx + 2)} ${r1(ty + 6)}"/></g>${box(0.24, 0.29, 0.62, 0.66, 44, 58, "#1B222C")}${cyl(0.265, 0.665, 0.012, 48, 52, "#4A5563")}`;
    const [sx, sy] = P(0.16, 0.32);
    const softbox = `<path d="M${r1(sx)} ${r1(sy)} L${r1(sx)} ${r1(sy - 70)}" stroke="#2A323D" stroke-width="2"/><polygon points="${pts(P(0.16, 0.26, 66), P(0.16, 0.38, 66), P(0.16, 0.38, 104), P(0.16, 0.26, 104))}" fill="#FFF7E6" stroke="#2A323D" stroke-width="1.2" class="k-glow"/><ellipse cx="${r1(P(0.3, 0.42)[0])}" cy="${r1(P(0.3, 0.42)[1])}" rx="70" ry="30" fill="#FFF3D6" opacity="0.08"/>`;
    return {
      wall: `${panels.join("")}${glow}${onair}`,
      items: [item(0.5, softbox), item(0.95, `${desk}${mon}${play}${mic}`), item(0.98, seat), item(0.99, person(0.6, 0.46, "#11161D")), item(1.3, tripod), item(1.7, plant(0.6, 0.9, 0.85, "#3F7D5C"))],
    };
  },
};

const clinic: KitDef = {
  id: "clinic",
  name: "Clinic",
  description: "Clean, reassuring clinic: treatment chair, cabinets, reception and a waiting bench. For dental, health, therapy and wellness.",
  industries: ["dental", "clinic", "health", "therapy", "wellness", "physio", "beauty"],
  defaultBrand: { primary: "#2BA79A", accent: "#E3F6F3" },
  floor: "stone",
  rightWall: "neutral",
  draw: (c) => {
    const base = box(0.16, 0.6, IN_V, IN_V + 0.06, 0, 40, WHITE, { left: "#F7F5F0" });
    const fronts = [0.16, 0.27, 0.38, 0.49].map((u) => seg(P(u + 0.11, IN_V + 0.0605, 4), P(u + 0.11, IN_V + 0.0605, 38), "#D9D3C8", 1)).join("");
    const upper = box(0.16, 0.6, IN_V, IN_V + 0.04, 78, 112, WHITE, { left: "#F7F5F0" });
    const accent = `<polygon points="${quadV(IN_V + 0.001, 0.16, 0.6, 52, 70)}" fill="${c.A}"/>`;
    const sinkTap = cyl(0.3, IN_V + 0.03, 0.006, 40, 52, STEEL);
    const cross = (() => {
      const [x, y] = P(0.74, IN_V + 0.002, 92);
      return `<g transform="matrix(1,0.5,0,1,${r1(x)},${r1(y)})"><rect x="-14" y="-14" width="28" height="28" rx="7" fill="${luminance(c.B) > 0.5 ? shade(c.B, -0.6) : c.B}"/><rect x="-3" y="-9" width="6" height="18" rx="1.5" fill="#FFFFFF"/><rect x="-9" y="-3" width="18" height="6" rx="1.5" fill="#FFFFFF"/></g>`;
    })();
    // treatment chair (reclined), facing the viewer-right
    const chairBase = cyl(0.48, 0.44, 0.04, 0, 14, "#E2DDD4");
    const seatPad = box(0.4, 0.56, 0.4, 0.48, 14, 26, c.B);
    const back = `<polygon points="${pts(P(0.4, 0.4, 26), P(0.4, 0.48, 26), P(0.33, 0.48, 50), P(0.33, 0.4, 50))}" fill="${shade(c.B, 0.12)}" stroke="${LINE}" stroke-opacity="0.5"/><polygon points="${pts(P(0.4, 0.48, 26), P(0.4, 0.48, 20), P(0.33, 0.48, 44), P(0.33, 0.48, 50))}" fill="${shade(c.B, -0.1)}"/>`;
    const legRest = `<polygon points="${pts(P(0.56, 0.4, 26), P(0.56, 0.48, 26), P(0.64, 0.48, 14), P(0.64, 0.4, 14))}" fill="${shade(c.B, 0.06)}" stroke="${LINE}" stroke-opacity="0.5"/>`;
    const [ax, ay] = P(0.38, 0.36, 0);
    const lampArm = `<path d="M${r1(ax)} ${r1(ay)} L${r1(ax)} ${r1(ay - 96)} L${r1(ax + 34)} ${r1(ay - 86)}" fill="none" stroke="${STEEL}" stroke-width="2.4"/><ellipse cx="${r1(ax + 38)}" cy="${r1(ay - 84)}" rx="11" ry="5" fill="#FFFFFF" stroke="${LINE}" stroke-opacity="0.5"/><ellipse cx="${r1(ax + 38)}" cy="${r1(ay - 82)}" rx="8" ry="3" fill="#FFF3C9" class="k-glow"/>`;
    const tray = `${cyl(0.6, 0.34, 0.008, 0, 34, STEEL)}${box(0.57, 0.64, 0.31, 0.37, 34, 37, WHITE)}`;
    const bench = `${shadow(0.12, 0.2, 0.56, 0.86, 0.03)}${box(0.12, 0.2, 0.56, 0.86, 0, 16, "#E2DDD4")}${box(0.12, 0.2, 0.57, 0.7, 16, 20, c.A)}${box(0.12, 0.2, 0.72, 0.85, 16, 20, c.A)}`;
    const desk = `${shadow(0.36, 0.56, 0.72, 0.82, 0.04)}${box(0.36, 0.56, 0.72, 0.82, 0, 34, WHITE, { left: "#FBFAF7" })}<polygon points="${quadV(0.82 + 0.0008, 0.37, 0.55, 14, 19)}" fill="${c.B}"/>${monitor(0.4, 0.5, 0.75, 34, 60, "#72C6BD", 2)}`;
    return {
      wall: `${accent}${base}${fronts}${upper}${sinkTap}${cross}`,
      items: [item(0.7, lampArm), item(0.75, tray), item(0.9, `${chairBase}${legRest}${seatPad}${back}`), item(1.0, plant(0.16, 0.36, 0.95)), item(1.1, bench), item(1.3, person(0.3, 0.7)), item(1.35, desk)],
    };
  },
};

const showroom: KitDef = {
  id: "showroom",
  name: "Showroom",
  description: "Gallery-clean showroom: lit product pedestals, a hero wall screen and a garment rail. For products, sportswear, gadgets and brands with things to show.",
  industries: ["product", "sportswear", "tech", "hardware", "furniture", "automotive", "apparel"],
  defaultBrand: { primary: "#1C1F24", accent: "#B6F33A" },
  floor: "stone",
  rightWall: "neutral",
  draw: (c) => {
    const hero = screenV(IN_V + 0.001, 0.22, 0.74, 34, 120, c.B, "k-screen");
    const heroText = textV("NEW", 0.36, IN_V + 0.002, 92, 16, c.A === c.B ? "#FFFFFF" : c.A, { weight: 800, spacing: 2 });
    const heroLine = seg(P(0.3, IN_V + 0.002, 80), P(0.42, IN_V + 0.002, 80), "#FFFFFF", 2, ' stroke-opacity="0.8" stroke-linecap="round"');
    const heroProduct = (() => {
      const [x, y] = P(0.6, IN_V + 0.002, 70);
      return `<g transform="matrix(1,0.5,0,1,${r1(x)},${r1(y)})"><path d="M-30 6 Q-26 -8 -8 -10 L6 -18 Q14 -20 18 -12 L28 -2 Q32 6 24 10 L-26 12 Q-32 12 -30 6 Z" fill="${c.A === c.B ? "#FFFFFF" : c.A}"/><path d="M-26 12 L24 10" stroke="#FFFFFF" stroke-width="2"/></g>`;
    })();
    const pedestal = (u: number, v: number, h: number, prod: string) => `${shadow(u - 0.05, u + 0.05, v - 0.05, v + 0.05, 0.04)}${box(u - 0.05, u + 0.05, v - 0.05, v + 0.05, 0, h, WHITE, { left: "#F7F5F0" })}${prod}<ellipse cx="${r1(P(u, v, h)[0])}" cy="${r1(P(u, v, h)[1])}" rx="26" ry="11" fill="#FFF6DA" opacity="0.18"/>`;
    const shoe = (u: number, v: number, h: number, col: string) => {
      const [x, y] = P(u, v, h);
      return `<path d="M${r1(x - 16)} ${r1(y - 2)} Q${r1(x - 14)} ${r1(y - 12)} ${r1(x - 4)} ${r1(y - 13)} L${r1(x + 4)} ${r1(y - 19)} Q${r1(x + 9)} ${r1(y - 20)} ${r1(x + 11)} ${r1(y - 14)} L${r1(x + 16)} ${r1(y - 8)} Q${r1(x + 18)} ${r1(y - 2)} ${r1(x + 13)} ${r1(y)} L${r1(x - 14)} ${r1(y + 1)} Z" fill="${col}" stroke="${LINE}" stroke-width="0.8" stroke-opacity="0.5"/><path d="M${r1(x - 15)} ${r1(y + 1)} L${r1(x + 14)} ${r1(y)}" stroke="#FFFFFF" stroke-width="2"/>`;
    };
    const p1 = pedestal(0.36, 0.42, 40, shoe(0.36, 0.42, 40, c.B));
    const p2 = pedestal(0.58, 0.5, 28, `${box(0.55, 0.61, 0.47, 0.53, 28, 46, c.A === c.B ? WHITE : c.A)}${box(0.55, 0.61, 0.47, 0.53, 46, 49, c.B)}`);
    const p3 = pedestal(0.4, 0.7, 52, `${cyl(0.4, 0.7, 0.02, 52, 74, c.B)}${cyl(0.4, 0.7, 0.012, 74, 80, shade(c.B, 0.3))}`);
    const rail = (() => {
      const a = P(0.13, 0.22, 74);
      const b = P(0.13, 0.62, 74);
      const garments = [0.26, 0.33, 0.4, 0.47, 0.54]
        .map((v, i) => {
          const [x, y] = P(0.13, v, 72);
          const col = [c.B, WHITE, c.A, shade(c.B, 0.3), DARK][i];
          return `<path d="M${r1(x)} ${r1(y)} L${r1(x - 10)} ${r1(y + 8)} L${r1(x - 8)} ${r1(y + 46)} L${r1(x + 10)} ${r1(y + 40)} L${r1(x + 9)} ${r1(y + 2)} Z" fill="${col}" stroke="${LINE}" stroke-width="0.8" stroke-opacity="0.5"/>`;
        })
        .join("");
      return `${seg(P(0.13, 0.22, 0), a, "#2A323D", 2)}${seg(P(0.13, 0.62, 0), b, "#2A323D", 2)}${seg(a, b, "#2A323D", 2)}${garments}`;
    })();
    const bench = `${shadow(0.6, 0.78, 0.76, 0.84, 0.03)}${box(0.6, 0.78, 0.76, 0.84, 0, 16, "#D8D2C6")}`;
    return {
      wall: `${hero}${heroText}${heroLine}${heroProduct}`,
      items: [item(0.6, rail), item(0.9, p1), item(1.05, p2), item(1.12, person(0.24, 0.84)), item(1.15, p3), item(1.6, bench)],
    };
  },
};

const workshop: KitDef = {
  id: "workshop",
  name: "Workshop",
  description: "Builder's workshop: code on dual monitors, a sprint whiteboard with sticky notes, a humming server rack. For developers, web studios, makers and SaaS.",
  industries: ["developer", "saas", "web studio", "software", "maker", "hardware", "ai"],
  defaultBrand: { primary: "#2F6BFF", accent: "#DCE6FF" },
  floor: "terrazzo",
  rightWall: "neutral",
  draw: (c) => {
    const board = `<polygon points="${quadV(IN_V + 0.001, 0.16, 0.58, 52, 122)}" fill="#FFFFFF" stroke="#C9C2B4" stroke-width="1.2"/>`;
    const notes: string[] = [];
    const nc = ["#F7D56B", c.A === "#FFFFFF" ? "#F2C06B" : c.A, shade(c.B, 0.45), "#F7D56B"];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        if ((i + j) % 4 === 3) continue;
        const u0 = 0.19 + i * 0.095;
        const h0 = 62 + j * 19;
        notes.push(`<polygon points="${quadV(IN_V + 0.002, u0, u0 + 0.05, h0, h0 + 13)}" fill="${nc[(i + j) % nc.length]}"/>`);
      }
    const colsHead = [0.2, 0.3, 0.4, 0.5].map((u) => `<polygon points="${quadV(IN_V + 0.002, u - 0.01, u + 0.06, 108, 111)}" fill="${c.B}"/>`).join("");
    const rack = `${box(0.66, 0.78, IN_V, IN_V + 0.08, 0, 112, "#1E242C")}${[20, 36, 52, 68, 84].map((h, i) => `<polygon points="${quadV(IN_V + 0.0805, 0.67, 0.77, h, h + 10)}" fill="#2A323D"/><circle class="${i % 2 ? "k-led" : ""}" cx="${r1(P(0.75, IN_V + 0.081, h + 5)[0])}" cy="${r1(P(0.75, IN_V + 0.081, h + 5)[1])}" r="1.6" fill="${i % 2 ? c.B : "#72C6BD"}"/>`).join("")}`;
    const desk = `${shadow(0.3, 0.68, 0.34, 0.46, 0.06)}${box(0.31, 0.67, 0.35, 0.45, 0, 30, "#E2DDD4")}${box(0.3, 0.68, 0.34, 0.46, 30, 33, WHITE)}`;
    const mons = `${monitor(0.34, 0.48, 0.38, 33, 72, "#10151D", 5, "#72C6BD")}${monitor(0.5, 0.64, 0.38, 33, 72, "#10151D", 5, c.A === "#FFFFFF" ? c.B : shade(c.B, 0.35))}`;
    const keyboard = box(0.42, 0.56, 0.41, 0.44, 33, 35, "#2A323D");
    const chairs = `${chair(0.41, 0.3, DARK, "v")}${chair(0.57, 0.3, DARK, "v")}`;
    const side = `${shadow(0.16, 0.32, 0.66, 0.8, 0.04)}${box(0.16, 0.32, 0.66, 0.8, 0, 28, WALNUT)}${box(0.19, 0.29, 0.69, 0.76, 28, 30, "#C9CED4")}<polygon points="${pts(P(0.19, 0.69, 30), P(0.29, 0.69, 30), P(0.29, 0.69, 46), P(0.19, 0.69, 46))}" fill="#1B222C"/><polygon class="k-screen" points="${pts(P(0.2, 0.691, 32), P(0.28, 0.691, 32), P(0.28, 0.691, 44), P(0.2, 0.691, 44))}" fill="${c.B}"/>`;
    const printer = `${box(0.2, 0.28, 0.7, 0.77, 30, 30, WALNUT)}`;
    return {
      wall: `${board}${colsHead}${notes.join("")}${rack}`,
      items: [item(0.62, chairs), item(0.64, person(0.47, 0.27, "#11161D")), item(1.0, `${desk}${mons}${keyboard}`), item(1.1, `${side}${printer}`), item(1.2, plant(0.13, 0.4, 1)), item(1.65, plant(0.56, 0.9, 0.85))],
    };
  },
};

export const KITS: KitDef[] = [office, shop, cafe, studio, clinic, showroom, workshop];
export { quadU, screenU };
