/**
 * C-3 — REAL ROOM TRANSITION: click a brand building -> the camera flies to it -> the building OPENS (facade
 * dissolves top-down with a teal cut; a cutaway shell builds up) -> the camera dives in (dolly zoom from the map's
 * 34 deg perspective into the brief's fixed 2:1 dimetric angle, orthographic at rest, light from the upper left) ->
 * the room art sits on the shell's floor, pixel-aligned, the city around it veiled. BACK reverses all of it and
 * lands on the exact previous camera.
 *
 *   const blocks = withRoom(mountBlocks(…), map, { rooms, onOpenProfile, reducedMotion })
 *
 * Contract: ./types.ts. The camera is driven from an onFrame callback (runs after the map's camera update and
 * before its render), so the map's controller stays the owner of the camera state; on exit we hand the lens back.
 * Zero per-frame allocations; wall-clock timeline; exponential easing; 2 draw calls while a room is open
 * (veil + shell).
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import type { RoomApi, RoomFrame, RoomOptions, RoomSpotFrame, P3 } from "./types";
import { RO_SHELL, buildShellGeometry, makeShellMaterial, makeVeil } from "./shell";
import { buildRoom, specFor, type BuiltRoom } from "./kit/build";

export type * from "./types";

/** the subset of the map the room needs (HoloMap from the host contract satisfies it) */
export type RoomMap = {
  camera: () => THREE.Camera;
  layer: (name: string) => THREE.Group;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  cellSize: number;
  camera3: {
    flyTo: (target: P3, opts?: { distance?: number; tilt?: number; ms?: number }) => Promise<void>;
    getState: () => unknown;
    setState: (state: unknown, opts?: { ms?: number }) => Promise<void>;
    setInputLocked?: (locked: boolean) => void;
  };
  kineticPulse?: (strength?: number, duration?: number, radial?: number) => void;
  /** for the still city backdrop while settled inside a room (optional: without them the city stays live) */
  renderer?: THREE.WebGLRenderer;
  scene?: THREE.Scene;
  timeUniform?: { value: number };
};

/** the subset of the blocks handle the room needs (C-2 adds w/d/h + setRoomCut; both feature-detected) */
export type RoomBlocks = {
  info: (slug: string) => { slug: string; base: P3; top: P3; gold: boolean; floors: number; name?: string; w?: number; d?: number; h?: number } | null;
  hover: (slug: string | null) => void;
  pick: (x: number, y: number) => string | null;
  update: (rooms: LiveRoom[]) => void;
  setRoomCut?: (slug: string | null, cut: number) => void;
  focused?: string | null;
  setTier?: (tier: 0 | 1 | 2 | 3 | 4) => void;
};

/** ?roomslow=N stretches the whole transition N times (frame strips / reviews); 1 in normal use */
const SLOW = (() => {
  try {
    const n = Number(new URLSearchParams(window.location.search).get("roomslow"));
    return n > 0 && n <= 20 ? n : 1;
  } catch {
    return 1;
  }
})();
const FLY_MS = 1000;
/** the open timeline starts this far into the flight (the dive blends from the live, still-flying camera) */
const OPEN_DELAY = 560;
const OPEN_MS = 1700;
const CLOSE_MS = 1100;
const BACK_MS = 1000;
/** brief p.8: floor edges run 2 px across for every 1 px up -> 30 deg elevation (polar 60 deg) */
const ISO_POLAR = THREE.MathUtils.degToRad(60);
/** lens at the end of the dolly zoom (then blended to a true orthographic projection); 7 deg keeps the eye
 *  ~350 m out, inside the city fog range (the map fogs by distance from the camera) */
const ISO_FOV = 7;

const now = () => performance.now();
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0..1 of p inside [a, b] */
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);
const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

type Geo = {
  slug: string;
  room: LiveRoom | null;
  /** floor centre (world) */
  F: THREE.Vector3;
  /** shell side, art floor side, wall height, slab depth */
  s: number;
  a: number;
  top: number;
  bottom: number;
  /** iso heading (rad) and basis: o (to the camera), up (screen up), right (screen right) */
  H: number;
  o: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
  /** world units per art px */
  k: number;
  /** camera target at rest (centre of the room content) */
  C: THREE.Vector3;
  /** back corner, top of the walls (sign) */
  signAt: THREE.Vector3;
  gold: boolean;
  floors: number;
  name: string;
  artUrl: string;
  mf: { x: number; y: number; w: number; h: number };
  /** the 3D toon room (null = the art diorama) */
  built: BuiltRoom | null;
  /** world anchors of frame.spots (same order) */
  spotAt: THREE.Vector3[];
};

/** 3D toon rooms by default; ?room=art keeps the phase-1 art diorama */
const want3d = () => typeof window === "undefined" || !/[?&]room=art\b/.test(window.location.search);

/**
 * ?roomspace=demo: give a room without space-editor data a demo space (2 screens, 3 hotspots, sparkles), for
 * reviews and frame strips only; real rooms use their approved profile.space.
 */
function withDemoSpace(room: LiveRoom | null): LiveRoom | null {
  if (!room || typeof window === "undefined" || new URLSearchParams(window.location.search).get("roomspace") !== "demo") return room;
  if (room.profile.space?.screens?.length || room.profile.space?.hotspots?.length) return room;
  const site = room.profile.website ?? room.profile.cta?.url;
  const space = {
    placements: [],
    screens: [
      { id: "demo-1", slot: "lobby" as const, kind: "product" as const, title: "Starter pack", body: "Everything you need to ship your first build this weekend.", price: "$49", link: site },
      { id: "demo-2", slot: "lobby" as const, kind: "youtube" as const, title: "Latest episode", body: "Live build, start to deploy.", src: "https://www.youtube.com/" },
    ],
    hotspots: [
      { id: "h1", x: 120, y: 330, kind: "info" as const, label: "Open hours", body: "Mon to Fri, 9:00 to 18:00 CET. Book a call any time." },
      { id: "h2", x: 300, y: 430, kind: "product" as const, label: "Merch", price: "$25", body: "Hoodie in the brand colours.", url: site },
      { id: "h3", x: 400, y: 250, kind: "link" as const, label: "Newsletter", url: site },
    ],
    ambient: { effect: "sparkles" as const },
  };
  return { ...room, profile: { ...room.profile, space } } as LiveRoom;
}

export function withRoom<B extends RoomBlocks>(blocks: B, map: RoomMap, opts: RoomOptions): B & RoomApi {
  const cell = map.cellSize;
  const bySlug = new Map<string, LiveRoom>(opts.rooms.map((r) => [r.slug, r]));
  const reduced = () => !!opts.reducedMotion || (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const viewport = () => opts.viewport?.() ?? { width: window.innerWidth, height: window.innerHeight };

  const root = map.layer("room");
  // a Group's renderOrder sorts everything under it (three's groupOrder): the room layer draws after every city
  // layer (the map gives layers 2), whatever renderOrder their own meshes use (signs, labels)
  root.renderOrder = 990;
  const veil = makeVeil();
  const shellMat = makeShellMaterial();
  const shell = new THREE.Mesh(new THREE.BufferGeometry(), shellMat);
  shell.renderOrder = RO_SHELL;
  shell.frustumCulled = false;
  shell.name = "holo-room:shell";
  veil.visible = shell.visible = false;
  root.add(veil, shell);

  /* --------------------------------------------------------------- state */
  let geo: Geo | null = null;
  /** timeline progress 0 (map) .. 1 (inside) and its direction */
  let p = 0;
  let dir: 0 | 1 | -1 = 0;
  let tFrom = 0;
  let pFrom = 0;
  let saved: unknown = null;
  let animating = false;
  let lastCut = -1;
  let baseFov = 34;
  let overriding = false;
  let openTimer = 0;
  let resolveOpen: (() => void) | null = null;
  let resolveClose: (() => void) | null = null;
  let tier = opts.tier ?? 3;
  // small orbit inside a 3D room (drag): yaw / pitch offsets from the iso pose, spring back on release
  let yaw = 0;
  let pitch = 0;
  let yawTo = 0;
  let pitchTo = 0;

  // scratch (zero per-frame allocations)
  const f = new THREE.Vector3();
  const T = new THREE.Vector3();
  const TL = new THREE.Vector3();
  const v = new THREE.Vector3();
  const Po = new THREE.Matrix4();
  const frame: RoomFrame = {
    slug: "",
    room: null,
    name: "",
    artUrl: "",
    gold: false,
    floors: 1,
    quad: new Float64Array(8),
    quadOk: false,
    art: 0,
    ui: 0,
    veil: 0,
    sign: { x: 0, y: 0, ok: false },
    center: { x: 0, y: 0, r: 0 },
    mf: { x: 330, y: 300, w: 80, h: 80 },
    closing: false,
    spots: [],
    inside: false,
  };

  function setAnim(on: boolean) {
    if (on === animating) return;
    animating = on;
    map.setAnimating(on);
  }

  /* --------------------------------------------------------------- geometry of one room */
  function makeGeo(slug: string): Geo | null {
    const i = blocks.info(slug);
    if (!i) return null;
    const room = withDemoSpace(bySlug.get(slug) ?? null);
    const w = i.w ?? cell * 0.56;
    const d = i.d ?? cell * 0.56;
    const h = i.h ?? Math.max(cell * 0.5, i.top.y - i.base.y);
    const s = Math.min(w, d);
    const a = s * 0.88;
    const bottom = s * 0.06;
    const k = (a * Math.SQRT2) / 512;
    // the art may rise to the canvas top: 256 px above the back corner = 256 k / sin(polar) world metres
    const artH = (256 * k) / Math.sin(ISO_POLAR);
    const top3d = want3d();
    const top = top3d ? (a / 10) * 6.0 : Math.max(artH * 0.6, Math.min(h - bottom, artH * 1.02));
    // iso heading: the nearest diagonal (45 + 90 n deg) to the visitor's current heading, so the turn is short
    const cam = map.camera();
    cam.getWorldDirection(f);
    const hLive = Math.atan2(-f.x, -f.z);
    const q = Math.PI / 2;
    const H = Math.round((hLive - Math.PI / 4) / q) * q + Math.PI / 4;
    const sp = Math.sin(ISO_POLAR);
    const cp = Math.cos(ISO_POLAR);
    const o = new THREE.Vector3(sp * Math.sin(H), cp, sp * Math.cos(H));
    const up = new THREE.Vector3(-cp * Math.sin(H), sp, -cp * Math.cos(H));
    const right = new THREE.Vector3().crossVectors(up, o).normalize();
    const F = new THREE.Vector3(i.base.x, i.base.y + bottom, i.base.z);
    // content centre: the art canvas centre is 128 px above the floor centre (screen up)
    const C = F.clone().addScaledVector(up, 128 * k);
    const back = new THREE.Vector3(-Math.sin(H), 0, -Math.cos(H));
    const signAt = F.clone().addScaledVector(back, (s / 2) * Math.SQRT2).add(new THREE.Vector3(0, top, 0));
    return {
      slug,
      room,
      F,
      s,
      a,
      top,
      bottom,
      H,
      o,
      up,
      right,
      k,
      C,
      signAt,
      gold: i.gold,
      floors: i.floors,
      name: room?.profile.name ?? i.name ?? slug,
      artUrl: room?.artUrl ?? "",
      mf: room?.mainframe ? { x: room.mainframe.x, y: room.mainframe.y, w: room.mainframe.w, h: room.mainframe.h } : { x: 330, y: 300, w: 80, h: 80 },
      built: null,
      spotAt: [],
    };
  }

  function buildShell(g: Geo) {
    shell.geometry.dispose();
    shell.geometry = buildShellGeometry({ side: g.s, top: g.top, bottom: g.bottom, backX: -Math.sin(g.H), backZ: -Math.cos(g.H), floorH: g.top / 3 });
    shell.position.copy(g.F);
    shell.updateMatrixWorld();
    const u = shellMat.uniforms;
    u.uTop.value = g.top;
    u.uBottom.value = g.bottom;
    u.uFloorH.value = g.top / 3;
    u.uBuild.value = 0;
    if (want3d()) {
      try {
        const t0 = performance.now();
        const built = buildRoom(specFor(g.room, g.slug), tier);
        try {
          performance.measure("holo:room-build", { start: t0, end: performance.now() });
        } catch {}
        built.group.position.copy(g.F);
        built.group.rotation.y = g.H - Math.PI / 4;
        built.group.scale.setScalar(g.a / 10);
        built.group.updateMatrixWorld(true);
        // toon light from the upper left of the iso view (and a little from the camera side)
        built.toon.uniforms.uL.value.set(0, 0.6, 0).addScaledVector(g.right, -0.55).addScaledVector(g.up, 0.45).addScaledVector(g.o, 0.35).normalize();
        if (map.timeUniform) {
          built.glow.uniforms.uTime = built.screen.uniforms.uTime = map.timeUniform;
          if (built.fx) built.fx.uniforms.uTime = map.timeUniform;
        }
        // C-10 / D-1: the window light inside follows the time of day (the map's shared tint; 1,1,1 at night)
        const roomTint = (map as { shared?: { uRoomTint?: THREE.IUniform } }).shared?.uRoomTint;
        if (roomTint) built.toon.uniforms.uTint = roomTint;
        root.add(built.group);
        g.built = built;
      } catch (e) {
        console.warn("[room] 3D room failed, art diorama instead", e);
        g.built = null;
      }
    }
  }
  function dropBuilt(g: Geo | null) {
    if (!g?.built) return;
    root.remove(g.built.group);
    g.built.dispose();
    g.built = null;
  }

  /** owner's link for the big art screen: the profile's call to action, else the website */
  const ownerLink = (r: LiveRoom | null) => r?.profile.cta?.url ?? r?.profile.website ?? null;
  const httpOnly = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);
  /**
   * An owner hotspot sits on the 512 art canvas: in the art diorama it is a point on the art plane; in a 3D room
   * we cast the iso view ray through that point onto the room's floor or back walls, so it stays on the object it
   * marks even while the visitor orbits.
   */
  function hotspotWorld(g: Geo, px: number, py: number, out: THREE.Vector3) {
    artPoint(g, px, py, out);
    if (!g.built) return out;
    const grp = g.built.group;
    const o = grp.worldToLocal(out.clone());
    const far = grp.worldToLocal(out.clone().addScaledVector(g.o, -100));
    const d = far.sub(o).normalize();
    let best = Infinity;
    const hit = new THREE.Vector3();
    const tryT = (t: number, ok: (p: THREE.Vector3) => boolean) => {
      if (!(t > -50 && t < best)) return;
      const q = o.clone().addScaledVector(d, t);
      if (ok(q)) {
        best = t;
        hit.copy(q);
      }
    };
    if (Math.abs(d.y) > 1e-6) tryT(-o.y / d.y, (q) => Math.abs(q.x) <= 5 && Math.abs(q.z) <= 5);
    if (Math.abs(d.x) > 1e-6) tryT((-4.9 - o.x) / d.x, (q) => q.z >= -5 && q.z <= 5 && q.y >= 0 && q.y <= 6);
    if (Math.abs(d.z) > 1e-6) tryT((-4.9 - o.z) / d.z, (q) => q.x >= -5 && q.x <= 5 && q.y >= 0 && q.y <= 6);
    if (best === Infinity) hit.set(0, 0, 0);
    return out.copy(grp.localToWorld(hit));
  }
  function makeSpots(g: Geo) {
    const spots: RoomSpotFrame[] = [];
    const at: THREE.Vector3[] = [];
    const base = { x: 0, y: 0, ok: false };
    if (g.built) {
      for (const sp of g.built.spots) {
        const href = sp.kind === "screen" ? httpOnly(ownerLink(g.room)) : sp.kind === "owner-screen" ? httpOnly(sp.screen?.link) : null;
        // the art screen without a link opens the profile instead (still useful)
        spots.push({ id: sp.id, kind: sp.kind, label: sp.kind === "screen" && !href ? "Open profile" : sp.label, href, ...base });
        at.push(g.built.group.localToWorld(sp.at.clone()));
      }
    }
    for (const hs of (g.room?.profile.space?.hotspots ?? []).slice(0, 24)) {
      spots.push({ id: `hs:${hs.id}`, kind: "hotspot", label: hs.label, href: httpOnly(hs.url), body: hs.body, price: hs.price, hsKind: hs.kind, ...base });
      at.push(hotspotWorld(g, hs.x, hs.y, new THREE.Vector3()));
    }
    g.spotAt = at;
    frame.spots = spots;
  }

  /** half the visible height (world) at rest so the room fits the viewport (phones: fit the width) */
  function fitHalfH(g: Geo, aspect: number): number {
    const wc = g.s * Math.SQRT2 * 1.08;
    const hc = g.a * Math.SQRT2 * 1.2;
    const phone = aspect < 0.8;
    const fillH = phone ? 0.56 : 0.66;
    const fillW = phone ? 0.92 : 0.6;
    return Math.max(hc / (2 * fillH), wc / (2 * fillW * aspect));
  }

  /* --------------------------------------------------------------- camera override (every frame while open) */
  function poseCamera(g: Geo, w: number, ortho: number) {
    const cam = map.camera() as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return;
    // the live pose the map's controller just applied
    cam.getWorldDirection(f);
    const fy = Math.min(-1e-3, f.y);
    const DL = -cam.position.y / fy;
    TL.copy(cam.position).addScaledVector(f, DL);
    const phiL = Math.acos(clamp01(-f.y));
    const HL = Math.atan2(-f.x, -f.z);
    const fovL = baseFov;
    const SL = DL * Math.tan(THREE.MathUtils.degToRad(fovL) / 2);
    const nearL = cam.near;
    const farL = cam.far;
    // the iso pose
    const SI = fitHalfH(g, cam.aspect);
    const DI = SI / Math.tan(THREE.MathUtils.degToRad(ISO_FOV) / 2);
    // blend (dolly zoom: the visible size eases in log space while the lens narrows)
    T.copy(TL).lerp(g.C, w);
    // lift the room a little above the bottom HUD bar at rest
    T.addScaledVector(g.up, -SI * 0.07 * w);
    const phi = lerp(phiL, ISO_POLAR + pitch, w);
    const H = HL + angDiff(HL, g.H + yaw) * w;
    const fov = Math.exp(lerp(Math.log(fovL), Math.log(ISO_FOV), w));
    const S = Math.exp(lerp(Math.log(SL), Math.log(SI), w));
    const D = S / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const sp = Math.sin(phi);
    cam.position.set(T.x + Math.sin(H) * sp * D, T.y + Math.cos(phi) * D, T.z + Math.cos(H) * sp * D);
    cam.up.set(-Math.sin(H), 0, -Math.cos(H));
    cam.lookAt(T);
    cam.fov = fov;
    cam.near = Math.exp(lerp(Math.log(nearL), Math.log(Math.max(1, DI - 600)), w));
    cam.far = lerp(farL, DI + 9000, w);
    cam.updateProjectionMatrix();
    if (ortho > 0) {
      const A = cam.aspect;
      Po.makeOrthographic(-S * A, S * A, S, -S, cam.near, cam.far);
      const pe = cam.projectionMatrix.elements;
      const oe = Po.elements;
      for (let i = 0; i < 16; i++) pe[i] = pe[i] + (oe[i] - pe[i]) * ortho;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }
    cam.updateMatrixWorld();
    overriding = true;
  }

  function releaseCamera() {
    if (!overriding) return;
    overriding = false;
    const cam = map.camera() as THREE.PerspectiveCamera;
    if (cam.isPerspectiveCamera) {
      cam.fov = baseFov;
      cam.updateProjectionMatrix();
    }
    map.requestRender();
  }

  /* --------------------------------------------------------------- projection helpers (css px) */
  function project(pt: THREE.Vector3, out: { x: number; y: number }): boolean {
    const vp = viewport();
    v.copy(pt).project(map.camera());
    if (v.z > 1 || v.z < -1) return false;
    out.x = (v.x * 0.5 + 0.5) * vp.width;
    out.y = (-v.y * 0.5 + 0.5) * vp.height;
    return true;
  }
  const pxScratch = { x: 0, y: 0 };
  /** art canvas px -> world point on the room's art plane */
  function artPoint(g: Geo, px: number, py: number, out: THREE.Vector3) {
    return out.copy(g.F).addScaledVector(g.right, (px - 256) * g.k).addScaledVector(g.up, (384 - py) * g.k);
  }
  const W4 = new THREE.Vector3();
  const QX = [0, 512, 512, 0];
  const QY = [0, 0, 512, 512];
  function fillFrame(g: Geo) {
    frame.quadOk = true;
    for (let i = 0; i < 4; i++) {
      artPoint(g, QX[i], QY[i], W4);
      if (!project(W4, pxScratch)) frame.quadOk = false;
      frame.quad[i * 2] = pxScratch.x;
      frame.quad[i * 2 + 1] = pxScratch.y;
    }
    frame.sign.ok = project(g.signAt, frame.sign);
    if (project(g.C, pxScratch)) {
      frame.center.x = pxScratch.x;
      frame.center.y = pxScratch.y;
    }
    frame.center.r = Math.hypot(frame.quad[2] - frame.quad[0], frame.quad[3] - frame.quad[1]) * 0.62;
    for (let i = 0; i < frame.spots.length; i++) {
      const sp = frame.spots[i];
      sp.ok = project(g.spotAt[i], pxScratch);
      sp.x = pxScratch.x;
      sp.y = pxScratch.y;
    }
  }

  /* --------------------------------------------------------------- the timeline */
  function apply(g: Geo) {
    // sub-ranges of p (open runs 0 -> 1, close runs it backwards)
    const w = inOutCubic(seg(p, 0.04, 1));
    const ortho = smooth(seg(p, 0.8, 1));
    const veilA = smooth(seg(p, 0, 0.5));
    const cut = inOutCubic(seg(p, 0.02, 0.55));
    const build = outExpo(seg(p, 0.12, 0.72));
    const art = g.built ? 0 : smooth(seg(p, 0.7, 0.96));
    if (g.built) {
      const b3 = outExpo(seg(p, 0.28, 0.9));
      g.built.toon.uniforms.uBuild.value = b3;
      g.built.glow.uniforms.uBuild.value = b3;
      g.built.edges.uniforms.uBuild.value = b3;
      g.built.screen.uniforms.uBuild.value = b3;
      if (g.built.fx) g.built.fx.uniforms.uBuild.value = b3;
      g.built.group.visible = p > 0;
    }
    const ui = smooth(seg(p, 0.86, 1));
    if (p > 0) poseCamera(g, w, ortho);
    else releaseCamera();
    veil.visible = shell.visible = p > 0;
    shellMat.uniforms.uBuild.value = build;
    const vu = veil.material.uniforms;
    vu.uAmt.value = veilA;
    // veil depth: just behind the room, so nothing in front of it can hide the room
    if (p > 0) {
      const cam = map.camera() as THREE.PerspectiveCamera;
      v.copy(g.C).addScaledVector(g.o, -g.s * 1.6).project(cam);
      vu.uDepth.value = Math.min(0.9999, Math.max(-1, v.z));
      v.copy(g.C).project(cam);
      vu.uCenter.value.set(v.x, v.y);
      vu.uAspect.value = cam.aspect;
      vu.uRadius.value = Math.max(0.15, (g.s * 0.9) / Math.max(1e-3, fitHalfH(g, cam.aspect)));
    }
    if (cut !== lastCut) {
      lastCut = cut;
      blocks.setRoomCut?.(cut > 0 ? g.slug : null, cut);
    }
    frame.art = art;
    frame.ui = dir === -1 ? Math.min(ui, frame.ui) : ui;
    frame.veil = veilA;
    frame.closing = dir === -1;
    frame.inside = p >= 1 && dir !== -1;
    if (p > 0) fillFrame(g);
  }

  const offFrame = map.onFrame((dt) => {
    if (!geo) return;
    if (yaw !== yawTo || pitch !== pitchTo) {
      const k = 1 - Math.exp(-(dragging ? 14 : 3.2) * dt);
      yaw += (yawTo - yaw) * k;
      pitch += (pitchTo - pitch) * k;
      if (Math.abs(yaw - yawTo) < 1e-4 && Math.abs(pitch - pitchTo) < 1e-4) {
        yaw = yawTo;
        pitch = pitchTo;
      }
    }
    if (dir !== 0) {
      const t = now();
      if (t >= tFrom) {
        const ms = (dir > 0 ? OPEN_MS : CLOSE_MS) * SLOW;
        p = clamp01(pFrom + (dir * (t - tFrom)) / ms);
      }
    }
    apply(geo);
    if (dir > 0 && p >= 1) {
      dir = 0;
      setAnim(false);
      const r = resolveOpen;
      resolveOpen = null;
      r?.();
    } else if (dir < 0 && p <= 0) {
      dir = 0;
      finishClose();
    }
    if (geo && dir === 0) setAnim(yaw !== yawTo || pitch !== pitchTo);
    syncBackdrop();
  });

  /* --------------------------------------------------------------- orbit (drag inside a 3D room) */
  let dragging = false;
  let dragX = 0;
  let dragY = 0;
  let yaw0 = 0;
  let pitch0 = 0;
  const canvas = opts.canvas ?? null;
  const onDown = (e: PointerEvent) => {
    if (!geo?.built || dir !== 0 || p < 1 || reduced()) return;
    dragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
    yaw0 = yawTo;
    pitch0 = pitchTo;
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    yawTo = Math.max(-0.5, Math.min(0.5, yaw0 - (e.clientX - dragX) * 0.005));
    pitchTo = Math.max(-0.16, Math.min(0.12, pitch0 - (e.clientY - dragY) * 0.003));
    setAnim(true);
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    // spring back to the brief's angle (a little parallax, never lost)
    yawTo = 0;
    pitchTo = 0;
    setAnim(true);
  };
  canvas?.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);

  /* --------------------------------------------------------------- still city backdrop (perf, settled inside) */
  // Inside a room the city is veiled and does not move: render it ONCE into a half-res target the veil draws, and
  // hide the live city until the camera moves again (orbit, closing, resize). Every frame then draws only the
  // room + one full-screen quad, instead of the whole instanced city.
  let backRT: THREE.WebGLRenderTarget | null = null;
  let backKey = "";
  const hidden: THREE.Object3D[] = [];
  const v2 = new THREE.Vector2();
  function showCity() {
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
    veil.material.uniforms.uHasBack.value = 0;
  }
  function syncBackdrop() {
    const renderer = map.renderer;
    const scene = map.scene;
    const want = !!(renderer && scene && geo && p >= 1 && dir === 0 && !dragging && yaw === 0 && pitch === 0 && yawTo === 0 && pitchTo === 0);
    if (!want || !renderer || !scene) {
      if (hidden.length) showCity();
      backKey = "";
      return;
    }
    renderer.getDrawingBufferSize(v2);
    const key = `${v2.x}x${v2.y}:${geo!.slug}`;
    if (key === backKey && hidden.length) return;
    // (re)capture with the live city visible and the room layer hidden
    showCity();
    const w = Math.max(2, Math.round(v2.x / 2));
    const h = Math.max(2, Math.round(v2.y / 2));
    if (!backRT) backRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    else if (backRT.width !== w || backRT.height !== h) backRT.setSize(w, h);
    const prev = renderer.getRenderTarget();
    root.visible = false;
    renderer.setRenderTarget(backRT);
    renderer.clear();
    renderer.render(scene, map.camera());
    renderer.setRenderTarget(prev);
    root.visible = true;
    for (const o of scene.children) {
      if (o === root || !o.visible || (o as THREE.Light).isLight) continue;
      o.visible = false;
      hidden.push(o);
    }
    veil.material.uniforms.uBack.value = backRT.texture;
    veil.material.uniforms.uHasBack.value = 1;
    backKey = key;
    map.requestRender();
  }

  function finishClose() {
    releaseCamera();
    blocks.setRoomCut?.(null, 0);
    lastCut = -1;
    veil.visible = shell.visible = false;
    dropBuilt(geo);
    geo = null;
    yaw = pitch = yawTo = pitchTo = 0;
    dragging = false;
    setAnim(false);
    const r = resolveClose;
    resolveClose = null;
    r?.();
  }

  function preloadArt(url: string) {
    if (!url || typeof Image === "undefined") return;
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }

  /* --------------------------------------------------------------- open / close */
  async function open(slug: string, o: { instant?: boolean } = {}): Promise<void> {
    if (geo && geo.slug === slug && dir !== -1) return;
    const cam3 = map.camera3;
    if (geo) {
      // switching rooms (list / search while inside): snap out of the old one, keep the original camera
      window.clearTimeout(openTimer);
      p = 0;
      dir = 0;
      apply(geo);
      finishClose();
    }
    const cam = map.camera() as THREE.PerspectiveCamera;
    if (!overriding && cam.isPerspectiveCamera) baseFov = cam.fov;
    const g = makeGeo(slug);
    if (!g) return;
    if (saved == null) saved = cam3.getState();
    cam3.setInputLocked?.(true);
    blocks.hover(null);
    geo = g;
    frame.slug = slug;
    frame.room = g.room;
    frame.name = g.name;
    frame.artUrl = g.artUrl;
    frame.gold = g.gold;
    frame.floors = g.floors;
    frame.mf = g.mf;
    frame.ui = 0;
    buildShell(g);
    makeSpots(g);
    preloadArt(g.artUrl);
    opts.onRoomView?.(slug);
    const flyTarget = { x: g.F.x, y: g.F.y, z: g.F.z };
    if (o.instant || reduced()) {
      await cam3.flyTo(flyTarget, { distance: cell * 3.1, tilt: 0.7, ms: 0 });
      if (geo !== g) return;
      p = 1;
      dir = 0;
      apply(g);
      map.requestRender();
      return;
    }
    p = 0;
    pFrom = 0;
    dir = 1;
    tFrom = now() + OPEN_DELAY * SLOW;
    setAnim(true);
    void cam3.flyTo(flyTarget, { distance: cell * 3.1, tilt: 0.7, ms: FLY_MS * SLOW });
    // the dive: an inward kinetic pulse as the camera leaves the flight
    openTimer = window.setTimeout(() => map.kineticPulse?.(0.45, 1.0 * SLOW, 0.8), (OPEN_DELAY + 120) * SLOW);
    return new Promise<void>((res) => {
      resolveOpen?.();
      resolveOpen = res;
    });
  }

  async function close(): Promise<void> {
    if (!geo) return;
    window.clearTimeout(openTimer);
    const cam3 = map.camera3;
    const back = saved;
    saved = null;
    const r0 = resolveOpen;
    resolveOpen = null;
    r0?.();
    if (reduced() || p <= 0) {
      p = 0;
      dir = 0;
      apply(geo);
      finishClose();
    } else {
      pFrom = p;
      tFrom = now();
      dir = -1;
      setAnim(true);
      map.kineticPulse?.(0.55, 0.9, -0.6);
      await new Promise<void>((res) => (resolveClose = res));
      if (geo) return; // a new room opened meanwhile
    }
    cam3.setInputLocked?.(false);
    if (back != null) await cam3.setState(back, { ms: reduced() ? 0 : BACK_MS * SLOW });
  }

  /* --------------------------------------------------------------- the wrapped handle */
  function mainframeAnchor(): { x: number; y: number; width: number; height: number } | null {
    if (!geo || dir === -1 || frame.ui < 0.4 || (!geo.built && !frame.quadOk)) return null;
    const m = geo.mf;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      if (geo.built) geo.built.group.localToWorld(W4.copy(geo.built.mf[i]));
      else artPoint(geo, i & 1 ? m.x + m.w : m.x, i & 2 ? m.y + m.h : m.y, W4);
      if (!project(W4, pxScratch)) return null;
      x0 = Math.min(x0, pxScratch.x);
      y0 = Math.min(y0, pxScratch.y);
      x1 = Math.max(x1, pxScratch.x);
      y1 = Math.max(y1, pxScratch.y);
    }
    const width = Math.max(44, x1 - x0);
    const height = Math.max(44, y1 - y0);
    return { x: (x0 + x1) / 2 - width / 2, y: (y0 + y1) / 2 - height / 2, width, height };
  }

  const h = Object.create(blocks) as B & RoomApi & { click: (x: number, y: number) => boolean; dispose?: () => void; roomPanel?: () => null };
  Object.defineProperty(h, "focused", { get: () => (geo && dir !== -1 ? geo.slug : null), configurable: true });
  Object.assign(h, {
    focus: (slug: string | null, o?: { instant?: boolean }) => (slug && slug !== "__hub" ? open(slug, o) : close()),
    roomFrame: () => (geo && p > 0 ? frame : null),
    mainframeAnchor,
    /** the old hologram panel is gone: BlocksOverlay draws the room through roomFrame() */
    roomPanel: () => null,
    hover: (slug: string | null) => blocks.hover(geo ? null : slug),
    // C-2 (C-3 session gone): the map picks again as soon as the room starts closing (judge share-link timing)
    pick: (x: number, y: number) => (geo && dir !== -1 ? null : blocks.pick(x, y)),
    update: (rooms: LiveRoom[]) => {
      bySlug.clear();
      for (const r of rooms) bySlug.set(r.slug, r);
      blocks.update(rooms);
      if (geo && !bySlug.has(geo.slug)) void close();
      else if (geo) {
        const r = bySlug.get(geo.slug)!;
        geo.room = frame.room = r;
      }
    },
    setTier: (t: 0 | 1 | 2 | 3 | 4) => {
      tier = t;
      blocks.setTier?.(t);
      geo?.built?.setTier(t);
    },
    click: (ndcX: number, ndcY: number) => {
      const a = mainframeAnchor();
      if (!a || !geo) return false;
      const vp = viewport();
      const x = (ndcX * 0.5 + 0.5) * vp.width;
      const y = (-ndcY * 0.5 + 0.5) * vp.height;
      if (x < a.x || x > a.x + a.width || y < a.y || y > a.y + a.height) return false;
      opts.onOpenProfile?.(geo.slug);
      return true;
    },
    dispose: () => {
      showCity();
      backRT?.dispose();
      offFrame();
      canvas?.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dropBuilt(geo);
      window.clearTimeout(openTimer);
      releaseCamera();
      setAnim(false);
      root.remove(veil, shell);
      veil.geometry.dispose();
      veil.material.dispose();
      shell.geometry.dispose();
      shellMat.dispose();
      (blocks as unknown as { dispose?: () => void }).dispose?.();
    },
  });
  return h;
}
