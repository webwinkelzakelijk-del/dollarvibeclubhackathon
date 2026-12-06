/**
 * C-10 — DAY & NIGHT for the HOLO city.
 *
 *   import { mountDayNight } from "@/features/holo/daynight";
 *   const dn = mountDayNight(map, { tier, reducedMotion });   // after createHoloMap (+ clouds, if any)
 *   dn.setMode("day" | "dusk" | "night" | "auto"); dn.setCycle(true); dn.setHour(17.25);   (default: night)
 *   dn.setTier(t) next to map.setTier; dn.dispose() on unmount. HUD: <DayNightToggle dn={dn} /> (./DayNightToggle).
 *
 * One clock (hour 0..24) drives everything through UNIFORMS only (map/shaders.ts shared block): sun direction +
 * colour, ambient, fog / haze, ground + building albedo of the lit model, window lights (staggered on at dusk), road
 * and traffic glow, screen brightness, bloom calm-down, C-8 cloud colours (sunset rims, moonlit night), the C-3 room
 * window tint. New draw calls: the sky (1, every tier; static gradient on tiers 0-1) and the flare / god-ray / grade
 * pass (1, tiers 2+ only). Transitions are GSAP tweens of the hour (render on demand: setAnimating while they run);
 * AUTO follows the visitor's clock (one gentle update a minute); CYCLE runs the whole day in ~90 s.
 * ?time=day|dusk|night|auto|cycle|<hour> overrides the stored choice (e2e, demos).
 */
import * as THREE from "three";
import gsap from "gsap";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { CITY_HEX } from "../map/palette";
import { NIGHT, PRESET_HOUR, lightDir, lookAt, makeLook, sunAzimuth, sunElevation } from "./looks";
import { createSky } from "./sky";
import { FlarePass } from "./flare";
/** Kevin: no sun flare ("so fake"): no sun disc, halo, streak, ghosts or god rays on any tier. The pass still does the
 *  day grade / haze and the night moon; flip to true to bring the flare back. */
const SUN_FLARE = false;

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
  addPostPass?: (p: Pass) => () => void;
};

export type DayNightOptions = {
  tier: Tier;
  reducedMotion?: boolean;
  /** start mode (else ?time=, then the stored choice, then AUTO) */
  mode?: DayMode;
};

export type DayNightSnapshot = { mode: DayMode; cycle: boolean; hour: number; label: string };

export type DayNightHandle = {
  setMode: (m: DayMode, o?: { instant?: boolean }) => void;
  /** jump / tween to an hour (leaves AUTO / CYCLE) */
  setHour: (h: number, o?: { instant?: boolean; ms?: number }) => void;
  /** the slow full-day cycle (24 h in ~90 s) */
  setCycle: (on: boolean) => void;
  setTier: (t: Tier) => void;
  /** HUD: current state (stable object between changes) + change subscription */
  snapshot: () => DayNightSnapshot;
  subscribe: (cb: () => void) => () => void;
  /** probe (e2e): what is applied now */
  readonly state: { hour: number; day: number; dusk: number; lights: number; flare: number; sunNdc: [number, number]; vis: boolean };
  dispose: () => void;
};

const KEY = "vt-daynight";
const CYCLE_S = 90;
const D2R = Math.PI / 180;

type SharedLike = Record<string, THREE.IUniform> & {
  uDayLight: THREE.IUniform<THREE.Vector4>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunCol: THREE.IUniform<THREE.Color>;
  uAmbCol: THREE.IUniform<THREE.Color>;
  uDayGround: THREE.IUniform<THREE.Color>;
  uDayBody: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uRoomTint?: THREE.IUniform<THREE.Color>;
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

function readStart(o: DayNightOptions): { mode: DayMode; cycle: boolean; hour: number | null } {
  let q: string | null = null;
  try {
    q = new URLSearchParams(window.location.search).get("time");
  } catch {}
  if (q) {
    if (q === "day" || q === "dusk" || q === "night" || q === "auto") return { mode: q, cycle: false, hour: null };
    if (q === "cycle") return { mode: "auto", cycle: true, hour: null };
    const h = parseFloat(q);
    if (Number.isFinite(h)) return { mode: "auto", cycle: false, hour: norm(h) };
  }
  if (o.mode) return { mode: o.mode, cycle: false, hour: null };
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) || "null") as { mode?: DayMode; cycle?: boolean } | null;
    if (s && (s.mode === "day" || s.mode === "dusk" || s.mode === "night" || s.mode === "auto")) return { mode: s.mode, cycle: !!s.cycle, hour: null };
  } catch {}
  // default: NIGHT (the signature look); DAY / DUSK / AUTO / CYCLE are one tap away in the HUD
  return { mode: "night", cycle: false, hour: null };
}

export function mountDayNight(map: DayNightMap, o: DayNightOptions): DayNightHandle {
  const shared = map.shared as SharedLike | undefined;
  if (!shared?.uDayLight) throw new Error("day/night needs the map's shared uniforms");
  let tier = o.tier;
  const reduced = !!o.reducedMotion;

  // ---------- sky (1 draw call) ----------
  const sky = createSky(map.timeUniform as THREE.IUniform<number>, tier <= 1);
  map.scene.add(sky.mesh);
  const skyU = sky.mat.uniforms;

  // ---------- flare / god rays / grade (1 post draw, tiers 2+) ----------
  const flare = new FlarePass(shared, SUN_FLARE && tier >= 3);
  const fu = flare.mat.uniforms;
  const removePass = map.addPostPass?.(flare) ?? null;

  // ---------- state ----------
  const start = readStart(o);
  let mode: DayMode = start.mode;
  let cycle = start.cycle;
  const st = { hour: start.hour ?? (mode === "auto" ? localHour() : PRESET_HOUR[mode]) };
  const look = makeLook();
  const state = { hour: st.hour, day: 0, dusk: 0, lights: 1, flare: 0, sunNdc: [0, 0] as [number, number], vis: false };
  const listeners = new Set<() => void>();
  let snap: DayNightSnapshot = { mode, cycle, hour: st.hour, label: fmt(st.hour) };
  const emit = () => {
    snap = { mode, cycle, hour: norm(st.hour), label: fmt(st.hour) };
    for (const l of listeners) l();
  };
  const persist = () => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ mode, cycle }));
    } catch {}
  };

  // per-hour sun placement (computed in apply, used per frame)
  let sunAz = 0;
  let sunEl = 0;
  let flareAmt = 0;
  let moonAmt = 0;
  let cloudMat: THREE.ShaderMaterial | null = null;
  const findClouds = () => {
    if (cloudMat && cloudMat.uniforms.uDark) return cloudMat;
    const m = map.scene.getObjectByName("holo:clouds") as THREE.Mesh | undefined;
    cloudMat = (m?.material as THREE.ShaderMaterial | undefined) ?? null;
    return cloudMat;
  };

  /** the hour -> every uniform (no allocations) */
  const apply = () => {
    const h = norm(st.hour);
    lookAt(h, look);
    shared.uDayLight.value.set(look.day, look.dusk, look.lights, look.glow);
    lightDir(h, shared.uSunDir.value);
    shared.uSunCol.value.copy(look.sun);
    shared.uAmbCol.value.copy(look.amb);
    shared.uDayGround.value.copy(look.ground);
    shared.uDayBody.value.copy(look.body);
    shared.uFogColor.value.copy(look.fog);
    shared.uRoomTint?.value.copy(look.room);
    if (map.scene.background instanceof THREE.Color) map.scene.background.copy(look.fog);
    (skyU.uHaze.value as THREE.Color).copy(look.fog);
    (skyU.uDeep.value as THREE.Color).copy(look.deep);
    (skyU.uGlowCol.value as THREE.Color).copy(look.glowCol);
    (fu.uGrade.value as THREE.Color).copy(look.grade);
    fu.uExposure.value = look.exposure;
    fu.uDusk.value = look.dusk;
    (fu.uHaze.value as THREE.Vector4).set(look.haze.r, look.haze.g, look.haze.b, look.hazeK);
    // CSS hook (HUD scrims / ink by day): the dominant look
    const tag = look.day > 0.8 ? "day" : look.dusk > 0.45 ? "dusk" : "night";
    if (document.documentElement.dataset.holoTime !== tag) document.documentElement.dataset.holoTime = tag;
    sunAz = sunAzimuth(h);
    sunEl = sunElevation(h);
    flareAmt = look.flare * THREE.MathUtils.smoothstep(sunEl, -2, 6);
    moonAmt = look.moon;
    const cm = findClouds();
    if (cm) {
      const u = cm.uniforms;
      (u.uDark.value as THREE.Color).copy(look.cDark);
      (u.uMid.value as THREE.Color).copy(look.cMid);
      (u.uRim.value as THREE.Color).copy(look.cRim);
      (u.uUnder.value as THREE.Color).copy(look.cUnder);
      (u.uSun.value as THREE.Color).copy(look.cSun);
    }
    state.hour = h;
    state.day = look.day;
    state.dusk = look.dusk;
    state.lights = look.lights;
    map.requestRender();
  };

  // ---------- per frame: where the sun / moon sit on screen ----------
  const sunNdc = fu.uSun.value as THREE.Vector2;
  const moonNdc = fu.uMoon.value as THREE.Vector2;
  const fl = fu.uFlare.value as THREE.Vector4;
  const skyAmt = skyU.uAmt.value as THREE.Vector4;
  /** screen x from the azimuth relative to the view (the sun keeps to the upper left at the default heading); front 0..1 */
  const place = (az: number, e: Float32Array | number[], out: THREE.Vector2, ndcY: number) => {
    // camera right + forward on the ground plane (matrixWorld columns 0 and 2)
    let rx = e[0];
    let rz = e[2];
    let fx = -e[8];
    let fz = -e[10];
    const rl = Math.hypot(rx, rz) || 1;
    const fll = Math.hypot(fx, fz) || 1;
    rx /= rl;
    rz /= rl;
    fx /= fll;
    fz /= fll;
    const sx = Math.sin(az * D2R);
    const sz = -Math.cos(az * D2R);
    const sinYaw = sx * rx + sz * rz;
    const cosYaw = sx * fx + sz * fz;
    out.set(sinYaw * 0.64, ndcY);
    return THREE.MathUtils.smoothstep(cosYaw, -0.2, 0.3);
  };
  let W = 1;
  let H = 1;
  let holeX = -1;
  let holeY = -1;
  const rootStyle = document.documentElement.style;
  const offFrame = map.onFrame(() => {
    const cam = map.camera() as THREE.PerspectiveCamera;
    const canvas = (map as unknown as { renderer?: THREE.WebGLRenderer }).renderer?.domElement;
    if (canvas) {
      W = canvas.clientWidth || W;
      H = canvas.clientHeight || H;
    }
    sky.sync(cam, W, H);
    const e = cam.matrixWorld.elements;
    const fs = place(sunAz, e, sunNdc, 0.56 + 0.56 * THREE.MathUtils.clamp(sunEl / 47, 0, 1));
    const fm = place(-38, e, moonNdc, 0.7);
    const sA = SUN_FLARE ? flareAmt * fs : 0;
    const mA = moonAmt * fm;
    fl.set(sA, mA, SUN_FLARE && tier >= 3 ? 1 : 0, W / Math.max(1, H));
    (fu.uTap.value as THREE.Vector2).set(14 / Math.max(1, W), 14 / Math.max(1, H));
    (fu.uInvProj.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
    (fu.uCamWorld.value as THREE.Matrix4).copy(cam.matrixWorld);
    (fu.uCamPos.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    // haze distance scale: ~2.5x the distance to the ground point at the screen centre
    const camY = e[13];
    const fy = -e[9];
    fu.uHazeD.value = Math.max(300, (fy < -0.05 ? camY / -fy : camY * 3) * 2.5);
    // far views (above the clouds) get much less sun haze: no warm wash over the whole slab / cloud layer
    (fu.uHaze.value as THREE.Vector4).w = look.hazeK * (1 - 0.65 * THREE.MathUtils.smoothstep(camY, 1300, 2800));
    // a hole in the DOM vignette (.city-vignette) where the sun / moon sits, so the disc is never dimmed
    const lx = sA >= mA ? sunNdc.x : moonNdc.x;
    const ly = sA >= mA ? sunNdc.y : moonNdc.y;
    const hx = Math.round((lx * 0.5 + 0.5) * W);
    const hy = Math.round((0.5 - ly * 0.5) * H);
    if (hx !== holeX || hy !== holeY) {
      holeX = hx;
      holeY = hy;
      rootStyle.setProperty("--dn-sun-x", `${hx}px`);
      rootStyle.setProperty("--dn-sun-y", `${hy}px`);
    }
    const gradeOn = look.hazeK > 0.002 || look.exposure !== 1 || look.grade.r !== 1 || look.grade.g !== 1 || look.grade.b !== 1;
    flare.enabled = sA > 0.002 || mA > 0.002 || gradeOn;
    skyU.uSun.value.copy(sunNdc);
    skyU.uMoon.value.copy(moonNdc);
    skyAmt.set(SUN_FLARE ? Math.min(1, look.flare * 1.4) * THREE.MathUtils.smoothstep(sunEl, -3, 4) * fs : 0, mA, look.stars, skyAmt.w);
    state.flare = sA;
    state.sunNdc[0] = sunNdc.x;
    state.sunNdc[1] = sunNdc.y;
    state.vis = flare.enabled;
  });

  // ---------- transitions ----------
  let tween: gsap.core.Tween | null = null;
  let tweenAnim = false;
  const endTween = () => {
    tween?.kill();
    tween = null;
    if (tweenAnim) {
      tweenAnim = false;
      map.setAnimating(false);
    }
  };
  const goTo = (h: number, ms: number) => {
    endTween();
    const from = st.hour;
    let d = norm(h) - norm(from);
    if (d > 12) d -= 24;
    if (d < -12) d += 24;
    if (reduced || ms <= 0 || Math.abs(d) < 1e-3) {
      st.hour = norm(from + d);
      apply();
      emit();
      return;
    }
    st.hour = norm(from);
    tweenAnim = true;
    map.setAnimating(true);
    tween = gsap.to(st, {
      hour: st.hour + d,
      duration: ms / 1000,
      ease: "power2.inOut",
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
    if (mode === "auto" && !cycle && start.hour === null) autoTimer = setInterval(() => goTo(localHour(), 3000), 60_000);
  };

  // CYCLE: the whole day in CYCLE_S seconds (continuous frames while it runs)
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
      start.hour = null;
      syncCycle();
      syncAuto();
      persist();
      goTo(m === "auto" ? localHour() : PRESET_HOUR[m], opt?.instant ? 0 : 2400);
    },
    setHour: (h, opt) => {
      mode = "auto";
      cycle = false;
      start.hour = norm(h);
      syncCycle();
      syncAuto();
      goTo(h, opt?.instant ? 0 : opt?.ms ?? 2000);
    },
    setCycle: (on) => {
      cycle = on;
      if (on) {
        mode = "auto";
        endTween();
      }
      start.hour = null;
      syncCycle();
      syncAuto();
      persist();
      if (!on) goTo(localHour(), 2400);
      else emit();
    },
    setTier: (t) => {
      tier = t;
      sky.setLow(t <= 1);
      flare.setRays(SUN_FLARE && t >= 3);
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
      removePass?.();
      flare.dispose();
      map.scene.remove(sky.mesh);
      sky.dispose();
      // back to the original night look
      shared.uDayLight.value.set(NIGHT.day, NIGHT.dusk, NIGHT.lights, NIGHT.glow);
      shared.uFogColor.value.set(CITY_HEX.void);
      shared.uRoomTint?.value.setRGB(1, 1, 1);
      delete document.documentElement.dataset.holoTime;
      rootStyle.removeProperty("--dn-sun-x");
      rootStyle.removeProperty("--dn-sun-y");
      listeners.clear();
    },
  };
  return handle;
}
