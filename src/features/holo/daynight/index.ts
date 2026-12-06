/**
 * D-1 — ARCHITECT'S MAQUETTE BY DAY, NEON CITY BY NIGHT (replaces C-10's realistic day: no sun disc, no flare,
 * no realistic sky).
 *
 *   import { mountDayNight } from "@/features/holo/daynight";
 *   const dn = mountDayNight(map, { tier, reducedMotion });   // after createHoloMap (+ clouds, if any)
 *   dn.setMode("day" | "night" | "auto"); dn.setHour(17.25, { instant: true }) (the scrubber);
 *   dn.setTier(t) next to map.setTier; dn.dispose() on unmount. HUD: <DayNightToggle dn={dn} /> (+ scrubber).
 *
 * TWO LOOKS, ONE SWEEP: the night share p (0 maquette .. 1 neon) moves ONE world-space terminator across the slab
 * (shared uniform uTerm, daynight/glsl.ts): behind it the city flips building by building (windows switch on with
 * a stagger, traffic starts glowing, billboards power up, labels invert); reversed at dawn. DAY / NIGHT taps play
 * the sweep in ~3 s; NIGHT is the default; AUTO follows the visitor's clock (the dusk sweep then takes an hour of real time); the
 * scrubber drags it through 24 h.
 * TIME OF DAY = only the sun's shadow (direction + length) and the light colour; no sun object. The shadow map is
 * rendered on demand (sun turned > 2 deg, casters changed), tiers 2+; tiers 0-1 keep the baked ground AO only.
 * Draw calls: the sky (1, every tier); the shadow pass (~2) only on the frames it re-renders.
 * ?time=day|night|auto|cycle|<hour> overrides the stored choice (e2e, demos).
 */
import * as THREE from "three";
import gsap from "gsap";
import { CITY_HEX } from "../map/palette";
import { MAP_HALF } from "../map/district";
import { DAY_MAT, NIGHT_MAT, PRESET_HOUR, dayLight, lightDir, nightAt } from "./looks";
import { createSky } from "./sky";
import { createSunShadow, type SunShadow } from "./shadow";
import { createGroundAO } from "./ao";
import { SWEEP_NIGHT } from "./glsl";

export type DayMode = "day" | "dusk" | "night" | "auto";
export type Tier = 0 | 1 | 2 | 3 | 4;

/** the parts of the map (HoloMapExtra) day/night uses */
export type DayNightMap = {
  scene: THREE.Scene;
  camera: () => THREE.Camera;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  timeUniform: { value: number };
  shared?: unknown;
  renderer?: THREE.WebGLRenderer;
};

export type DayNightOptions = {
  tier: Tier;
  reducedMotion?: boolean;
  /** start mode (else ?time=, then the stored choice, then NIGHT) */
  mode?: DayMode;
};

export type DayNightSnapshot = {
  mode: DayMode;
  cycle: boolean;
  /** the hour was set by hand (scrubber / ?time=<hour>): AUTO is not following the clock */
  scrubbed: boolean;
  hour: number;
  label: string;
  /** night share 0..1 (0 maquette, 1 neon) */
  night: number;
};

export type DayNightHandle = {
  setMode: (m: DayMode, o?: { instant?: boolean }) => void;
  /** jump / tween to an hour (the scrubber: instant) */
  setHour: (h: number, o?: { instant?: boolean; ms?: number }) => void;
  /** the slow full-day cycle (24 h in ~90 s; ?time=cycle) */
  setCycle: (on: boolean) => void;
  setTier: (t: Tier) => void;
  /** HUD: current state (stable object between changes) + change subscription */
  snapshot: () => DayNightSnapshot;
  subscribe: (cb: () => void) => () => void;
  /** probe (e2e): what is applied now */
  readonly state: { hour: number; night: number; day: number; front: number; shadow: number; shadowRenders: number };
  dispose: () => void;
};

const KEY = "vt-daynight2";
const CYCLE_S = 90;
const SWEEP_MS = 3200;
/** sweep direction: east -> west (screen right -> left at the default heading), a little skewed so it reads */
const DIR = new THREE.Vector2(-1, 0.28).normalize();
const REACH = MAP_HALF * 1.42 + 160;

type SharedLike = Record<string, THREE.IUniform> & {
  uDayLight: THREE.IUniform<THREE.Vector4>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunCol: THREE.IUniform<THREE.Color>;
  uAmbCol: THREE.IUniform<THREE.Color>;
  uDayGround: THREE.IUniform<THREE.Color>;
  uDayBody: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uRoomTint?: THREE.IUniform<THREE.Color>;
  uTerm: THREE.IUniform<THREE.Vector4>;
  uAOTex: THREE.IUniform<THREE.Texture | null>;
  uAOP: THREE.IUniform<THREE.Vector4>;
};

const localHour = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};
const norm = (h: number) => ((h % 24) + 24) % 24;
const fmt = (h: number) => {
  const n = norm(h);
  const hh = Math.floor(n);
  const mm = Math.floor((n - hh) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};
const isMode = (q: unknown): q is DayMode => q === "day" || q === "dusk" || q === "night" || q === "auto";

function readStart(o: DayNightOptions): { mode: DayMode; cycle: boolean; hour: number | null } {
  let q: string | null = null;
  try {
    q = new URLSearchParams(window.location.search).get("time");
  } catch {}
  if (q) {
    if (isMode(q)) return { mode: q, cycle: false, hour: null };
    if (q === "cycle") return { mode: "auto", cycle: true, hour: null };
    const h = parseFloat(q);
    if (Number.isFinite(h)) return { mode: "auto", cycle: false, hour: norm(h) };
  }
  if (o.mode) return { mode: o.mode, cycle: false, hour: null };
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) || "null") as { mode?: DayMode } | null;
    if (s && isMode(s.mode)) return { mode: s.mode, cycle: false, hour: null };
  } catch {}
  // default: NIGHT (the signature neon look); AUTO follows the visitor's clock only when chosen
  return { mode: "night", cycle: false, hour: null };
}

export function mountDayNight(map: DayNightMap, o: DayNightOptions): DayNightHandle {
  const shared = map.shared as SharedLike | undefined;
  if (!shared?.uDayLight || !shared.uTerm) throw new Error("day/night needs the map's shared uniforms");
  let tier = o.tier;
  const reduced = !!o.reducedMotion;
  const renderer = map.renderer ?? (map as unknown as { renderer?: THREE.WebGLRenderer }).renderer;

  // ---------- sky (1 draw call) ----------
  const sky = createSky(map.timeUniform as THREE.IUniform<number>, tier <= 1);
  map.scene.add(sky.mesh);
  const skyU = sky.mat.uniforms;
  (skyU.uAmt.value as THREE.Vector4).set(0, 0, 1, 1);

  // ---------- shadow (tiers 2+) + ground AO (all tiers) ----------
  const shadowSize = (t: Tier) => (t >= 3 ? 3072 : 2048);
  let shadow: SunShadow | null = renderer && tier >= 2 ? createSunShadow(renderer, map.scene, shared, MAP_HALF, shadowSize(tier)) : null;
  let shadowRenders = 0;
  const ao = createGroundAO(map.scene, MAP_HALF);
  shared.uAOTex.value = ao.texture;
  shared.uAOP.value.set(0, 0.42, MAP_HALF, 0);
  let aoStamp = "";
  let aoPending = false;
  const idle = (cb: () => void) => {
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 400 });
    else setTimeout(cb, 60);
  };

  // ---------- state ----------
  const start = readStart(o);
  let mode: DayMode = start.mode;
  let cycle = start.cycle;
  let scrubbed = start.hour !== null;
  const hourOf = (m: DayMode) => (m === "auto" ? localHour() : PRESET_HOUR[m]);
  const st = { hour: start.hour ?? hourOf(mode), p: 0 };
  st.p = nightAt(st.hour);
  /** while a DAY / NIGHT tap plays the sweep, p is tweened on its own (not derived from the hour) */
  let pFree = false;
  const state = { hour: st.hour, night: st.p, day: 1 - st.p, front: 0, shadow: 0, shadowRenders: 0 };
  const listeners = new Set<() => void>();
  let snap: DayNightSnapshot = { mode, cycle, scrubbed, hour: st.hour, label: fmt(st.hour), night: st.p };
  const emit = () => {
    snap = { mode, cycle, scrubbed, hour: norm(st.hour), label: fmt(st.hour), night: st.p };
    for (const l of listeners) l();
  };
  const persist = () => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ mode }));
    } catch {}
  };

  let cloudMat: THREE.ShaderMaterial | null = null;
  const findClouds = () => {
    if (cloudMat && cloudMat.uniforms.uDark) return cloudMat;
    const m = map.scene.getObjectByName("holo:clouds") as THREE.Mesh | undefined;
    cloudMat = (m?.material as THREE.ShaderMaterial | undefined) ?? null;
    return cloudMat;
  };
  const tmpC = new THREE.Color();
  const lerpInto = (out: THREE.Color, a: THREE.Color, b: THREE.Color, t: number) => out.copy(a).lerp(b, t);

  /** the band along DIR the camera sees: x centre, y half width (m); no allocations */
  const band = new THREE.Vector2(0, REACH);
  const vO = new THREE.Vector3();
  const vD = new THREE.Vector3();
  const viewBand = () => {
    const cam = map.camera() as THREE.PerspectiveCamera;
    cam.updateMatrixWorld();
    vO.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(vD);
    // the ground point at the screen centre (y = 0), else the point below the camera
    const t = vD.y < -0.02 ? -vO.y / vD.y : 0;
    const gx = vO.x + vD.x * t;
    const gz = vO.z + vD.z * t;
    const dist = Math.hypot(vO.x - gx, vO.y, vO.z - gz);
    const fov = ((cam.fov ?? 34) * Math.PI) / 180;
    const half = Math.max(160, Math.min(REACH, dist * Math.tan(fov / 2) * (cam.aspect || 1.6) * 1.25));
    band.set(Math.max(-REACH, Math.min(REACH, gx * DIR.x + gz * DIR.y)), half);
  };

  /** hour + night share -> every uniform (no allocations) */
  const apply = () => {
    const h = norm(st.hour);
    if (!pFree) st.p = nightAt(h);
    const p = Math.min(1, Math.max(0, st.p));
    // the terminator: front position along DIR (whole night = far behind the slab: exactly the neon look). The sweep
    // spans the part of the slab the camera sees (a 7 km slab would cross a close view in a tenth of the sweep):
    // whatever lies outside that band flips unseen at the very start / end
    let front: number;
    if (p >= 1) front = SWEEP_NIGHT;
    else if (p <= 0) front = -REACH;
    else {
      viewBand();
      front = band.x - band.y + p * 2 * band.y;
    }
    shared.uTerm.value.set(DIR.x, DIR.y, front, 40);
    const warm = dayLight(h, shared.uSunCol.value, shared.uAmbCol.value);
    shared.uDayLight.value.set(p >= 1 ? 0 : Math.max(0.002, 1 - p), warm, 1, 1);
    lightDir(h, shared.uSunDir.value);
    shared.uDayGround.value.copy(DAY_MAT.ground);
    shared.uDayBody.value.copy(DAY_MAT.body);
    // global air: the paper haze turns into the night void over the middle of the sweep
    const g = THREE.MathUtils.smoothstep(p, 0.15, 0.85);
    lerpInto(shared.uFogColor.value, DAY_MAT.fog, NIGHT_MAT.fog, g);
    if (map.scene.background instanceof THREE.Color) map.scene.background.copy(shared.uFogColor.value);
    (skyU.uHaze.value as THREE.Color).copy(shared.uFogColor.value);
    lerpInto(skyU.uDeep.value as THREE.Color, DAY_MAT.deep, NIGHT_MAT.deep, g);
    (skyU.uAmt.value as THREE.Vector4).z = g;
    if (shared.uRoomTint) lerpInto(shared.uRoomTint.value, DAY_MAT.room, NIGHT_MAT.room, g);
    const cm = findClouds();
    if (cm) {
      const u = cm.uniforms;
      lerpInto(u.uDark.value as THREE.Color, DAY_MAT.cDark, NIGHT_MAT.cDark, g);
      lerpInto(u.uMid.value as THREE.Color, DAY_MAT.cMid, NIGHT_MAT.cMid, g);
      lerpInto(u.uRim.value as THREE.Color, DAY_MAT.cRim, NIGHT_MAT.cRim, g);
      lerpInto(u.uUnder.value as THREE.Color, DAY_MAT.cUnder, NIGHT_MAT.cUnder, g);
      lerpInto(u.uSun.value as THREE.Color, DAY_MAT.cSun, NIGHT_MAT.cSun, g);
    }
    // CSS hook (HUD ink / scrims): the dominant look
    const tag = p < 0.5 ? "day" : "night";
    if (document.documentElement.dataset.holoTime !== tag) document.documentElement.dataset.holoTime = tag;
    state.hour = h;
    state.night = p;
    state.day = 1 - p;
    state.front = front;
    // the HUD (clock + scrubber) follows a running sweep in coarse steps
    if (Math.abs(h - snap.hour) > 0.12 || Math.abs(p - snap.night) > 0.12) emit();
    map.requestRender();
  };
  void tmpC;

  // ---------- per frame: sky matrices, shadow on demand, AO bake when the casters change ----------
  let W = 1;
  let H = 1;
  let frameNo = 0;
  const offFrame = map.onFrame(() => {
    const cam = map.camera() as THREE.PerspectiveCamera;
    const canvas = renderer?.domElement;
    if (canvas) {
      W = canvas.clientWidth || W;
      H = canvas.clientHeight || H;
    }
    sky.sync(cam, W, H);
    if (shadow) {
      const active = st.p < 1;
      if (shadow.update(shared.uSunDir.value, active)) {
        shadowRenders++;
        map.requestRender();
      }
    }
    state.shadow = (shared.uShadowP?.value as THREE.Vector4 | undefined)?.x ?? 0;
    state.shadowRenders = shadowRenders;
    if ((++frameNo & 31) === 0 && !aoPending) {
      const s = ao.stamp();
      if (s !== aoStamp) {
        aoPending = true;
        idle(() => {
          aoPending = false;
          aoStamp = ao.stamp();
          if (ao.bake()) {
            shared.uAOP.value.x = 1;
            map.requestRender();
          }
        });
      }
    }
  });

  // ---------- transitions ----------
  let tween: gsap.core.Tween | null = null;
  let tweenAnim = false;
  const endTween = () => {
    tween?.kill();
    tween = null;
    pFree = false;
    if (tweenAnim) {
      tweenAnim = false;
      map.setAnimating(false);
    }
  };
  /** tween the hour (shortest way round) and play the sweep between the two night shares */
  const goTo = (h: number, ms: number) => {
    endTween();
    const from = st.hour;
    let d = norm(h) - norm(from);
    if (d > 12) d -= 24;
    if (d < -12) d += 24;
    const p0 = st.p;
    const p1 = nightAt(h);
    if (reduced || ms <= 0 || (Math.abs(d) < 1e-3 && Math.abs(p1 - p0) < 1e-3)) {
      st.hour = norm(from + d);
      apply();
      emit();
      return;
    }
    st.hour = norm(from);
    const sweep = Math.abs(p1 - p0) > 1e-3;
    pFree = true;
    tweenAnim = true;
    map.setAnimating(true);
    const dur = (sweep ? Math.max(ms, SWEEP_MS * Math.abs(p1 - p0)) : ms) / 1000;
    tween = gsap.to(st, {
      hour: st.hour + d,
      p: p1,
      duration: dur,
      ease: sweep ? "sine.inOut" : "power2.inOut",
      onUpdate: apply,
      onComplete: () => {
        st.hour = norm(st.hour);
        endTween();
        apply();
        emit();
      },
    });
    emit();
  };

  // AUTO: follow the clock (one gentle step a minute)
  let autoTimer: ReturnType<typeof setInterval> | null = null;
  const syncAuto = () => {
    if (autoTimer) clearInterval(autoTimer);
    autoTimer = null;
    if (mode === "auto" && !cycle && !scrubbed) autoTimer = setInterval(() => goTo(localHour(), 2000), 60_000);
  };

  // CYCLE (?time=cycle): the whole day in CYCLE_S seconds (continuous frames while it runs)
  let cycleAnim = false;
  let lastEmit = -1;
  const offCycle = map.onFrame((dt) => {
    if (!cycle || tween) return;
    st.hour = norm(st.hour + (dt * 24) / CYCLE_S);
    apply();
    const q = Math.floor(st.hour * 4);
    if (q !== lastEmit) {
      lastEmit = q;
      emit();
    }
  });
  const syncCycle = () => {
    if (cycle && !cycleAnim) {
      cycleAnim = true;
      map.setAnimating(true);
    } else if (!cycle && cycleAnim) {
      cycleAnim = false;
      map.setAnimating(false);
    }
  };

  apply();
  syncAuto();
  syncCycle();

  const handle: DayNightHandle = {
    setMode: (m, opt) => {
      mode = m;
      cycle = false;
      scrubbed = false;
      syncCycle();
      syncAuto();
      persist();
      goTo(hourOf(m), opt?.instant ? 0 : SWEEP_MS);
    },
    setHour: (h, opt) => {
      mode = "auto";
      cycle = false;
      scrubbed = true;
      syncCycle();
      syncAuto();
      goTo(h, opt?.instant ? 0 : opt?.ms ?? 2000);
    },
    setCycle: (on) => {
      cycle = on;
      scrubbed = false;
      if (on) {
        mode = "auto";
        endTween();
      }
      syncCycle();
      syncAuto();
      if (!on) goTo(localHour(), SWEEP_MS);
      else emit();
    },
    setTier: (t) => {
      tier = t;
      sky.setLow(t <= 1);
      if (t >= 2 && renderer) {
        if (!shadow) shadow = createSunShadow(renderer, map.scene, shared, MAP_HALF, shadowSize(t));
        else shadow.setSize(shadowSize(t));
      } else if (shadow) {
        shadow.dispose();
        shadow = null;
      }
      map.requestRender();
    },
    snapshot: () => snap,
    subscribe: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    state,
    dispose: () => {
      endTween();
      if (autoTimer) clearInterval(autoTimer);
      if (cycleAnim) map.setAnimating(false);
      cycleAnim = false;
      offFrame();
      offCycle();
      shadow?.dispose();
      shadow = null;
      shared.uAOP.value.x = 0;
      shared.uAOTex.value = null;
      ao.dispose();
      map.scene.remove(sky.mesh);
      sky.dispose();
      // back to the original night look
      shared.uDayLight.value.set(0, 0, 1, 1);
      shared.uTerm.value.set(DIR.x, DIR.y, SWEEP_NIGHT, 40);
      shared.uFogColor.value.set(CITY_HEX.void);
      shared.uRoomTint?.value.setRGB(1, 1, 1);
      delete document.documentElement.dataset.holoTime;
      listeners.clear();
    },
  };
  return handle;
}
