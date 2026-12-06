/**
 * C-5 — WHERE BILLBOARDS STAND. Pure (no three.js). World metres, X east, Z south, Y up; the Tribe Center plaza is
 * centred on the origin. A slot's screen faces n = (sin yaw, 0, cos yaw); yaw 0 faces south (+Z), towards the
 * default camera.
 *
 * Kept clear (agreed with C-2): the 3x3 plots around every brand (C-2's brandLayout: a zigzag ring 150-200 m out),
 * the plaza cells -1..2, and the category district plates (340 m): pole screens stand from 420 m outwards. Brand screens hang on their own building; everything else stands on
 * a pole outside that zone, its screen above the filler city (fillers stay under 21 m).
 */
import { shopBand } from "@/features/holo/blocks/storefront/kit";

export type SlotKind = "brand" | "landmark" | "arterial" | "banner";
export type Slot = {
  kind: SlotKind;
  /** screen centre */
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  /** pole from the screen's bottom edge to the ground */
  pole: boolean;
  /** brand screens: the building's slug */
  slug?: string;
  /** stable per-slot seed 0..1 */
  seed: number;
  label: string;
};

export type RoomLike = { slug: string; x: number; y: number; netVotes: number; profile: { name: string } };
export type BoxOf = (slug: string) => { x: number; z: number; w: number; d: number; h: number } | null;
export type RoadLike = { cls: number; pts: Float32Array; seed: number };
export type DistrictLike = { roads: RoadLike[]; isWater: (x: number, z: number) => boolean };

/** world units per grid cell on the map (C-2's district CELL) */
export const CELL = 40;
/** screens on poles start above the filler city */
const POLE_BOTTOM = 25;
/** landmark screens: radius (m) north of the Tribe Center and bottom height (above the district plates at 26 m) */
const LM_R = 440;
const LM_BOTTOM = 36;

const frac = (x: number) => x - Math.floor(x);
const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};
const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, tz - fz);
/** blend a yaw towards "face south" (the default view) so screens stay readable from the home camera */
const southish = (yaw: number, k: number) => Math.atan2(Math.sin(yaw) * (1 - k), Math.cos(yaw) * (1 - k) + k);

export function planSlots(
  rooms: RoomLike[],
  boxOf: BoxOf,
  district: DistrictLike | null,
  opts: { maxBrand?: number; arterials?: number; brandScreen?: (slug: string) => boolean } = {},
): Slot[] {
  const out: Slot[] = [];
  // ---------- clear zone (grid cells) ----------
  const taken = new Set<string>();
  const key = (gx: number, gy: number) => `${gx},${gy}`;
  for (let gx = -1; gx <= 2; gx++) for (let gy = -1; gy <= 2; gy++) taken.add(key(gx, gy));
  for (const r of rooms) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) taken.add(key(r.x + dx, r.y + dy));
  const cellOf = (x: number, z: number) => key(Math.floor(x / CELL) + 1, Math.floor(z / CELL) + 1);
  /** a pole slot of half width hw at (x, z) is free when none of its footprint cells is in the clear zone */
  const free = (x: number, z: number, hw: number) => {
    for (const o of [-hw, 0, hw]) {
      if (taken.has(cellOf(x + o, z)) || taken.has(cellOf(x, z + o))) return false;
    }
    if (district?.isWater(x, z)) return false;
    return !out.some((s) => s.pole && Math.hypot(s.x - x, s.z - z) < Math.max(s.w, hw * 2) * 0.9 + 12);
  };
  // extent of the live grid (landmarks stand just outside it)
  let gx0 = -1, gx1 = 2, gy0 = -1, gy1 = 2;
  for (const r of rooms) {
    gx0 = Math.min(gx0, r.x - 1);
    gx1 = Math.max(gx1, r.x + 1);
    gy0 = Math.min(gy0, r.y - 1);
    gy1 = Math.max(gy1, r.y + 1);
  }
  const north = (gy0 - 1) * CELL - 14; // world z just north of the clear zone
  const cx = ((gx0 + gx1 + 1) / 2 - 1) * CELL;

  // ---------- brand screens: the upper south facade of each brand building ----------
  const brands = [...rooms].sort((a, b) => Math.hypot(a.x - 0.5, a.y - 0.5) - Math.hypot(b.x - 0.5, b.y - 0.5)).slice(0, opts.maxBrand ?? 24);
  for (const r of brands) {
    // storefronts: only the archetypes with an LED facade (creator studio, arcade) carry a brand screen, and it hangs
    // above the shopfront band (fascia sign + its small neon sign) so the storefront stays readable
    if (opts.brandScreen && !opts.brandScreen(r.slug)) continue;
    const b = boxOf(r.slug);
    if (!b) continue;
    const w = b.w * 0.82;
    const top = b.h - Math.min(2.2, b.h * 0.06);
    const bottom = shopBand(b.w, 1).U + 3.2;
    const h = Math.min(w * 0.5, b.h * 0.42, top - bottom);
    if (h < 4) continue;
    const ww = h * 2;
    out.push({
      kind: "brand",
      x: b.x,
      y: top - h / 2,
      z: b.z + b.d / 2 + 0.7,
      yaw: 0,
      w: ww,
      h,
      pole: false,
      slug: r.slug,
      seed: hashOf(r.slug),
      label: `${r.profile.name}`.slice(0, 16),
    });
  }

  // ---------- landmarks: three huge screens behind the core (the backdrop of the home view) ----------
  // beyond C-2's brand ring (clearings to ~260 m) and its category district plates (340 m, y 26 m, 150 m wide)
  const LW = 96;
  const LH = 48;
  const far = Math.min(north - 30, -LM_R);
  const lm: [number, number][] = [
    [cx, far - 20],
    [cx - 230, far + 30],
    [cx + 230, far + 30],
  ];
  lm.forEach(([x, z], i) => {
    const yaw = southish(yawTo(x, z, cx, 0), 0.55);
    out.push({ kind: "landmark", x, y: LM_BOTTOM + LH / 2 + (i === 0 ? 8 : 0), z, yaw, w: LW, h: LH, pole: true, seed: frac(0.37 + i * 0.29), label: `VT-LM ${String(i + 1).padStart(2, "0")} · NORTH` });
  });

  // ---------- core screens: between the plaza ring and the brand ring (visible in the home view) ----------
  {
    const CW = 52;
    const CH = 26;
    let made = 0;
    // only the pole needs a free plot (the screen floats above 30 m); north half first, spread out
    const degs = [-90, -130, -50, -110, -70, -150, -30, -170, -10];
    for (const deg of degs) {
      if (made >= 3) break;
      const a = (deg * Math.PI) / 180;
      for (const r of [100, 108, 116, 124]) {
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (!free(x, z, 2) || out.some((o) => o.label.startsWith("VT-CORE") && Math.hypot(o.x - x, o.z - z) < CW * 1.4)) continue;
        out.push({ kind: "landmark", x, y: 30 + CH / 2 + made * 4, z, yaw: yawTo(x, z, x * 0.3, 900), w: CW, h: CH, pole: true, seed: frac(0.71 + made * 0.19), label: `VT-CORE ${made + 1}` });
        made++;
        break;
      }
    }
  }

  // ---------- Tribe Center: four vertical banners at the plaza corners ----------
  const pc = CELL * 0.8;
  [
    [-pc, pc],
    [pc, pc],
    [-pc, -pc],
    [pc, -pc],
  ].forEach(([x, z], i) => {
    // all four read from the default (south) view, turned a little outwards
    out.push({ kind: "banner", x, y: 2 + 17, z, yaw: Math.sign(x) * (z > 0 ? 0.45 : 0.25), w: 7, h: 34, pole: true, seed: frac(0.11 + i * 0.23), label: `VT-TC ${i + 1}` });
  });

  // ---------- along the arterials (outside the clear zone), on poles above the fillers ----------
  const want = opts.arterials ?? 22;
  const AW = 30;
  const AH = 15;
  const tryAt = (x: number, z: number, dirX: number, dirZ: number, side: number, label: string) => {
    if (out.filter((s) => s.kind === "arterial").length >= want) return;
    // stand 8 m beside the centreline (the fillers keep ~9.5 m clear of an arterial)
    const nx = -dirZ * side;
    const nz = dirX * side;
    const px = x + nx * 8;
    const pz = z + nz * 8;
    if (!free(px, pz, AW / 2)) return;
    // face the default camera (it looks north from the south): towards a point far south of the screen
    const yaw = yawTo(px, pz, px * 0.35, Math.max(900, pz + 500));
    out.push({ kind: "arterial", x: px, y: POLE_BOTTOM + AH / 2 + frac(hashOf(label) * 7) * 12, z: pz, yaw, w: AW, h: AH, pole: true, seed: hashOf(label), label });
  };
  // the core's main axes (k = 0 streets) outside the brand zone
  const axes = [460, 590, 720];
  axes.forEach((d, i) => {
    tryAt(0, d, 0, 1, i % 2 ? 1 : -1, `VT-AX S${i + 1}`);
    tryAt(0, -d - 60, 0, -1, i % 2 ? -1 : 1, `VT-AX N${i + 1}`);
    tryAt(d, 0, 1, 0, i % 2 ? 1 : -1, `VT-AX E${i + 1}`);
    tryAt(-d, 0, -1, 0, i % 2 ? -1 : 1, `VT-AX W${i + 1}`);
  });
  // radial arterials and the boulevard ring (district road class 0)
  if (district) {
    const arts = district.roads.filter((r) => r.cls === 0).sort((a, b) => a.seed - b.seed);
    for (const r of arts) {
      const p = r.pts;
      const m = p.length / 2;
      if (m < 4) continue;
      let along = 0;
      let nextAt = 60 + frac(r.seed * 0.618) * 120;
      for (let i = 1; i < m; i++) {
        const dx = p[i * 2] - p[i * 2 - 2];
        const dz = p[i * 2 + 1] - p[i * 2 - 1];
        const l = Math.hypot(dx, dz) || 1;
        along += l;
        if (along < nextAt) continue;
        nextAt += 340;
        const x = p[i * 2];
        const z = p[i * 2 + 1];
        const rr = Math.hypot(x, z);
        if (rr < 420 || rr > 1500) continue;
        tryAt(x, z, dx / l, dz / l, i % 2 ? 1 : -1, `VT-RD ${String(Math.round(r.seed)).padStart(3, "0")}·${i}`);
      }
    }
  }
  return out;
}
