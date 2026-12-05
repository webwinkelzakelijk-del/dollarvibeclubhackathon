/**
 * T-7 mall life — where every animated thing lives (pure data, shared by the renderer and the check).
 *
 * The default camera is a fixed dimetric view along TO_CAMERA (+x +y +z). A ray from a store front toward the
 * camera only travels to larger x / z / y, so anything placed BEHIND the store-front planes, on the outer
 * facades, flat on a floor, or low enough on a walkway can never cover a storefront. Every volume below is
 * tested by ./check.ts against the same store-front samples as T-6's ad check (0 hits required).
 */
import { levelCount, levelFrontEdges, levelX, levelY, levelZ, PLAZA, TERRACE, terraceDome, terraceSlots } from "@/lib/terraces";
import { safeAnchors, TO_CAMERA } from "@/features/terrace/ads/anchors";
import { adAnchors } from "@/features/city3d/terrace-props";
import { DAIS_Y, plazaFrame } from "@/features/terrace/plaza/layout";

export type V3 = { x: number; y: number; z: number };
/** oriented box (yaw about +Y), half sizes */
export type Vol = { name: string; c: V3; h: V3; yaw: number };
type RoomXY = { x: number; y: number; slug?: string };

const F = TERRACE.front;
const D = TERRACE.unitDepth;

/** store-front sample points (same sampling as T-6's ads overlap check) */
export function storeSamples(rooms: RoomXY[], step = 0.04): { p: V3; id: string }[] {
  const out: { p: V3; id: string }[] = [];
  for (const { slot } of terraceSlots(rooms as { x: number; y: number; slug: string }[])) {
    const { box, position } = slot;
    const id = `L${slot.level}-${slot.wing}${slot.index}`;
    for (let k = 0.02; k <= 0.98; k += step)
      for (let y = 0; y <= TERRACE.ceiling; y += step)
        out.push({ id, p: slot.facing === "+z" ? { x: box.x0 + (box.x1 - box.x0) * k, y: position.y + y, z: box.z1 + 0.001 } : { x: box.x1 + 0.001, y: position.y + y, z: box.z0 + (box.z1 - box.z0) * k } });
  }
  return out;
}

/** does the ray p + t*TO_CAMERA (t > 0) pass through the oriented box? */
export function rayHitsVol(p: V3, b: Vol, d: V3 = TO_CAMERA): boolean {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  const rx = p.x - b.c.x,
    ry = p.y - b.c.y,
    rz = p.z - b.c.z;
  const lp = [rx * c - rz * s, ry, rx * s + rz * c];
  const ld = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
  const h = [b.h.x, b.h.y, b.h.z];
  let t0 = 0,
    t1 = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-9) {
      if (Math.abs(lp[i]) > h[i]) return false;
      continue;
    }
    let a = (-h[i] - lp[i]) / ld[i],
      bb = (h[i] - lp[i]) / ld[i];
    if (a > bb) [a, bb] = [bb, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, bb);
    if (t0 > t1) return false;
  }
  return true;
}

/** a sphere-ish point volume is safe when no store-front ray passes within its box */
export function covers(samples: { p: V3 }[], v: Vol): boolean {
  for (const s of samples) if (rayHitsVol(s.p, v)) return true;
  return false;
}

/** seeded rng */
export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export type LifeLayout = ReturnType<typeof lifeLayout>;

export function lifeLayout(rooms: RoomXY[]) {
  const levels = levelCount(rooms as { x: number; y: number }[]);
  const top = levels - 1;
  const dome = terraceDome(rooms as { x: number; y: number }[]);
  const Xt = levelX(top),
    Zt = levelZ(top);
  // behind every store-front plane: x below the deepest wall-B front OR z below the deepest wall-A front
  const backX = Xt - 0.12,
    backZ = Zt - 0.12;
  const domeY = (r: number) => dome.baseY + dome.scaleY * Math.sqrt(Math.max(0, dome.R * dome.R - r * r));
  const topY = levelY(top) + TERRACE.ceiling + 0.15; // roof cap top
  const samples = storeSamples(rooms, 0.08);
  const safe = (v: Vol) => !covers(samples, v);

  /* ---------------- drifting motes (by day) / sparkles (by night): high in the dome behind the mall */
  const motes: { p: V3; kind: number }[] = [];
  const amp = 0.14; // drift amplitude (shader), the check box includes it
  {
    const r = rng(11);
    let guard = 0;
    while (motes.length < 320 && guard++ < 20000) {
      const th = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * dome.R * 0.9;
      const x = dome.cx + Math.cos(th) * rad,
        z = dome.cz + Math.sin(th) * rad;
      if (!(x < backX - amp || z < backZ - amp)) continue;
      const y = 0.6 + r() * (domeY(rad) - 0.9);
      if (y < 0.6 || y > domeY(rad) - 0.3) continue;
      const v: Vol = { name: "mote", c: { x, y, z }, h: { x: amp + 0.02, y: amp + 0.02, z: amp + 0.02 }, yaw: 0 };
      if (safe(v)) motes.push({ p: { x, y, z }, kind: 0 });
    }
    // fireflies: low over the moat in front of the mall (night)
    guard = 0;
    let n = 0;
    while (n < 120 && guard++ < 20000) {
      const th = r() * Math.PI * 2;
      const rad = dome.R * (0.62 + r() * 0.3);
      const x = dome.cx + Math.cos(th) * rad,
        z = dome.cz + Math.sin(th) * rad;
      if (!(x > F + 0.35 || z > F + 0.35)) continue;
      const y = 0.08 + r() * 0.5;
      const v: Vol = { name: "firefly", c: { x, y, z }, h: { x: amp + 0.02, y: amp + 0.02, z: amp + 0.02 }, yaw: 0 };
      if (safe(v)) {
        motes.push({ p: { x, y, z }, kind: 1 });
        n++;
      }
    }
  }

  /* ---------------- drones with a small VIBE TRIBE banner: a slow ping-pong along a high arc behind the mall */
  const droneR = dome.R * 0.66;
  // fly above the hanging stage media wall (it sits over the top level's lift corner), dome permitting (T-6)
  const stage = safeAnchors(adAnchors([], levels)).find((a) => a.kind === "stage_wall");
  const stageTop = stage ? stage.center.y + stage.height / 2 + 0.2 : 0;
  const droneY = Math.min(Math.max(topY + 1.25, stageTop + 0.55), domeY(droneR) - 0.6);
  const droneBox = (th: number): Vol => ({ name: "drone", c: { x: dome.cx + Math.cos(th) * droneR, y: droneY - 0.12, z: dome.cz + Math.sin(th) * droneR }, h: { x: 0.36, y: 0.36, z: 0.36 }, yaw: 0 });
  // the safe arc: widest run of angles (around the back, 225 deg) whose drone box covers no store
  let a0 = (225 * Math.PI) / 180,
    a1 = a0;
  for (let k = 0; k < 90; k++) {
    const t = a0 - 0.02;
    if (!safe(droneBox(t))) break;
    a0 = t;
  }
  for (let k = 0; k < 90; k++) {
    const t = a1 + 0.02;
    if (!safe(droneBox(t))) break;
    a1 = t;
  }
  const drones = { r: droneR, y: droneY, a0: a0 + 0.08, a1: a1 - 0.08, count: 3 };

  /* ---------------- kinetic mobiles: hanging from the dome on both sides of the stage media wall, behind the mall */
  const mobR = dome.R * 0.5;
  const mobiles = [Math.PI * 1.0 + 0.12, Math.PI * 1.5 - 0.12].map((th, i) => {
    const x = dome.cx + Math.cos(th) * mobR,
      z = dome.cz + Math.sin(th) * mobR;
    const y0 = topY + 0.55,
      y1 = domeY(mobR) - 0.05;
    return { name: `mobile-${i}`, x, z, y0, y1, radius: 0.55 };
  });

  /* ---------------- walkway turntables (plinth + rotating hologram), low, 0.3 in from the railing */
  const turntables: { x: number; y: number; z: number; level: number }[] = [];
  for (let L = 0; L < levels; L++) {
    const y = levelY(L);
    const X = levelX(L),
      Z = levelZ(L);
    // walkway front edge: the railing line (level 0: the plaza edge)
    const edgeZ = L === 0 ? PLAZA.z0 : levelFrontEdges(L)[0].a[1];
    const edgeX = L === 0 ? PLAZA.x0 : levelFrontEdges(L)[1].a[0];
    const rowEnd = F - TERRACE.endBay - 0.35;
    const zA = edgeZ - 0.2; // back arm walkway, just inside the railing (store rays pass above it)
    const xB = edgeX - 0.2;
    const mid = (X + D + rowEnd) / 2 + 0.35;
    turntables.push({ x: mid, y, z: zA, level: L }, { x: xB, y, z: (Z + D + rowEnd) / 2 + 0.35, level: L });
  }

  /* ---------------- fountain ripples: an annulus on the dais around T-5's fountain */
  const pf = plazaFrame(PLAZA);
  const k = pf.half / 1.9;
  const ripples = { x: pf.cx, z: pf.cz, y: DAIS_Y + 0.011, r0: 0.92 * k, r1: 1.78 * k };

  /* ---------------- LED chase: along the teal LED strips on every upper slab's front edges */
  const chase: { a: [number, number]; b: [number, number]; y0: number; y1: number; alongX: boolean }[] = [];
  for (let L = 1; L < levels; L++) {
    const y = levelY(L);
    for (const { a, b } of levelFrontEdges(L)) chase.push({ a, b, y0: y - TERRACE.slab * 0.55, y1: y - TERRACE.slab * 0.5, alongX: a[1] === b[1] });
  }

  /* ---------------- facade features on the top level's outer masses (x = F face: arrivals board; z = F face: LED rain) */
  const mass = { u0: Zt, u1: top > 0 ? levelZ(top - 1) - 0.03 : Zt + 1, y1: levelY(top) - TERRACE.slab };
  const massB = { u0: Xt, u1: top > 0 ? levelX(top - 1) - 0.03 : Xt + 1, y1: levelY(top) - TERRACE.slab };
  // both panels sit on the outer corner side of their face, clear of T-6's atrium banners hanging further in
  const bw = Math.min(0.7, mass.u1 - mass.u0 - 0.2);
  const board = { x: F + 0.05, z: mass.u0 + 0.06 + bw / 2, y: mass.y1 - 0.4, w: bw, h: bw * 0.62 };
  const rw = Math.min(0.62, massB.u1 - massB.u0 - 0.24);
  const rain = { x: massB.u0 + 0.06 + rw / 2, z: F + 0.05, y0: 0.45, y1: massB.y1 - 0.2, w: rw };

  return { levels, top, dome, topY, samples, motes, amp, drones, mobiles, turntables, ripples, chase, board, rain };
}

/** every volume the life module occupies (for the occlusion + overlap checks) */
export function lifeVolumes(l: LifeLayout): Vol[] {
  const out: Vol[] = [];
  for (const m of l.motes) out.push({ name: m.kind ? "firefly" : "mote", c: m.p, h: { x: l.amp + 0.02, y: l.amp + 0.02, z: l.amp + 0.02 }, yaw: 0 });
  for (let a = l.drones.a0; a <= l.drones.a1 + 1e-6; a += 0.02)
    out.push({ name: "drone-path", c: { x: l.dome.cx + Math.cos(a) * l.drones.r, y: l.drones.y - 0.12, z: l.dome.cz + Math.sin(a) * l.drones.r }, h: { x: 0.36, y: 0.36, z: 0.36 }, yaw: 0 });
  for (const m of l.mobiles) out.push({ name: m.name, c: { x: m.x, y: (m.y0 + m.y1) / 2, z: m.z }, h: { x: m.radius, y: (m.y1 - m.y0) / 2, z: m.radius }, yaw: 0 });
  for (const t of l.turntables) out.push({ name: `turntable-L${t.level}`, c: { x: t.x, y: t.y + 0.2, z: t.z }, h: { x: 0.12, y: 0.2, z: 0.12 }, yaw: 0 });
  out.push({ name: "ripples", c: { x: l.ripples.x, y: l.ripples.y, z: l.ripples.z }, h: { x: l.ripples.r1, y: 0.002, z: l.ripples.r1 }, yaw: 0 });
  for (const c of l.chase) {
    const [x0, z0] = c.a,
      [x1, z1] = c.b;
    out.push({ name: "chase", c: { x: (x0 + x1) / 2 + (c.alongX ? 0 : 0.022), y: (c.y0 + c.y1) / 2, z: (z0 + z1) / 2 + (c.alongX ? 0.022 : 0) }, h: { x: c.alongX ? Math.abs(x1 - x0) / 2 : 0.002, y: (c.y1 - c.y0) / 2, z: c.alongX ? 0.002 : Math.abs(z1 - z0) / 2 }, yaw: 0 });
  }
  out.push({ name: "board", c: { x: l.board.x, y: l.board.y, z: l.board.z }, h: { x: 0.02, y: l.board.h / 2, z: l.board.w / 2 }, yaw: 0 });
  out.push({ name: "rain", c: { x: l.rain.x, y: (l.rain.y0 + l.rain.y1) / 2, z: l.rain.z }, h: { x: l.rain.w / 2, y: (l.rain.y1 - l.rain.y0) / 2, z: 0.02 }, yaw: 0 });
  return out;
}
