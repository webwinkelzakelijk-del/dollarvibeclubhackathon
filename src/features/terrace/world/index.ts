import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import type { SponsorSlotDTO, SponsorsPayload } from "@/features/launches/sponsor-types";
import { buildBlimps } from "./blimps";
import { buildCity } from "./city";
import { buildPrecip } from "./precip";
import { createUniforms, DOME_MASK_GLSL, updateDomeScreen, type DomeInfo, type Quality, type WeatherKind } from "./shared";
import { buildSky } from "./sky";
import { buildSphere, SPHERE_ITEMS } from "./sphere";
import { effectiveWeather, loadLiveWeather, PARAMS, subscribeWeather, weatherChoice, type WeatherChoice } from "./weather";

/**
 * T-9 — THE WORLD AROUND THE DOME. Mount next to the mall (mall-extras.ts):
 *
 *   import { mountWorld } from "@/features/terrace/world";
 *   const world = mountWorld(root, { renderer, dome: terraceDome(rooms), quality, daylight, requestRender, rooms,
 *                                    onOpenStore: (slug) => ... });
 *   // frame loop: world.update(dt, t, camera); keep frames running while world.animated
 *   // picking: world.pick(ray) -> { slug } (blimp ads; slug null = "Advertise here")
 *
 * What it adds: a 360° city at real scale (island promenade, bay, blocks to the horizon, landmarks, bridge,
 * parks, the open sea with boats toward the camera), sky (sun, moon, stars, cloud deck), drifting clouds,
 * weather (clear / cloudy / rain / storm / snow / fog, or the visitor's live weather via Open-Meteo),
 * 3 blimps with LED ads, scene fog for depth. Weather never falls inside the dome or draws over it.
 */
export type { WeatherKind, Quality, DomeInfo } from "./shared";
export { WEATHERS } from "./shared";
export { setWeatherChoice, weatherChoice, effectiveWeather, subscribeWeather, type WeatherChoice } from "./weather";

export type WorldOptions = {
  renderer: THREE.WebGLRenderer;
  dome: DomeInfo;
  quality: Quality;
  /** 0 night .. 1 day */
  daylight: number;
  requestRender: () => void;
  rooms?: LiveRoom[];
  /** start weather (default: the shared choice: ?weather=, the picker, else the live local weather) */
  weather?: WeatherChoice;
  onOpenStore?: (slug: string) => void;
  onAdvertise?: () => void;
};

export type WorldHandle = {
  group: THREE.Group;
  /** true while the world needs frames (blimps, rain, clouds, weather transitions) */
  readonly animated: boolean;
  update: (dt: number, t: number, camera: THREE.Camera) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: Quality) => void;
  /** a fixed state, or "auto" for the live local weather */
  setWeather: (kind: WeatherChoice) => void;
  weather: () => WeatherKind;
  setRooms: (rooms: LiveRoom[]) => void;
  setSponsors: (s: SponsorsPayload | SponsorSlotDTO[] | null) => void;
  /** blimp ad under the ray: { slug } (null = "Advertise here") */
  pick: (ray: THREE.Raycaster) => { slug: string | null } | null;
  /** pick + onOpenStore / onAdvertise; true when a blimp was hit */
  click: (ray: THREE.Raycaster) => boolean;
  /**
   * Las Vegas Sphere LED skin on the dome exterior: 1 = outside (arrival), 0 = inside overview (glass).
   * Call it from the entrance reveal so it cross-fades with the Enter glide. Wide ortho shots fade it in too.
   */
  setSkin: (v: number) => void;
  /** pin a sphere playlist item ("eye", "banner", "earth", "sponsor", "fields", "moon"), null = playlist */
  sphereItem: (item: string | null) => void;
  dispose: () => void;
};

const C_ZENITH_DAY = new THREE.Color("#4a86cf");
const C_HORIZON_DAY = new THREE.Color("#cfe2f1");
const C_ZENITH_DUSK = new THREE.Color("#33508e");
const C_HORIZON_DUSK = new THREE.Color("#f2a06a");
const C_ZENITH_NIGHT = new THREE.Color("#060a14");
const C_HORIZON_NIGHT = new THREE.Color("#1a2438");
const C_OVERCAST_DAY = new THREE.Color("#9aa4ae");
const C_OVERCAST_DAY_H = new THREE.Color("#c3c9cf");
const C_OVERCAST_NIGHT = new THREE.Color("#0e1116");
const C_OVERCAST_NIGHT_H = new THREE.Color("#1d2128");
const C_STORM = new THREE.Color("#4b525b");
const C_FOG = new THREE.Color("#c9cfd4");

export function mountWorld(parent: THREE.Object3D, o: WorldOptions): WorldHandle {
  const dome = o.dome;
  let quality = o.quality;
  let daylight = o.daylight;
  let rooms = o.rooms ?? [];
  const u = createUniforms(dome);
  const group = new THREE.Group();
  group.name = "vt-world";
  parent.add(group);

  const city = buildCity(dome, u, quality);
  group.add(city.group);
  const sky = buildSky(dome, u);
  group.add(sky.sphere, sky.clouds);
  const precip = buildPrecip(u);
  group.add(precip.rain, precip.snow);
  const blimps = buildBlimps(dome, u, { quality, rooms, requestRender: o.requestRender });
  group.add(blimps.group);
  const sphere = buildSphere(dome, u, { quality, cards: () => blimps.cards(), requestRender: o.requestRender });
  group.add(sphere.group);
  if (typeof location !== "undefined") {
    const sp = new URLSearchParams(location.search);
    if (sp.get("skin")) sphere.setSkin(Number(sp.get("skin")));
    const it = sp.get("sphere");
    if (it) sphere.force(Math.max(0, SPHERE_ITEMS.indexOf(it as (typeof SPHERE_ITEMS)[number])));
  }

  /* ---------------- lightning bolt (one ribbon, rewritten per strike) ---------------- */
  const BOLT_N = 18;
  const boltPos = new Float32Array(BOLT_N * 4 * 3);
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute("position", new THREE.BufferAttribute(boltPos, 3));
  {
    const idx: number[] = [];
    for (let p = 0; p < 2; p++)
      for (let i = 0; i < BOLT_N - 1; i++) {
        const a = p * BOLT_N * 2 + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    boltGeo.setIndex(idx);
  }
  const boltMat = new THREE.ShaderMaterial({
    uniforms: { uFlash: u.uFlash, uDomeScreen: u.uDomeScreen },
    vertexShader: "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uFlash; uniform vec4 uDomeScreen; ${DOME_MASK_GLSL}
      void main(){ gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * 3.0, min(1.0, uFlash * 1.6) * w_domeMask()); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bolt = new THREE.Mesh(boltGeo, boltMat);
  bolt.name = "world-lightning";
  bolt.frustumCulled = false;
  bolt.visible = false;
  bolt.renderOrder = 9;
  group.add(bolt);
  function strike() {
    const a = Math.PI / 4 + Math.PI + (Math.random() - 0.5) * 2.6;
    const r = 45 + Math.random() * 60;
    let x = dome.cx + Math.cos(a) * r,
      z = dome.cz + Math.sin(a) * r;
    const top = 46;
    const pts: number[] = [];
    for (let i = 0; i < BOLT_N; i++) {
      const y = top - (top * i) / (BOLT_N - 1);
      pts.push(x, y, z);
      x += (Math.random() - 0.5) * 3.2;
      z += (Math.random() - 0.5) * 3.2;
    }
    for (let p = 0; p < 2; p++) {
      const ox = p === 0 ? 0.35 : 0,
        oz = p === 0 ? 0 : 0.35;
      for (let i = 0; i < BOLT_N; i++) {
        const w = 1 - (i / BOLT_N) * 0.6;
        const b = (p * BOLT_N * 2 + i * 2) * 3;
        boltPos[b] = pts[i * 3] - ox * w;
        boltPos[b + 1] = pts[i * 3 + 1];
        boltPos[b + 2] = pts[i * 3 + 2] - oz * w;
        boltPos[b + 3] = pts[i * 3] + ox * w;
        boltPos[b + 4] = pts[i * 3 + 1];
        boltPos[b + 5] = pts[i * 3 + 2] + oz * w;
      }
    }
    boltGeo.attributes.position.needsUpdate = true;
  }

  /* ---------------- fog (owned while mounted; adapted to the camera every render) ---------------- */
  const scene = findScene(parent);
  const prevFog = scene?.fog ?? null;
  const fog = new THREE.Fog("#cfe2f1", 60, 260);
  if (scene) scene.fog = fog;

  /* ---------------- weather state (smoothed) ---------------- */
  let kind: WeatherKind = o.weather && o.weather !== "auto" ? o.weather : effectiveWeather();
  const cur = { ...PARAMS[kind], wind: [...PARAMS[kind].wind] as [number, number] };
  const target = PARAMS[kind];
  let tgt = target;
  let transitioning = false;
  let flashT = -1;
  let nextStrike = 3;
  let baseExposure: number | null = null;

  const _c1 = new THREE.Color();
  const _c2 = new THREE.Color();
  const _c3 = new THREE.Color();
  function applySky() {
    const d = daylight;
    const dusk = Math.max(0, 1 - Math.abs(d - 0.45) / 0.35);
    _c1.copy(C_ZENITH_NIGHT).lerp(C_ZENITH_DAY, d).lerp(C_ZENITH_DUSK, dusk * 0.7);
    _c2.copy(C_HORIZON_NIGHT).lerp(C_HORIZON_DAY, d).lerp(C_HORIZON_DUSK, dusk * 0.75);
    // overcast / storm / fog greys
    const ov = Math.min(1, cur.cover * 0.9 + cur.dark * 0.3);
    _c1.lerp(_c3.copy(C_OVERCAST_NIGHT).lerp(C_OVERCAST_DAY, d), ov * 0.85);
    _c2.lerp(_c3.copy(C_OVERCAST_NIGHT_H).lerp(C_OVERCAST_DAY_H, d), ov * 0.8);
    if (cur.dark > 0.6) _c1.lerp(C_STORM, (cur.dark - 0.6) * d);
    if (cur.fogFar < 100) _c2.lerp(C_FOG, (1 - cur.fogFar / 100) * d);
    u.uZenith.value.copy(_c1);
    u.uHorizon.value.copy(_c2);
    fog.color.copy(_c2).multiplyScalar(0.94);
    const el = -0.18 + 1.05 * d;
    u.uSunDir.value.set(-0.62 * Math.cos(el), Math.sin(el), -0.42 * Math.cos(el)).normalize();
  }
  function applyWeatherUniforms() {
    u.uWet.value = cur.wet;
    u.uSnow.value = cur.snowCover;
    u.uCloud.value = cur.cover;
    u.uWind.value.set(cur.wind[0], cur.wind[1]);
    sky.setClouds(quality === "low" && cur.cover < 0.2 ? 0 : cur.clouds, cur.dark);
    precip.set(cur.rain, cur.snow);
    city.setWeather(cur.wet, cur.cover);
    applySky();
  }
  function setKind(k: WeatherKind, instant = false) {
    kind = k;
    tgt = PARAMS[k];
    if (instant) {
      Object.assign(cur, { ...tgt, wind: [...tgt.wind] });
      transitioning = false;
    } else transitioning = true;
    applyWeatherUniforms();
    o.requestRender();
  }
  setKind(kind, true);
  // the live weather (Open-Meteo) when the choice is "auto"
  if ((o.weather ?? weatherChoice()) === "auto") void loadLiveWeather();
  const offWeather = subscribeWeather((_c, eff) => eff !== kind && setKind(eff));

  const precipMax = (q: Quality): [number, number] => (q === "low" ? [3500, 2500] : q === "medium" ? [9000, 6000] : [16000, 9000]);
  precip.setMax(...precipMax(quality));

  /* ---------------- per render: sky on the camera, dome mask, fog range, precip volume ---------------- */
  const prevBefore = scene?.onBeforeRender;
  const _dir = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _sz = new THREE.Vector2();
  const _pm = new THREE.Matrix4();
  const _fr = new THREE.Frustum();
  let blimpsSeen = true;
  const onBefore = (renderer: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera) => {
    camera.updateMatrixWorld();
    sky.follow(camera);
    sphere.follow(camera);
    updateDomeScreen(u, dome, camera, renderer);
    _pos.setFromMatrixPosition(camera.matrixWorld);
    const dc = Math.hypot(_pos.x - dome.cx, _pos.y - dome.baseY, _pos.z - dome.cz);
    fog.near = dc + dome.R * 1.15 + 4;
    fog.far = fog.near + cur.fogFar;
    // precipitation volume around the camera's ground target
    camera.getWorldDirection(_dir);
    const t = _dir.y < -0.05 ? -_pos.y / _dir.y : 40;
    renderer.getDrawingBufferSize(_sz);
    precip.follow(_pos.x + _dir.x * t, _pos.z + _dir.z * t, _sz.y);
    // frames only while something that moves is on screen (render on demand otherwise)
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _fr.setFromProjectionMatrix(_pm);
    blimpsSeen = blimps.inView(_fr);
  };
  if (scene)
    scene.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D["onBeforeRender"]>) {
      prevBefore?.apply(this, args);
      onBefore(args[0], args[1] as THREE.Scene, args[2]);
    };

  // sponsors for the blimp ads (Lane G's store, same feed as T-6's screens)
  let offSponsors: (() => void) | null = null;
  let disposed = false;
  void import("@/features/launches/client/store")
    .then(({ subscribeSponsors }) => {
      if (disposed) return;
      offSponsors = subscribeSponsors((d) => blimps.setSponsors(d));
    })
    .catch(() => {});

  const applyDaylight = () => {
    u.uNight.value = 1 - daylight;
    city.setDaylight(daylight);
    applySky();
  };
  applyDaylight();

  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const handle: WorldHandle = {
    group,
    get animated() {
      return (quality !== "low" && blimpsSeen) || sphere.visible || cur.rain > 0.01 || cur.snow > 0.01 || transitioning || flashT >= 0;
    },
    update(dt, t, camera) {
      void camera;
      u.uTime.value = t;
      if (transitioning) {
        const k = Math.min(1, dt * 0.6);
        let done = true;
        for (const key of ["clouds", "dark", "cover", "rain", "snow", "fogFar"] as const) {
          cur[key] = lerp(cur[key], tgt[key], k);
          if (Math.abs(cur[key] - tgt[key]) > (key === "fogFar" || key === "clouds" ? 0.5 : 0.01)) done = false;
          else cur[key] = tgt[key];
        }
        cur.wind[0] = lerp(cur.wind[0], tgt.wind[0], k);
        cur.wind[1] = lerp(cur.wind[1], tgt.wind[1], k);
        // wetness and snow cover build up slowly, dry off slowly
        cur.wet = lerp(cur.wet, tgt.wet, Math.min(1, dt * 0.25));
        cur.snowCover = lerp(cur.snowCover, tgt.snowCover, Math.min(1, dt * 0.08));
        if (Math.abs(cur.wet - tgt.wet) > 0.01 || Math.abs(cur.snowCover - tgt.snowCover) > 0.01) done = false;
        if (done) transitioning = false;
        applyWeatherUniforms();
      }
      // lightning
      if (tgt.lightning && quality !== "low") {
        nextStrike -= dt;
        if (nextStrike <= 0 && flashT < 0) {
          strike();
          flashT = 0;
          nextStrike = 4 + Math.random() * 9;
          baseExposure = o.renderer.toneMappingExposure;
        }
      }
      if (flashT >= 0) {
        flashT += dt;
        const f = Math.max(0, 1 - flashT / 0.12) + 0.75 * Math.max(0, 1 - Math.abs(flashT - 0.26) / 0.07) + 0.4 * Math.max(0, 1 - Math.abs(flashT - 0.45) / 0.06);
        u.uFlash.value = Math.min(1, f);
        bolt.visible = f > 0.02;
        if (baseExposure !== null) o.renderer.toneMappingExposure = baseExposure * (1 + 0.85 * u.uFlash.value);
        if (flashT > 0.6) {
          flashT = -1;
          u.uFlash.value = 0;
          bolt.visible = false;
          if (baseExposure !== null) o.renderer.toneMappingExposure = baseExposure;
          baseExposure = null;
        }
      }
      city.update(dt, t);
      blimps.update(dt, t);
      if (sphere.visible) sphere.update(t);
    },
    setDaylight(d) {
      daylight = Math.max(0, Math.min(1, d));
      applyDaylight();
      o.requestRender();
    },
    setQuality(q) {
      quality = q;
      city.setQuality(q);
      blimps.setQuality(q);
      sphere.setQuality(q);
      applyWeatherUniforms();
      precip.setMax(...precipMax(q));
      o.requestRender();
    },
    setWeather(k) {
      setKind(k === "auto" ? effectiveWeather() : k);
    },
    weather: () => kind,
    setRooms(r) {
      rooms = r;
      blimps.setRooms(rooms);
    },
    setSponsors(s) {
      blimps.setSponsors(s);
    },
    pick(ray) {
      const h = blimps.pick(ray) ?? sphere.pick(ray);
      return h ? { slug: h.slug } : null;
    },
    click(ray) {
      const h = blimps.pick(ray) ?? sphere.pick(ray);
      if (!h) return false;
      if (h.slug) o.onOpenStore?.(h.slug);
      else o.onAdvertise?.();
      return true;
    },
    setSkin(v) {
      sphere.setSkin(v);
    },
    sphereItem(item) {
      sphere.force(item === null ? null : Math.max(0, SPHERE_ITEMS.indexOf(item as (typeof SPHERE_ITEMS)[number])));
    },
    dispose() {
      disposed = true;
      sphere.dispose();
      offWeather();
      offSponsors?.();
      if (baseExposure !== null) o.renderer.toneMappingExposure = baseExposure;
      if (scene) {
        if (scene.fog === fog) scene.fog = prevFog;
        scene.onBeforeRender = prevBefore ?? (() => {});
      }
      city.dispose();
      sky.dispose();
      precip.dispose();
      blimps.dispose();
      boltGeo.dispose();
      boltMat.dispose();
      group.removeFromParent();
    },
  };
  if (typeof window !== "undefined") (window as unknown as { __vtWorld?: WorldHandle }).__vtWorld = handle;
  return handle;
}

function findScene(o: THREE.Object3D): THREE.Scene | null {
  let p: THREE.Object3D | null = o;
  while (p) {
    if ((p as THREE.Scene).isScene) return p as THREE.Scene;
    p = p.parent;
  }
  return null;
}
