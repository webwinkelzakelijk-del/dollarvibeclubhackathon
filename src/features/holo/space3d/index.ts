/**
 * R-1 — WALK-IN BRAND SPACE. From the first room view (C-3) "STEP INSIDE" pushes the camera through the room's door
 * (kinetic pulse, a door-shaped portal flash) into a bigger brand space built in the same toon language; Back /
 * Escape walks out to the first room view, then the city.
 *
 *   const blocks = withSpace(withRoom(mountBlocks(…), map, …), map, { rooms, onOpenProfile, canvas, viewport })
 *   blocks.enterSpace()   blocks.exitSpace()   blocks.spaceFrame()   // + the R-2 / R-3 API in ./types.ts
 *
 * Rendering: the space lives in its own map layer; while inside, every other scene child is hidden (the space is
 * the whole frame: ~12-16 draw calls), the camera is driven from an onFrame callback registered after C-3's (so we
 * pose last, right before the map renders) and input is our own (map input stays locked by the room view).
 * Render on demand: frames are requested only while something moves (walk, camera ease, avatars, live video).
 * Zero per-frame allocations; wall-clock transitions; exponential easing; clamped dt (the map's).
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { Avatars, HEAD_Y, type Av } from "./avatars";
import { buildSpace, type BuiltSpace } from "./build";
import { buildFromCustom } from "./fromCustom";
import { spaceBus } from "./bus";
import { makeRing, makeUniforms, PAL } from "./materials";
import { mergeSpec, resolveSize, specFromRoom } from "./spec";
import type { BrandSpaceSpec, ScreenSource, SpaceApi, SpaceAvatar, SpaceEvents, SpaceFrame, SpaceOptions, SpaceSelf, SpaceSpot, SpaceZone } from "./types";

export type * from "./types";
export { spaceBus } from "./bus";

export type SpaceMap = {
  camera: () => THREE.Camera;
  layer: (name: string) => THREE.Group;
  scene: THREE.Scene;
  requestRender: () => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  camera3: { setInputLocked?: (locked: boolean) => void };
  kineticPulse?: (strength?: number, duration?: number, radial?: number) => void;
  timeUniform?: { value: number };
};

export type SpaceBlocks = {
  focus: (slug: string | null, opts?: { instant?: boolean }) => Promise<void>;
  readonly focused: string | null;
  info: (slug: string) => { gold: boolean } | null;
  click: (ndcX: number, ndcY: number) => boolean;
  pick: (ndcX: number, ndcY: number) => string | null;
  hover: (slug: string | null) => void;
  update: (rooms: LiveRoom[]) => void;
  setTier?: (t: 0 | 1 | 2 | 3 | 4) => void;
  roomFrame?: () => { inside: boolean; closing: boolean } | null;
  dispose?: () => void;
};

/** ?roomslow=N stretches the transitions (frame strips), as C-3 does */
const SLOW = (() => {
  try {
    const n = Number(new URLSearchParams(window.location.search).get("roomslow"));
    return n > 0 && n <= 20 ? n : 1;
  } catch {
    return 1;
  }
})();
const IN_MS = 1700;
const OUT_MS = 1400;
/** the space sits below the city slab (and the city is hidden while inside anyway) */
const SPACE_Y = -1500;
/** C-3's room door, room-local (src/features/holo/room/kit/build.ts: the door panel on the left wall) */
const ROOM_DOOR = new THREE.Vector3(-4.8, 1.8, 2.95);
const WALK_SPEED = 3.4;
const FOV = 36;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);
const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angWrap = (d: number) => {
  d %= Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export function withSpace<B extends SpaceBlocks>(blocks: B, map: SpaceMap, opts: SpaceOptions): B & SpaceApi {
  const bySlug = new Map<string, LiveRoom>(opts.rooms.map((r) => [r.slug, r]));
  const reduced = () => !!opts.reducedMotion || (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const viewport = () => opts.viewport?.() ?? { width: window.innerWidth, height: window.innerHeight };
  const canvas = opts.canvas ?? null;
  let tier = opts.tier ?? 3;

  const root = map.layer("space");
  root.position.set(0, SPACE_Y, 0);
  root.visible = false;
  const U = makeUniforms();
  if (map.timeUniform) U.uTime = map.timeUniform;
  const avatars = new Avatars(U);
  const selfRing = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), makeRing(U, PAL.active));
  const goalRing = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), makeRing(U, PAL.signs));
  selfRing.renderOrder = goalRing.renderOrder = 3;
  selfRing.frustumCulled = goalRing.frustumCulled = false;
  goalRing.visible = false;
  root.add(avatars.body, avatars.outline, selfRing, goalRing);

  /* ------------------------------------------------------------------ state */
  type Phase = "off" | "in" | "inside" | "out";
  let phase: Phase = "off";
  let slug: string | null = null;
  let built: BuiltSpace | null = null;
  let spec: BrandSpaceSpec | null = null;
  let specOverride: BrandSpaceSpec | null = null;
  /** R-2's space handle when it renders the space (tick, cutaway when R-2 ships it) */
  type CustomHooks = { tick: (t: number) => void; setCutaway?: (x: number, z: number, on?: boolean) => void; setCeiling: (v: boolean) => void };
  let custom: CustomHooks | null = null;
  /* R-3 realtime (lazy): poses, roster, the meeting screen */
  type LiveMod = typeof import("@/features/live");
  type Person = { pid: string; name: string; avatar?: { color?: string; initials?: string }; host?: boolean; media?: { mic?: boolean } };
  let live: LiveMod | null = null;
  let liveOffs: Array<() => void> = [];
  const roster = new Map<string, Person>();
  const rosterInfo = (pid: string) => roster.get(pid);
  const seatYOf = (id: string) => built?.seats.find((st) => st.id === id)?.y ?? null;
  function meetingSlot() {
    const sl = built?.slots ?? [];
    return sl.find((x) => x.kind === "meeting") ?? sl.find((x) => /meet/i.test(x.label)) ?? sl.find((x) => x.kind === "stage") ?? sl[0] ?? null;
  }
  function attachLive() {
    // ?live=0: no realtime layer (reviews / frame strips with scripted avatars)
    if (live || typeof window === "undefined" || /[?&]live=0\b/.test(window.location.search)) return;
    void import("@/features/live")
      .then((m) => {
        if (phase === "off" || live) return;
        live = m;
        const refresh = () => {
          const sp = (m.getLive() as { space?: { me?: Person; roster?: Person[] } | null }).space;
          roster.clear();
          for (const p of sp?.roster ?? []) roster.set(p.pid, p);
          if (sp?.me && !selfSet) {
            self.id = sp.me.pid;
            avatars.applyLook(self, sp.me.name, sp.me.avatar?.color, sp.me.avatar?.initials);
          }
          frame.rev++;
          map.requestRender();
        };
        liveOffs.push(m.subscribeLive(refresh));
        refresh();
        const show = (v: HTMLVideoElement | null) => {
          const sl = meetingSlot();
          if (sl) built?.setScreenSource(sl.id, v);
          map.requestRender();
        };
        liveOffs.push(m.onMeetingChange((v) => show(v)));
        const v0 = m.liveMeetingVideo();
        if (v0) show(v0);
      })
      .catch((e) => console.warn("[space] live layer unavailable", e));
  }
  function detachLive() {
    for (const off of liveOffs) off();
    liveOffs = [];
    live = null;
    roster.clear();
  }
  let tStart = 0;
  let resolveT: (() => void) | null = null;
  let swapped = false;
  let pulsed = false;
  const hidden: THREE.Object3D[] = [];
  const self: Av = avatars.make("me", true);
  avatars.list.push(self);
  avatars.applyLook(self, "", "#72C6BD");
  let selfSet = false;
  // walking
  let path: number[] = [];
  let pathI = 0;
  let pending: string | null = null;
  const keys = new Set<string>();
  // camera (follow): yaw = heading of the camera around the target, el = elevation, dist
  const camS = { yaw: Math.PI / 4, el: 0.74, dist: 13, tx: 0, ty: 1.1, tz: 0 };
  const camG = { yaw: Math.PI / 4, el: 0.74, dist: 13 };
  let viewing: string | null = null;
  let lastZone: SpaceZone | null = null;
  let selfEmitAt = 0;
  let wasMoving = false;

  // scratch
  const cam = () => map.camera() as THREE.PerspectiveCamera;
  const V = new THREE.Vector3();
  const V2 = new THREE.Vector3();
  const P0 = new THREE.Vector3();
  const D0 = new THREE.Vector3();
  const T0 = new THREE.Vector3();
  const DW = new THREE.Vector3();
  const NW = new THREE.Vector3();
  const TT = new THREE.Vector3();
  const DD = new THREE.Vector3();
  const FP = new THREE.Vector3();
  const FT = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SPACE_Y);

  const frame: SpaceFrame = {
    phase: "room",
    slug: "",
    room: null,
    name: "",
    size: "S",
    t: 0,
    door: { x: 0, y: 0, ok: false },
    flash: 0,
    zone: "",
    tags: [],
    nTags: 0,
    spots: [],
    nSpots: 0,
    seat: null,
    viewing: null,
    card: null,
    rev: 0,
  };
  for (let i = 0; i < 48; i++) frame.tags.push({ id: "", name: "", initials: "", color: "#72C6BD", x: 0, y: 0, ok: false, self: false, speaking: false, role: "guest" });

  /* ------------------------------------------------------------------ events */
  const subs: { [K in keyof SpaceEvents]?: Set<SpaceEvents[K]> } = {};
  function on<K extends keyof SpaceEvents>(k: K, cb: SpaceEvents[K]) {
    const s = (subs[k] ??= new Set() as never) as Set<SpaceEvents[K]>;
    s.add(cb);
    return () => void s.delete(cb);
  }
  function emit<K extends keyof SpaceEvents>(k: K, ...a: Parameters<SpaceEvents[K]>) {
    const s = subs[k] as Set<(...x: Parameters<SpaceEvents[K]>) => void> | undefined;
    if (s) for (const cb of s) cb(...a);
  }
  const selfState = (): SpaceSelf => ({ id: self.id, name: self.name, color: self.hex || "#72C6BD", x: self.x, z: self.z, heading: self.heading, seat: self.seat, zone: lastZone?.id ?? null, moving: path.length > 0 || keys.size > 0 });

  /* ------------------------------------------------------------------ the space */
  function build(s: string) {
    dropBuilt();
    const room = bySlug.get(s) ?? null;
    spec = mergeSpec(specFromRoom(room, s), specOverride);
    let size = resolveSize(spec, !!blocks.info(s)?.gold);
    const t0 = performance.now();
    // R-2's customisation library is the look (what owners edit); ?space=classic keeps R-1's procedural space
    if (room && !specOverride && !/[?&]space=classic\b/.test(window.location.search)) {
      try {
        const b = buildFromCustom(room, U, tier, () => map.requestRender());
        custom = b.custom as unknown as CustomHooks;
        built = b;
        size = b.size;
      } catch (e) {
        console.warn("[space] R-2 space failed, procedural space instead", e);
        built = null;
        custom = null;
      }
    }
    if (!built) {
      custom = null;
      built = buildSpace(spec, size, U, tier, room?.artUrl);
    }
    try {
      performance.measure("holo:space-build", { start: t0, end: performance.now() });
    } catch {}
    root.add(built.group);
    frame.size = size;
    frame.rev++;
    // the visitor at the entrance, facing in
    self.x = self.tx = built.spawn.x;
    self.z = self.tz = built.spawn.z;
    self.heading = self.th = built.spawn.heading;
    self.seat = null;
    self.sit = 0;
    path = [];
    pending = null;
    viewing = null;
    frame.card = null;
    lastZone = null;
    const portrait = cam().aspect < 0.8;
    const base = Math.min(24, Math.max(13, Math.max(built.width, built.depth) * 1.05));
    camG.dist = camS.dist = base * (portrait ? 1.3 : 1);
    camG.yaw = camS.yaw = Math.PI / 4;
    camG.el = camS.el = 0.74;
    camS.tx = self.x;
    camS.tz = self.z;
  }
  function dropBuilt() {
    custom = null;
    if (!built) return;
    root.remove(built.group);
    built.dispose();
    built = null;
  }

  /* ------------------------------------------------------------------ world visibility (the space is the frame) */
  function hideWorld() {
    for (const o of map.scene.children) {
      if (o === root) continue;
      if (o.visible) {
        o.visible = false;
        if (!hidden.includes(o)) hidden.push(o);
      }
    }
  }
  function showWorld() {
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
  }

  /* ------------------------------------------------------------------ camera poses */
  /** the room's door in world space (C-3's 3D room), false when there is no 3D room (art diorama) */
  function roomDoor(): boolean {
    const g = map.layer("room").getObjectByName("holo-room:3d");
    if (!g) return false;
    g.updateMatrixWorld();
    DW.copy(ROOM_DOOR).applyMatrix4(g.matrixWorld);
    NW.set(1, 0, 0).transformDirection(g.matrixWorld);
    return true;
  }
  /** push from the room pose (live: C-3 posed the camera this frame) through the room's door; e 0..1 */
  function posePush(e: number) {
    const c = cam();
    c.getWorldDirection(D0);
    P0.copy(c.position);
    const fov0 = c.fov;
    if (!roomDoor()) {
      // no 3D room: push straight into the view centre
      DW.copy(P0).addScaledVector(D0, 400);
      NW.copy(D0).negate();
    }
    const dist0 = Math.max(1, V.copy(DW).sub(P0).dot(D0));
    T0.copy(P0).addScaledVector(D0, dist0);
    const S0 = dist0 * Math.tan(THREE.MathUtils.degToRad(fov0) / 2);
    const g = map.layer("room").getObjectByName("holo-room:3d");
    const sc = g ? g.getWorldScale(V2).x : 1;
    const Sd = 0.5 * sc;
    const ee = inOutCubic(e);
    TT.copy(T0).lerp(DW, ee);
    DD.copy(D0).lerp(V.copy(NW).negate(), ee).normalize();
    const fov = Math.exp(lerp(Math.log(fov0), Math.log(72), ee));
    const S = Math.exp(lerp(Math.log(S0), Math.log(Sd), ee));
    const D = S / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    c.position.copy(TT).addScaledVector(DD, -D);
    c.up.copy(UP);
    c.lookAt(TT);
    c.fov = fov;
    c.near = Math.max(0.05, D * 0.05);
    c.far = Math.max(c.far, D + 5000);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // C-3's veil writes a clip-space depth computed for ITS lens: re-place it just behind the room for ours, or it
    // hides the room during the push
    const veil = roomVeil();
    if (veil) {
      V.copy(DW).addScaledVector(DD, sc * 22).project(c);
      veil.uDepth.value = Math.min(0.9999, Math.max(-1, V.z));
      V.copy(DW).project(c);
      veil.uCenter.value.set(V.x, V.y);
      veil.uRadius.value = Math.max(0.3, veil.uRadius.value);
    }
  }
  let veilU: { uDepth: { value: number }; uCenter: { value: THREE.Vector2 }; uRadius: { value: number } } | null = null;
  function roomVeil() {
    if (veilU) return veilU;
    for (const o of map.layer("room").children) {
      const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (u?.uDepth && u.uCenter && u.uRadius) return (veilU = u as unknown as typeof veilU);
    }
    return null;
  }
  /** the follow camera (space-local target -> world) */
  function followPose(out: THREE.Vector3, tgt: THREE.Vector3) {
    tgt.set(camS.tx, camS.ty + SPACE_Y, camS.tz);
    const ce = Math.cos(camS.el);
    out.set(tgt.x + Math.sin(camS.yaw) * ce * camS.dist, tgt.y + Math.sin(camS.el) * camS.dist, tgt.z + Math.cos(camS.yaw) * ce * camS.dist);
  }
  /** the space's entrance pose (just outside the door, looking in) */
  function doorPose(out: THREE.Vector3, tgt: THREE.Vector3) {
    const d = built!.door;
    // at lintel height, so the pull-back passes over the visitor standing just inside
    out.set(d.x, 3.1 + SPACE_Y, d.z + 1.2);
    tgt.set(d.x, 0.9 + SPACE_Y, d.z - 5.5);
  }
  function setCam(pos: THREE.Vector3, tgt: THREE.Vector3, fov: number) {
    const c = cam();
    c.position.copy(pos);
    c.up.copy(UP);
    c.lookAt(tgt);
    c.fov = fov;
    c.near = 0.1;
    c.far = 400;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // cutaway: horizontal view direction
    V.copy(tgt).sub(pos);
    const l = Math.hypot(V.x, V.z) || 1;
    U.uView.value.set(V.x / l, V.z / l);
    custom?.setCutaway?.(V.x / l, V.z / l, true);
  }
  /** look at a screen slot: in front of it, fitting its width */
  function screenPose(out: THREE.Vector3, tgt: THREE.Vector3): boolean {
    const sl = built?.slots.find((s) => s.id === viewing);
    if (!sl) return false;
    tgt.set(sl.x, sl.y + SPACE_Y, sl.z);
    const fitW = sl.w / 2 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2) / Math.max(0.5, cam().aspect) * 1.25;
    const fitH = sl.h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * 1.4;
    const d = Math.max(fitW, fitH);
    out.set(sl.x + Math.sin(sl.heading) * d, sl.y + SPACE_Y + 0.3, sl.z + Math.cos(sl.heading) * d);
    return true;
  }

  /* ------------------------------------------------------------------ walking */
  function stand() {
    if (!self.seat || !built) return;
    const s = self.seat;
    self.seat = null;
    const o = { x: self.x, z: self.z };
    if (!built.nav.ok(o.x, o.z)) built.nav.nearest(o.x, o.z, o);
    self.x = self.tx = o.x;
    self.z = self.tz = o.z;
    emit("stand", s);
    emitSelf(true);
  }
  function walkTo(x: number, z: number): boolean {
    if (!built || phase !== "inside") return false;
    if (self.seat) stand();
    viewing = null;
    frame.card = null;
    const p = built.nav.path(self.x, self.z, x, z);
    if (!p) return false;
    path = p;
    pathI = 0;
    goalRing.visible = true;
    goalRing.position.set(p[p.length - 2], 0.03, p[p.length - 1]);
    frame.rev++;
    map.requestRender();
    return true;
  }
  function seatFree(id: string) {
    for (let i = 1; i < avatars.list.length; i++) if (avatars.list[i].seat === id) return false;
    return true;
  }
  function sit(seatId: string) {
    const st = built?.seats.find((s) => s.id === seatId);
    if (!st) return;
    path = [];
    goalRing.visible = false;
    self.seat = st.id;
    self.seatY = st.y;
    self.x = self.tx = st.x;
    self.z = self.tz = st.z;
    self.th = st.heading;
    const zone = built!.zones.find((z) => z.id === st.zone) ?? null;
    emit("interact", { kind: "seat", id: st.id, zone: st.zone, seat: st.id });
    if (zone && zone !== lastZone) {
      lastZone = zone;
      frame.zone = zone.label;
      emit("zone", zone);
    }
    emitSelf(true);
    frame.rev++;
    map.requestRender();
  }
  function act(sp: SpaceSpot) {
    if (!built) return;
    const ev = { kind: sp.kind, id: sp.id, zone: sp.zone, slot: sp.slot, product: sp.product };
    if (sp.kind === "exit") {
      void exitSpace();
      return;
    }
    if (sp.kind === "mainframe") {
      emit("interact", ev);
      if (slug) opts.onOpenProfile?.(slug);
      return;
    }
    if (sp.kind === "seat") {
      // the nearest free seat of that zone
      let best: string | null = null;
      let bd = Infinity;
      for (const st of built.seats) {
        if (st.zone !== sp.zone || !seatFree(st.id)) continue;
        const d = Math.hypot(st.x - self.x, st.z - self.z);
        if (d < bd) {
          bd = d;
          best = st.id;
        }
      }
      if (best) sit(best);
      return;
    }
    emit("interact", ev);
    if (sp.kind === "screen") {
      viewing = sp.slot ?? null;
      frame.card = { id: sp.id, kind: "screen", title: built.slots.find((s) => s.id === sp.slot)?.label ?? "Screen", body: "Owner media, a shared screen or a webcam feed plays here." };
    } else if (sp.kind === "plinth") {
      frame.card = { id: sp.id, kind: "plinth", title: sp.product?.title ?? sp.label, price: sp.product?.price, link: sp.product?.link };
    } else if (sp.kind === "doorbell") {
      frame.card = { id: sp.id, kind: "doorbell", title: "Ding dong", body: "The owner, co-owners and admins of this space get a ping." };
    }
    frame.rev++;
    map.requestRender();
  }
  function trySpot(id: string) {
    const sp = built?.spots.find((s) => s.id === id);
    if (!sp || phase !== "inside") return;
    if (sp.kind === "exit") return act(sp);
    const d = Math.hypot(sp.stand.x - self.x, sp.stand.z - self.z);
    if (d < 0.9 || (sp.kind === "mainframe" && d < 3)) return act(sp);
    if (walkTo(sp.stand.x, sp.stand.z)) pending = sp.id;
  }
  function emitSelf(force = false) {
    const t = performance.now();
    if (!force && t - selfEmitAt < 100) return;
    selfEmitAt = t;
    if (subs.self?.size) emit("self", selfState());
  }

  /* ------------------------------------------------------------------ per frame */
  function stepSelf(dt: number) {
    if (!built) return;
    let mx = 0;
    let mz = 0;
    if (keys.size) {
      const f = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
      const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      if (f || r) {
        // camera-relative: forward = from the camera towards the target, on the floor
        const fx = -Math.sin(camS.yaw);
        const fz = -Math.cos(camS.yaw);
        mx = fx * f + -fz * r;
        mz = fz * f + fx * r;
        const l = Math.hypot(mx, mz);
        mx /= l;
        mz /= l;
        if (self.seat) stand();
        if (path.length) {
          path = [];
          pending = null;
          goalRing.visible = false;
        }
        viewing = null;
        if (frame.card) {
          frame.card = null;
          frame.rev++;
        }
      }
    }
    if (!mx && !mz && path.length) {
      const tx = path[pathI * 2];
      const tz = path[pathI * 2 + 1];
      const dx = tx - self.x;
      const dz = tz - self.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.06) {
        pathI++;
        if (pathI * 2 >= path.length) {
          path = [];
          goalRing.visible = false;
          const p = pending;
          pending = null;
          if (p) {
            const sp = built.spots.find((s) => s.id === p);
            if (sp) act(sp);
          }
        }
      } else {
        mx = dx / d;
        mz = dz / d;
        // slow down onto the last waypoint
        const last = pathI * 2 + 2 >= path.length;
        const sp = last ? Math.min(1, d / 0.8 + 0.25) : 1;
        mx *= sp;
        mz *= sp;
        if (WALK_SPEED * dt * sp > d) {
          mx = dx / (WALK_SPEED * dt);
          mz = dz / (WALK_SPEED * dt);
        }
      }
    }
    const sp = Math.hypot(mx, mz);
    if (sp > 0) {
      const nx = self.x + mx * WALK_SPEED * dt;
      const nz = self.z + mz * WALK_SPEED * dt;
      // slide along blocked cells (keys); paths are already walkable (string-pulled with line of sight)
      if (path.length || built.nav.ok(nx, nz)) {
        self.x = nx;
        self.z = nz;
      } else if (built.nav.ok(nx, self.z)) self.x = nx;
      else if (built.nav.ok(self.x, nz)) self.z = nz;
      self.th = Math.atan2(mx, mz);
    }
    // walking out through the doorway leaves the space (back to the first room view)
    if (sp > 0 && mz > 0.3 && phase === "inside" && Math.abs(self.x - built.door.x) < 1.1 && self.z > built.door.z - 0.75) {
      path = [];
      void exitSpace();
    }
    self.tx = self.x;
    self.tz = self.z;
    self.speed += (Math.min(1, sp) - self.speed) * (1 - Math.exp(-14 * dt));
    if (self.speed < 0.005 && sp === 0) self.speed = 0;
    const moving = sp > 0;
    if (moving) emitSelf();
    else if (wasMoving) emitSelf(true);
    wasMoving = moving;
    // zone membership (seated: the seat's zone)
    if (!self.seat) {
      const z = zoneAt(self.x, self.z);
      if (z !== lastZone) {
        lastZone = z;
        frame.zone = z?.label ?? "";
        frame.rev++;
        emit("zone", z);
      }
    }
  }

  function zoneAt(x: number, z: number): SpaceZone | null {
    if (!built) return null;
    for (const zn of built.zones) if (x >= zn.x0 && x < zn.x1 && z >= zn.z0 && z < zn.z1) return zn;
    return null;
  }

  function project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    const vp = viewport();
    V.set(x, y, z).project(cam());
    if (V.z > 1 || V.z < -1) return false;
    out.x = (V.x * 0.5 + 0.5) * vp.width;
    out.y = (-V.y * 0.5 + 0.5) * vp.height;
    return out.x > -40 && out.x < vp.width + 40 && out.y > -40 && out.y < vp.height + 40;
  }

  const order = new Int32Array(48);
  const dist2 = new Float32Array(48);
  const boxes = new Float32Array(48 * 4);
  function fillTags() {
    const n = avatars.list.length;
    const c = cam();
    for (let i = 0; i < n; i++) {
      const a = avatars.list[i];
      order[i] = i;
      dist2[i] = a.self ? -1 : (a.x - (c.position.x)) ** 2 + (a.z - (c.position.z)) ** 2;
    }
    // insertion sort by distance (self first)
    for (let i = 1; i < n; i++) {
      const k = order[i];
      let j = i - 1;
      while (j >= 0 && dist2[order[j]] > dist2[k]) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = k;
    }
    let shown = 0;
    let changed = false;
    for (let oi = 0; oi < n; oi++) {
      const a = avatars.list[order[oi]];
      const tag = frame.tags[order[oi]];
      if (tag.id !== a.id || tag.name !== a.name) changed = true;
      tag.id = a.id;
      tag.name = a.name;
      tag.initials = a.initials;
      tag.color = a.hex || "#72C6BD";
      tag.self = a.self;
      tag.speaking = a.speaking;
      tag.role = a.role;
      const y = HEAD_Y - 0.38 * a.sit + SPACE_Y;
      let ok = project(a.x, y, a.z, tag) && shown < 14;
      if (ok) {
        // declutter: drop a tag that overlaps one already placed (closer to the camera wins)
        const w = 30 + Math.min(14, a.name.length) * 7;
        for (let b = 0; b < shown; b++) {
          const k = b * 4;
          if (Math.abs(boxes[k] - tag.x) < (boxes[k + 2] + w) / 2 && Math.abs(boxes[k + 1] - tag.y) < 22) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const k = shown * 4;
          boxes[k] = tag.x;
          boxes[k + 1] = tag.y;
          boxes[k + 2] = w;
          shown++;
        }
      }
      tag.ok = ok;
    }
    if (n !== frame.nTags || changed) frame.rev++;
    frame.nTags = n;
  }
  function fillSpots() {
    if (!built) return;
    const n = built.spots.length;
    while (frame.spots.length < n) frame.spots.push({ id: "", kind: "screen", label: "", x: 0, y: 0, ok: false, near: false });
    let changed = n !== frame.nSpots;
    for (let i = 0; i < n; i++) {
      const sp = built.spots[i];
      const f = frame.spots[i];
      if (f.id !== sp.id) changed = true;
      f.id = sp.id;
      f.kind = sp.kind;
      f.label = sp.label;
      const d = Math.hypot(sp.stand.x - self.x, sp.stand.z - self.z);
      const reach = sp.kind === "screen" ? 5.5 : sp.kind === "exit" ? 3 : sp.kind === "seat" ? 4.5 : 3.6;
      // the exit has no chip (it sat right above the spawn): walk out through the doorway, Back or Escape
      const near = sp.kind !== "exit" && d < reach && !self.seat && !viewing;
      if (near !== f.near) changed = true;
      f.near = near;
      f.ok = project(sp.at.x, sp.at.y + SPACE_Y, sp.at.z, f);
    }
    frame.nSpots = n;
    if (changed) frame.rev++;
  }

  const offFrame = map.onFrame((dt) => {
    if (phase === "off") {
      // first room view: where the STEP INSIDE door hotspot goes
      if (blocks.roomFrame?.()?.inside && roomDoor()) {
        frame.door.ok = project(DW.x, DW.y, DW.z, frame.door);
      } else frame.door.ok = false;
      return;
    }
    if (!built) return;
    const now = performance.now();
    let busy = false;
    if (phase === "in" || phase === "out") {
      busy = true;
      const ms = (phase === "in" ? IN_MS : OUT_MS) * SLOW;
      const e = clamp01((now - tStart) / ms);
      frame.t = e;
      if (phase === "in") {
        const cut = 0.56;
        frame.flash = smooth(seg(e, 0.4, 0.56)) * (1 - smooth(seg(e, 0.6, 0.86)));
        if (!pulsed && e > 0.3) {
          pulsed = true;
          map.kineticPulse?.(0.75, 1.0, 0.85);
        }
        if (e < cut) {
          posePush(e / cut);
          U.uView.value.set(0, -1);
        } else {
          if (!swapped) {
            swapped = true;
            root.visible = true;
          }
          hideWorld();
          stepCamFollow(dt, true);
          const w = outCubic(seg(e, cut, 1));
          doorPose(P0, T0);
          followPose(FP, FT);
          FP.lerp(P0, 1 - w);
          FT.lerp(T0, 1 - w);
          setCam(FP, FT, lerp(64, FOV, w));
        }
        if (e >= 1) {
          phase = "inside";
          frame.phase = "inside";
          frame.flash = 0;
          frame.rev++;
          const r = resolveT;
          resolveT = null;
          r?.();
        }
      } else {
        const cut = 0.46;
        frame.flash = smooth(seg(e, 0.3, 0.46)) * (1 - smooth(seg(e, 0.5, 0.78)));
        if (!pulsed && e > 0.12) {
          pulsed = true;
          map.kineticPulse?.(0.6, 0.9, -0.6);
        }
        if (e < cut) {
          hideWorld();
          stepCamFollow(dt, true);
          const w = inOutCubic(seg(e, 0, cut));
          followPose(FP, FT);
          doorPose(P0, T0);
          FP.lerp(P0, w);
          FT.lerp(T0, w);
          setCam(FP, FT, lerp(FOV, 64, w));
        } else {
          if (!swapped) {
            swapped = true;
            root.visible = false;
            showWorld();
          }
          // the room pose (C-3 posed it this frame) pulled back out of its door
          posePush(1 - smooth(seg(e, cut, 1)));
        }
        if (e >= 1) finishExit();
      }
    } else {
      // inside
      hideWorld();
      stepSelf(dt);
      busy = stepCamFollow(dt, false) || busy;
      if (viewing && screenPose(FP, FT)) {
        // ease the follow pose into the screen pose (stored on camS via a blend weight)
        viewW += (1 - viewW) * (1 - Math.exp(-6 * dt));
      } else viewW += (0 - viewW) * (1 - Math.exp(-6 * dt));
      if (viewW > 0.001) {
        if (!viewing || !screenPose(P0, T0)) {
          P0.copy(lastViewP);
          T0.copy(lastViewT);
        } else {
          lastViewP.copy(P0);
          lastViewT.copy(T0);
        }
        followPose(FP, FT);
        FP.lerp(P0, smooth(viewW));
        FT.lerp(T0, smooth(viewW));
        setCam(FP, FT, FOV);
        if (Math.abs(viewW - (viewing ? 1 : 0)) > 0.002) busy = true;
      } else {
        followPose(FP, FT);
        setCam(FP, FT, FOV);
      }
      if (live && roster.size) {
        live.setLocalPose(self.x, self.z, self.heading, self.seat ? `sit:${self.seat}` : self.speed > 0.05 ? "walk" : "");
        live.stepRemotes(dt);
        avatars.syncRemotes(live.remotes, rosterInfo, seatYOf);
      }
      busy = busy || path.length > 0 || keys.size > 0 || self.speed > 0 || avatars.moving() || built.liveVideo() || (!!live && live.remotes.size > 0);
    }
    const tSec = map.timeUniform?.value ?? now / 1000;
    custom?.tick(tSec);
    avatars.update(dt, tSec);
    selfRing.position.set(self.x, 0.025, self.z);
    selfRing.visible = !self.seat;
    if ((phase as Phase) !== "off") {
      fillTags();
      fillSpots();
      frame.seat = self.seat;
      if (frame.viewing !== viewing) {
        frame.viewing = viewing;
        frame.rev++;
      }
    }
    if (busy || goalRing.visible) map.requestRender();
  });
  let viewW = 0;
  const lastViewP = new THREE.Vector3();
  const lastViewT = new THREE.Vector3();

  /** ease the follow camera; returns true while still moving */
  function stepCamFollow(dt: number, snap: boolean): boolean {
    const k = snap ? 1 : 1 - Math.exp(-7 * dt);
    const kt = snap ? 1 : 1 - Math.exp(-5 * dt);
    const dy = angWrap(camG.yaw - camS.yaw);
    const moving = Math.abs(dy) > 1e-4 || Math.abs(camG.el - camS.el) > 1e-4 || Math.abs(Math.log(camG.dist / camS.dist)) > 1e-4 || Math.abs(self.x - camS.tx) + Math.abs(self.z - camS.tz) > 1e-3;
    camS.yaw += dy * k;
    camS.el += (camG.el - camS.el) * k;
    camS.dist = Math.exp(lerp(Math.log(camS.dist), Math.log(camG.dist), k));
    camS.tx += (self.x - camS.tx) * kt;
    camS.tz += (self.z - camS.tz) * kt;
    camS.ty = 1.1 - 0.3 * self.sit;
    return moving;
  }

  /* ------------------------------------------------------------------ enter / exit */
  async function enterSpace(s?: string, o: { instant?: boolean } = {}): Promise<void> {
    const target = s ?? blocks.focused;
    if (!target || phase === "in" || phase === "inside") return;
    slug = target;
    build(target);
    frame.slug = target;
    frame.room = bySlug.get(target) ?? null;
    frame.name = frame.room?.profile.name ?? target;
    frame.phase = "in";
    frame.card = null;
    frame.rev++;
    document.documentElement.setAttribute("data-holo-space", "in");
    map.camera3.setInputLocked?.(true);
    blocks.hover(null);
    swapped = false;
    pulsed = false;
    attachLive();
    emit("space", target);
    if (o.instant || reduced()) {
      root.visible = true;
      swapped = true;
      phase = "inside";
      frame.phase = "inside";
      document.documentElement.setAttribute("data-holo-space", "inside");
      hideWorld();
      map.requestRender();
      return;
    }
    phase = "in";
    tStart = performance.now();
    map.requestRender();
    await new Promise<void>((res) => {
      resolveT?.();
      resolveT = res;
    });
    if ((phase as Phase) === "inside") document.documentElement.setAttribute("data-holo-space", "inside");
  }

  function finishExit() {
    detachLive();
    phase = "off";
    frame.phase = "room";
    frame.flash = 0;
    frame.rev++;
    root.visible = false;
    showWorld();
    dropBuilt();
    path = [];
    keys.clear();
    viewing = null;
    viewW = 0;
    document.documentElement.removeAttribute("data-holo-space");
    const r = resolveT;
    resolveT = null;
    r?.();
    emit("space", null);
    // the frame being drawn now still has our lens: C-3 re-poses the room on the next one
    requestAnimationFrame(() => map.requestRender());
  }

  async function exitSpace(o: { instant?: boolean } = {}): Promise<void> {
    if (phase === "off") return;
    if (self.seat) stand();
    if (o.instant || reduced() || phase === "in") {
      finishExit();
      return;
    }
    if (phase === "out") return new Promise<void>((res) => (resolveT = res));
    phase = "out";
    frame.phase = "out";
    frame.card = null;
    frame.rev++;
    document.documentElement.setAttribute("data-holo-space", "out");
    swapped = false;
    pulsed = false;
    tStart = performance.now();
    map.requestRender();
    await new Promise<void>((res) => (resolveT = res));
  }

  /* ------------------------------------------------------------------ input (inside only) */
  const ptrs = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number }>();
  let pinch = { d: 0, a: 0, my: 0 };
  let dragMoved = false;
  const inside = () => phase === "inside";
  const onDown = (e: PointerEvent) => {
    if (!inside()) return;
    e.stopImmediatePropagation();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
    try {
      canvas?.setPointerCapture?.(e.pointerId);
    } catch {}
    if (ptrs.size === 1) dragMoved = false;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), my: (a.y + b.y) / 2 };
      dragMoved = true;
    }
  };
  const onMove = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId);
    if (!p || !inside()) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) dragMoved = true;
    if (ptrs.size === 1 && dragMoved) {
      camG.yaw -= dx * 0.006;
      camG.el = Math.min(1.2, Math.max(0.38, camG.el + dy * 0.004));
      map.requestRender();
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const my = (a.y + b.y) / 2;
      if (pinch.d > 0) camG.dist = Math.min(34, Math.max(6, camG.dist * (pinch.d / Math.max(1, d))));
      camG.yaw -= angWrap(ang - pinch.a);
      camG.el = Math.min(1.2, Math.max(0.38, camG.el + (my - pinch.my) * 0.004));
      pinch = { d, a: ang, my };
      map.requestRender();
    }
  };
  const onUp = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (!inside()) return;
    if (!dragMoved && ptrs.size === 0 && performance.now() - p.t0 < 600) tap(e.clientX, e.clientY);
  };
  const onWheel = (e: WheelEvent) => {
    if (!inside()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    camG.dist = Math.min(34, Math.max(6, camG.dist * Math.exp(e.deltaY * 0.0012)));
    map.requestRender();
  };
  const typing = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
  };
  const MOVE_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
  const onKey = (e: KeyboardEvent) => {
    if (!inside() || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (MOVE_KEYS.has(k)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      keys.add(k);
      map.requestRender();
    } else if (k === "q" || k === "e") {
      camG.yaw += k === "q" ? -0.35 : 0.35;
      map.requestRender();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (keys.delete(k)) map.requestRender();
  };
  const onBlur = () => keys.clear();
  function tap(cx: number, cy: number) {
    if (!built || !canvas) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam());
    // a screen?
    const meshes = built.group.children.filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.type === "PlaneGeometry");
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) {
      const sl = built.slots.find((s) => Math.abs(s.x - hit.object.position.x) < 1e-3 && Math.abs(s.z - hit.object.position.z) < 1e-3);
      if (sl) {
        const sp = built.spots.find((s) => s.slot === sl.id);
        if (sp) {
          trySpot(sp.id);
          return;
        }
      }
    }
    if (ray.ray.intersectPlane(plane, V)) walkTo(V.x, V.z);
  }
  canvas?.addEventListener("pointerdown", onDown, { capture: true });
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  canvas?.addEventListener("wheel", onWheel, { capture: true, passive: false });
  window.addEventListener("keydown", onKey, { capture: true });
  window.addEventListener("keyup", onKeyUp, { capture: true });
  window.addEventListener("blur", onBlur);

  /* ------------------------------------------------------------------ the wrapped handle */
  const api: SpaceApi = {
    enterSpace,
    exitSpace,
    get inSpace() {
      return phase === "in" || phase === "inside" ? slug : null;
    },
    spaceFrame: () => (phase !== "off" ? frame : blocks.roomFrame?.()?.inside ? ((frame.phase = "room"), frame) : null),
    applySpec: (s: BrandSpaceSpec) => {
      specOverride = s;
      if (slug && phase === "inside") {
        const x = self.x;
        const z = self.z;
        build(slug);
        if (built && built.nav.ok(x, z)) {
          self.x = self.tx = camS.tx = x;
          self.z = self.tz = camS.tz = z;
        }
        map.requestRender();
      }
    },
    spec: () => spec,
    setAvatars: (list: SpaceAvatar[]) => {
      avatars.sync(list, seatYOf);
      frame.rev++;
      map.requestRender();
    },
    setSelf: (s) => {
      if (s.id) self.id = s.id;
      avatars.applyLook(self, s.name ?? self.name, s.color ?? (self.hex || "#72C6BD"));
      selfSet = true;
      frame.rev++;
      map.requestRender();
    },
    self: () => (phase === "off" ? null : selfState()),
    zones: () => built?.zones.slice() ?? [],
    zoneAt,
    seats: () => built?.seats.slice() ?? [],
    screenSlots: () => built?.slots.slice() ?? [],
    setScreenSource: (id: string, src: ScreenSource, o?: { label?: string; mirror?: boolean }) => {
      built?.setScreenSource(id, src, o);
      map.requestRender();
    },
    spots: () => built?.spots.slice() ?? [],
    walkTo,
    useSpot: trySpot,
    sit,
    stand: () => {
      stand();
      map.requestRender();
    },
    dismiss: () => {
      if (!frame.card && !viewing) return false;
      frame.card = null;
      viewing = null;
      frame.rev++;
      map.requestRender();
      return true;
    },
    on,
  };

  const h = Object.create(blocks) as B & SpaceApi & { dispose: () => void };
  for (const k of Object.keys(api) as Array<keyof SpaceApi>) {
    if (k === "inSpace") continue;
    Object.defineProperty(h, k, { value: api[k], configurable: true, writable: true });
  }
  Object.defineProperty(h, "inSpace", { get: () => api.inSpace, configurable: true });
  Object.defineProperty(h, "focused", { get: () => blocks.focused, configurable: true });
  Object.assign(h, {
    focus: async (s: string | null, o?: { instant?: boolean }) => {
      if (phase !== "off") await exitSpace({ instant: true });
      return blocks.focus(s, o);
    },
    click: (x: number, y: number) => (phase !== "off" ? true : blocks.click(x, y)),
    pick: (x: number, y: number) => (phase !== "off" ? null : blocks.pick(x, y)),
    hover: (s: string | null) => blocks.hover(phase !== "off" ? null : s),
    update: (rooms: LiveRoom[]) => {
      bySlug.clear();
      for (const r of rooms) bySlug.set(r.slug, r);
      blocks.update(rooms);
      if (slug && phase !== "off" && !bySlug.has(slug)) void exitSpace({ instant: true });
    },
    setTier: (t: 0 | 1 | 2 | 3 | 4) => {
      tier = t;
      blocks.setTier?.(t);
      built?.setTier(t);
    },
    dispose: () => {
      offFrame();
      canvas?.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      canvas?.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keyup", onKeyUp, { capture: true });
      window.removeEventListener("blur", onBlur);
      showWorld();
      dropBuilt();
      avatars.dispose();
      selfRing.geometry.dispose();
      (selfRing.material as THREE.Material).dispose();
      goalRing.geometry.dispose();
      (goalRing.material as THREE.Material).dispose();
      root.remove(avatars.body, avatars.outline, selfRing, goalRing);
      document.documentElement.removeAttribute("data-holo-space");
      if (spaceBus.get() === h) spaceBus.set(null);
      (blocks as { dispose?: () => void }).dispose?.();
    },
  });
  void selfSet;
  (h as unknown as { __debug: () => unknown }).__debug = () => ({ path: path.slice(), pathI, keys: [...keys], pending, phase, viewing });
  spaceBus.set(h);
  if (typeof window !== "undefined") (window as unknown as { __vtSpace?: unknown }).__vtSpace = h;
  return h;
}
