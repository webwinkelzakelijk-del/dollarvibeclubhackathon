/**
 * The 3D engine shell (engine=3d). Loaded ONLY via dynamic import so the 2D path never ships three.js.
 *
 * - WebGLRenderer, sRGB output, ACES tone mapping, DPR capped by quality (low 1 / medium 1.25 / high 2)
 * - OrthographicCamera synced to the DOM camera through orthoForDomCamera() (pixel-aligned overlays)
 * - gradient sky + hemisphere/sun lights following daylight; shadows + bloom only on "high"
 * - render ON DEMAND: requestRender() / setAnimating() counter / onFrame(); paused while the tab is hidden
 */
import * as THREE from "three";
import { orthoForDomCamera, worldToStagePx } from "@/lib/city3d";
import type { LiveRoom } from "@/lib/rooms";
import { cellToTerrace, storefrontTopY, terraceBounds, terraceFrame, terraceTier } from "@/lib/terraces";
import type { CityHandle, CityModule, EntranceApi, Quality, Scene3D } from "./types";
import { createArrivalBlur, type ArrivalBlur } from "@/features/terrace/dome/blur";
import { activeTier, detectTier, TIERS } from "@/features/terrace/perf/tiers";

export type EngineStats = { frames: number; lastFrameMs: number; totalMs: number; firstFrameAt: number; detailAt: number; drawCalls: number; triangles: number; ambientFps: number };
/** T-8: frame-rate cap for ambient-only animation (?ambient=60 to compare) */
const AMBIENT_FPS = (() => {
  if (typeof window === "undefined") return 30;
  const q = Number(new URLSearchParams(window.location.search).get("ambient"));
  return Number.isFinite(q) && q >= 0 && new URLSearchParams(window.location.search).has("ambient") ? q : 30;
})();

export type Engine = {
  ctx: Scene3D;
  setCamera: (camX: number, camY: number, zoom: number) => void;
  setSize: (w: number, h: number) => void;
  setQuality: (q: Quality) => void;
  setDaylight: (d: number) => void;
  setRooms: (rooms: LiveRoom[]) => void;
  setFocused: (slug: string | null) => void;
  setHovered: (slug: string | null) => void;
  pick: (ndcX: number, ndcY: number) => string | null;
  click: (ndcX: number, ndcY: number) => boolean;
  buildingTopY: (slug: string) => number;
  isDetailed: () => boolean;
  /** T-8: called after every drawn frame (fps governor); fullRate = not throttled by the ambient cap */
  onDrawn: (cb: (t: number, fullRate: boolean) => void) => () => void;
  anchorOf: NonNullable<CityHandle["anchorOf"]>;
  bounds: NonNullable<CityHandle["bounds"]>;
  frame: NonNullable<CityHandle["frame"]>;
  hasAnchors: () => boolean;
  /**
   * Store view (terrace mall): fly a perspective camera to a near eye-level 3/4 front view of the store
   * (slug), or back to the DOM-aligned ortho overview (null). Resolves when the move ends; false = no slot.
   */
  storeView: (slug: string | null, ms?: number) => Promise<boolean>;
  /** push the store-view camera in through the store's door */
  pushIn: (slug: string, ms?: number) => Promise<void>;
  /** slug of the store the cinematic camera is on (null = ortho overview) */
  cinematic: () => string | null;
  /** store view: hover test on the store's door (T-2's glow / ENTER plate) */
  doorHover: (ndcX: number, ndcY: number) => boolean;
  /** store view: touch pulse on the store's door */
  doorPulse: (on: boolean) => void;
  /** the dome's entrance (terrace mall only), null until its chunk has loaded */
  entrance: () => EntranceApi | null;
  /** subscribe to "the detailed city replaced the massing" (also for engines started before hydration) */
  onCityChange: (cb: () => void) => () => void;
  construct: (slug: string) => Promise<number | null>;
  renderNow: () => void;
  stats: EngineStats;
  dispose: () => void;
};

const DPR_CAP: Record<Quality, number> = { low: 1, medium: 1.25, high: 2 };
/** T-8: DPR cap by device tier (potato 0.75 / low 1 / medium 1.25 / high 1.5 / ultra 2) for the tier's own quality */
const dprCap = (q: Quality) => {
  const t = TIERS[activeTier() ?? detectTier().tier];
  return t.quality === q ? t.dpr : q === "high" ? TIERS.high.dpr : DPR_CAP[q];
};

const NIGHT_SKY = [new THREE.Color("#0a0f17"), new THREE.Color("#18233a")];
const DAY_SKY = [new THREE.Color("#f1ece2"), new THREE.Color("#cfe2f3")];

export async function createEngine(
  canvas: HTMLCanvasElement,
  init: {
    width: number;
    height: number;
    quality: Quality;
    daylight: number;
    rooms: LiveRoom[];
    loadCity: () => Promise<CityModule>;
    /** the detailed city replaced the massing (building heights changed) */
    onCityChange?: () => void;
  },
): Promise<Engine> {
  let quality = init.quality;
  let daylight = init.daylight;
  let w = init.width;
  let h = init.height;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", alpha: false, powerPreference: quality === "high" ? "high-performance" : "default", stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap(quality)));
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false; // count draw calls across all passes of a frame

  const scene = new THREE.Scene();
  /** false once the city module brings its own light rig */
  let shellLights = true;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  // cinematic camera (store view / push-in): takes over from the ortho camera and hands back to it
  const persp = new THREE.PerspectiveCamera(36, w / h, 0.05, 400);
  let activeCam: THREE.OrthographicCamera | THREE.PerspectiveCamera = camera;
  let renderPass: { camera: THREE.Camera } | null = null;
  let composerCam: THREE.Camera | null = null;

  // sky: tiny vertical gradient texture, recoloured on daylight change
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 2;
  skyCanvas.height = 128;
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;

  const hemi = new THREE.HemisphereLight(0xdde8ff, 0x2a2420, 1);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2);
  // key light from the upper left of the screen (−X side), slightly from the camera's side
  sun.position.set(-6, 12, 8);
  sun.target.position.set(1, 0, 1);
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -12;
  sc.right = 12;
  sc.top = 12;
  sc.bottom = -12;
  sc.near = 1;
  sc.far = 40;
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);

  /* ------------------------------ render loop ------------------------------ */
  let needs = true;
  let animating = 0;
  let raf = 0;
  let last = 0;
  let hidden = document.hidden;
  const frameCbs = new Set<(dt: number, t: number) => void>();
  const settingsCbs = new Set<(s: { quality: Quality; daylight: number }) => void>();
  const stats: EngineStats = { frames: 0, lastFrameMs: 0, totalMs: 0, firstFrameAt: 0, detailAt: 0, drawCalls: 0, triangles: 0, ambientFps: AMBIENT_FPS };
  let composer: { render: (dt?: number) => void; setSize: (w: number, h: number) => void; setPixelRatio: (r: number) => void; dispose?: () => void } | null = null;
  let bloomPass: { strength: number } | null = null;
  /** T-7: realistic light rig + post for the terrace mall (replaces the shell sun/hemi and bloom composer) */
  let mallLight: import("@/features/terrace/materials/lighting").MallLighting | null = null;
  let unsubTex: (() => void) | null = null;
  /** T-6: arrival depth-of-field (created on first use) */
  let arrivalBlur: ArrivalBlur | null = null;
  /** the first frames can run while the placeholder city chunk is still loading (`city` not initialised yet) */
  let cityLive = false;
  let shadowBake: import("@/features/terrace/perf").ShadowBaker | null = null;

  /** T-8: when the only reason to draw is AMBIENT animation (life, fountain, signs: setAnimating), draw at
   *  stats.ambientFps; camera moves / content changes (requestRender), store-view flights and door motion run at
   *  the full display rate. 0 = uncapped (the perf harness measures capacity that way). */
  let lastDrawn = 0;
  /** T-8: every drawn frame (rAF time, drawn at the full display rate?) -> the fps governor */
  const drawnCbs = new Set<(t: number, fullRate: boolean) => void>();
  const frame = (t: number) => {
    raf = 0;
    if (hidden) return;
    if (!needs && animating > 0 && stats.ambientFps > 0 && !cine && !driving && t - lastDrawn < 1000 / stats.ambientFps - 4) {
      schedule();
      return;
    }
    const fullRate = needs || !!cine || driving > 0 || stats.ambientFps === 0;
    lastDrawn = t;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    for (const cb of frameCbs) cb(dt, t / 1000);
    const t0 = performance.now();
    renderer.info.reset();
    stepCinematic();
    if (renderPass) renderPass.camera = activeCam;
    // any composer (the shell bloom or T-7 mall post): its scene passes draw with the active camera
    // (ortho overview or the store-view perspective camera)
    if (composer && composerCam !== activeCam) {
      composerCam = activeCam;
      for (const pass of (composer as unknown as { passes?: { camera?: THREE.Camera }[] }).passes ?? []) if (pass.camera) pass.camera = activeCam;
    }
    // arrival (outside the dome, medium/high): the mall renders softly out of focus behind the sharp entrance
    const mx = cityLive ? city.mallExtras?.() : undefined;
    const blurAmt = mx && composer && quality !== "low" && activeCam === camera && mx.entrance.group.visible ? mx.reveal : 0;
    if (blurAmt > 0.01) {
      arrivalBlur ??= createArrivalBlur(renderer);
      arrivalBlur.render(scene, activeCam, mx!.entrance.group, blurAmt, composer, dt);
    } else if (composer) composer.render(dt);
    else renderer.render(scene, activeCam);
    stats.lastFrameMs = performance.now() - t0;
    stats.totalMs += stats.lastFrameMs;
    stats.frames++;
    if (!stats.firstFrameAt) stats.firstFrameAt = performance.now();
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    needs = false;
    for (const cb of drawnCbs) cb(t, fullRate);
    if (animating > 0 || needs) schedule();
    else last = 0;
  };
  /** Draw a frame right now (synchronously) — used for the very first frame so it never waits on a busy main thread. */
  const renderNow = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    frame(performance.now());
  };
  const schedule = () => {
    if (!raf && !hidden) raf = requestAnimationFrame(frame);
  };
  const requestRender = () => {
    needs = true;
    schedule();
  };
  const onVis = () => {
    hidden = document.hidden;
    if (!hidden) requestRender();
  };
  document.addEventListener("visibilitychange", onVis);

  const ctx: Scene3D = {
    THREE,
    scene,
    // the camera the scene is drawn with (ortho overview, or the store-view perspective camera): picking uses it
    get camera() {
      return activeCam;
    },
    renderer,
    get quality() {
      return quality;
    },
    get daylight() {
      return daylight;
    },
    requestRender,
    setAnimating(on) {
      animating = Math.max(0, animating + (on ? 1 : -1));
      if (animating > 0) schedule();
    },
    onFrame(cb) {
      frameCbs.add(cb);
      return () => frameCbs.delete(cb);
    },
    onSettings(cb) {
      settingsCbs.add(cb);
      cb({ quality, daylight });
      return () => settingsCbs.delete(cb);
    },
    worldToStagePx,
  };

  /* ------------------------------ look ------------------------------ */
  const applyDaylight = () => {
    const g = skyCanvas.getContext("2d")!;
    const top = NIGHT_SKY[1].clone().lerp(DAY_SKY[1], daylight);
    const bottom = NIGHT_SKY[0].clone().lerp(DAY_SKY[0], daylight);
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, `#${top.getHexString()}`);
    grad.addColorStop(1, `#${bottom.getHexString()}`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 128);
    skyTex.needsUpdate = true;
    hemi.intensity = 0.35 + daylight * 1.15;
    hemi.color.set(daylight > 0.5 ? 0xeef4ff : 0x9fb3d9);
    hemi.groundColor.set(daylight > 0.5 ? 0x8d8172 : 0x1a1d26);
    sun.intensity = 0.25 + daylight * 2.4;
    sun.color.set(daylight > 0.5 ? 0xfff3e0 : 0x9fb6ff);
    renderer.toneMappingExposure = 0.95 + daylight * 0.15;
    if (bloomPass) bloomPass.strength = 0.2 + (1 - daylight) * 0.4; // signs must stay readable at night
    mallLight?.setDaylight(daylight);
  };

  const applyQuality = async () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap(quality)));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = quality === "high";
    sun.castShadow = quality === "high" && shellLights;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
    });
    if (mallLight) {
      await setupMallLighting();
    } else if (quality === "high" && !composer) {
      // bloom is lazy: only the high tier downloads the post-processing code
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import("three/examples/jsm/postprocessing/EffectComposer.js"),
        import("three/examples/jsm/postprocessing/RenderPass.js"),
        import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
        import("three/examples/jsm/postprocessing/OutputPass.js"),
      ]);
      if (quality !== "high") return;
      const c = new EffectComposer(renderer);
      const rp = new RenderPass(scene, activeCam);
      renderPass = rp;
      c.addPass(rp);
      // threshold 1.0: only HDR emissives (LED strips, arch, screens) bloom; sign faces (<= 1.0) stay crisp
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.35, 1.0);
      c.addPass(bloom);
      c.addPass(new OutputPass());
      c.setPixelRatio(renderer.getPixelRatio());
      c.setSize(w, h);
      composer = c;
      bloomPass = bloom;
    } else if (quality !== "high" && composer) {
      composer.dispose?.();
      composer = null;
      bloomPass = null;
      renderPass = null;
    }
    applyDaylight();
    for (const cb of settingsCbs) cb({ quality, daylight });
    // the city's own daylight path (run by the settings callback) resets scene.environmentIntensity:
    // the mall rig owns it in mall layout, so re-apply the rig last
    mallLight?.setDaylight(daylight);
    requestRender();
  };

  applyDaylight();
  void applyQuality();

  /** T-7: (re)build the mall light rig for the current quality: sun with a shadow fitted to the mall,
   *  PMREM env intensity, warm practicals over the walkway light pools, post by quality */
  async function setupMallLighting() {
    const [{ applyMallLighting, mallPracticals }, { bakeShadows }] = await Promise.all([import("@/features/terrace/materials/lighting"), import("@/features/terrace/perf")]);
    if (disposed) return;
    shadowBake?.dispose();
    shadowBake = null;
    mallLight?.dispose();
    composer?.dispose?.();
    composer = null;
    bloomPass = null;
    scene.remove(hemi, sun, sun.target);
    shellLights = false;
    const L = applyMallLighting(scene, renderer, quality, { toneMapping: false });
    mallLight = L;
    const t = scene.getObjectByName("terraces") as THREE.Mesh | undefined;
    const box = t?.geometry.boundingBox?.clone() ?? new THREE.Box3(new THREE.Vector3(-4, -0.5, -4), new THREE.Vector3(5, 7, 5));
    L.fitShadow(box);
    // T-8: the structure's shadow map is rendered once and reused (re-baked only when casters change)
    shadowBake = bakeShadows(renderer, requestRender);
    mallPracticals(L, scene);
    L.setDaylight(daylight);
    const c = await L.post(camera);
    if (mallLight !== L) return;
    composer = c;
    composerCam = null;
    requestRender();
  }

  /* ------------------------------ camera ------------------------------ */
  let cam = { x: 0, y: 0, z: 1 };
  let orthoTarget = new THREE.Vector3();
  const applyCamera = () => {
    const o = orthoForDomCamera(cam.x, cam.y, cam.z, w, h);
    orthoTarget = new THREE.Vector3(o.target.x, o.target.y, o.target.z);
    camera.left = o.left;
    camera.right = o.right;
    camera.top = o.top;
    camera.bottom = o.bottom;
    camera.near = o.near;
    camera.far = o.far;
    camera.position.set(o.position.x, o.position.y, o.position.z);
    camera.lookAt(o.target.x, o.target.y, o.target.z);
    camera.updateProjectionMatrix();
    // keep the sun's shadow frustum around what's on screen
    if (activeCam === camera) {
      sun.position.set(o.target.x - 6, 12, o.target.z + 8);
      sun.target.position.set(o.target.x, 0, o.target.z);
    }
    requestRender();
  };

  /* ------------------------------ cinematic camera ------------------------------ */
  type Pose = { pos: THREE.Vector3; target: THREE.Vector3; fov: number; near?: number };
  /** the ortho overview as a (nearly parallel) long-lens perspective pose: the hand-over is seamless */
  const orthoPose = (): Pose => {
    const fov = 6;
    const dir = camera.position.clone().sub(orthoTarget).normalize();
    const dist = camera.top / Math.tan(((fov / 2) * Math.PI) / 180);
    return { pos: orthoTarget.clone().addScaledVector(dir, dist), target: orthoTarget.clone(), fov };
  };
  let cineSlug: string | null = null;
  const doorRay = new THREE.Raycaster();
  let doorHovered = false;
  let curPose: Pose | null = null;
  let cine: { from: Pose; to: Pose | null; t0: number; ms: number; done: () => void } | null = null;
  const applyPose = (p: Pose) => {
    persp.fov = p.fov;
    persp.aspect = w / h;
    const d = p.pos.distanceTo(p.target);
    persp.near = Math.max(p.near ?? 0.03, d * 0.01);
    persp.far = d + 300;
    persp.position.copy(p.pos);
    persp.lookAt(p.target);
    persp.updateProjectionMatrix();
    sun.position.set(p.target.x - 6, 12, p.target.z + 8);
    sun.target.position.set(p.target.x, 0, p.target.z);
  };
  /** pose in between: target lerps, the visible half-height at the target zooms logarithmically (no zoom-out
   *  bump when leaving the long-lens overview), the view direction and the fov blend separately */
  const blend = (a: Pose, b: Pose, e: number): Pose => {
    const da = a.pos.distanceTo(a.target);
    const db = b.pos.distanceTo(b.target);
    const ra = (Math.PI / 360) * a.fov;
    const rb = (Math.PI / 360) * b.fov;
    const ha = da * Math.tan(ra);
    const hb = db * Math.tan(rb);
    const fov = a.fov + (b.fov - a.fov) * e;
    const hh = Math.exp(Math.log(ha) + (Math.log(hb) - Math.log(ha)) * e);
    const dist = hh / Math.tan((Math.PI / 360) * fov);
    const dir = a.pos.clone().sub(a.target).normalize().lerp(b.pos.clone().sub(b.target).normalize(), e).normalize();
    const target = a.target.clone().lerp(b.target, e);
    const near = a.near || b.near ? (a.near ?? 0.03) + ((b.near ?? 0.03) - (a.near ?? 0.03)) * e : undefined;
    return { pos: target.clone().addScaledVector(dir, dist), target, fov, near };
  };
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function stepCinematic() {
    if (!cine) return;
    const k = cine.ms <= 0 ? 1 : Math.min(1, (performance.now() - cine.t0) / cine.ms);
    const e = ease(k);
    const to = cine.to ?? orthoPose();
    applyPose(blend(cine.from, to, e));
    if (k < 1) return;
    const c = cine;
    cine = null;
    curPose = c.to;
    if (!c.to) activeCam = camera;
    ctx.setAnimating(false);
    c.done();
  }
  const fly = (to: Pose | null, ms: number) =>
    new Promise<void>((resolve) => {
      if (cine) {
        // interrupt: continue from where the camera is now
        const c = cine;
        cine = null;
        ctx.setAnimating(false);
        c.done();
      }
      const from = curPose ?? (activeCam === persp ? { pos: persp.position.clone(), target: orthoTarget.clone(), fov: persp.fov } : orthoPose());
      if (!to && activeCam === camera) return resolve();
      activeCam = persp;
      if (!to) curPose = null;
      cine = { from, to, t0: performance.now(), ms, done: resolve };
      ctx.setAnimating(true);
      requestRender();
    });
  /** near eye-level 3/4 front view of a store: centred, the unit filling ~70% of the width */
  const storePose = (slug: string, door = false): Pose | null => {
    const s = city.slotOf?.(slug);
    if (!s) return null;
    const n = s.facing === "+z" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const side = s.facing === "+z" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1); // toward the camera side
    const base = new THREE.Vector3(s.position.x, s.position.y, s.position.z);
    if (door) {
      // up to the door: stop just outside it (T-2's door anchor + normal when present), looking in; the
      // interior then cross-fades in, so the lens never travels through the props
      // the door's world bounds centre (robust to how the door group is offset) + the store's facing
      const d = city.doorOf?.(slug);
      const db = d ? new THREE.Box3().setFromObject(d.object) : null;
      const a = db && !db.isEmpty() ? db.getCenter(new THREE.Vector3()) : base.clone();
      // onto the glass line (keep only the position along the wall), door height
      a.addScaledVector(n, -a.clone().sub(base).dot(n));
      a.y = base.y + 0.5;
      return { pos: a.clone().addScaledVector(n, 0.6), target: a.clone().addScaledVector(n, -1.2), fov: 50, near: 0.3 };
    }
    const yaw = (28 * Math.PI) / 180;
    const el = (16 * Math.PI) / 180;
    const fov = 38;
    const dir = n.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(side, Math.sin(yaw)).normalize();
    const target = base.clone().addScaledVector(n, -0.25).add(new THREE.Vector3(0, 0.62, 0));
    const tv = Math.tan(((fov / 2) * Math.PI) / 180);
    const th = tv * (w / h);
    const dW = ((s.width * Math.cos(yaw)) / 0.7 / 2) / th;
    const dH = (1.55 / 0.8 / 2) / tv;
    const dist = Math.max(dW, dH);
    const off = new THREE.Vector3(dir.x * Math.cos(el), Math.sin(el), dir.z * Math.cos(el)).multiplyScalar(dist);
    return { pos: target.clone().add(off), target, fov };
  };

  /* ------------------------------ city (progressive) ------------------------------ */
  // city layout: "mall" = the terrace mall (src/lib/terraces.ts); ?layout=grid|mall overrides the module default
  const wantLayout: "grid" | "mall" | undefined = (() => {
    if (typeof window === "undefined") return undefined;
    const q = new URLSearchParams(window.location.search).get("layout");
    try {
      // the terrace mall is the default layout; only an explicit ?layout=grid (remembered) brings the street grid back
    if (q === "mall" || q === "grid") localStorage.setItem("vt_layout", q);
      const v = q ?? localStorage.getItem("vt_layout");
      return v === "grid" ? "grid" : "mall";
    } catch {
      return q === "grid" ? "grid" : "mall";
    }
  })();
  // 1) instant massing from data (instanced boxes, ~4 draw calls) -> first meaningful frame right away
  // 2) the detailed city module (kit.glb, packs, textures) streams in after first paint and replaces it
  let rooms = init.rooms;
  let focused: string | null = null;
  let hovered: string | null = null;
  const ph = await import("./placeholder");
  let city: CityHandle = ph.mountCity(ctx, rooms, { layout: wantLayout });
  cityLive = true;
  let detailed = false;
  let disposed = false;
  const cityChangeCbs = new Set<() => void>();
  requestRender();

  /* ------------------------------ the dome entrance (terrace mall, mounted by the city's mall extras) ------------------------------ */
  const ray = new THREE.Raycaster();
  const entranceOf = () => city.mallExtras?.()?.entrance ?? null;
  // door animations run on the shell's loop while they are in flight: the mall extras only tick the entrance
  // while the city's own animation loop runs (not on the low tier / when nothing else animates)
  let driving = 0;
  frameCbs.add((dt, t) => {
    if (!driving) return;
    const x = city.mallExtras?.();
    if (x && !x.busy) x.entrance.update(dt, t, camera);
  });
  const drive = (p: Promise<void> | undefined) => {
    if (!p) return Promise.resolve();
    driving++;
    ctx.setAnimating(true);
    return p.finally(() => {
      driving--;
      ctx.setAnimating(false);
      shadowBake?.dirty(); // the doors moved: re-bake their shadow once, at rest
    });
  };
  const entranceApi: EntranceApi = {
    corners: () => (entranceOf()?.anchor().corners ?? []).map((v) => ({ x: v.x, y: v.y, z: v.z })),
    door: () => {
      const v = entranceOf()?.anchor().door;
      return v ? { x: v.x, y: v.y, z: v.z } : { x: 0, y: 0, z: 0 };
    },
    inside: () => {
      const v = entranceOf()?.anchor().inside;
      return v ? { x: v.x, y: v.y, z: v.z } : { x: 0, y: 0, z: 0 };
    },
    pick: (x, y) => {
      const e = entranceOf();
      if (!e) return false;
      camera.updateMatrixWorld();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      return e.pick(ray);
    },
    openDoors: (ms) => drive(entranceOf()?.openDoors(ms)),
    closeDoors: (ms) => drive(entranceOf()?.closeDoors(ms)),
    setReveal: (r) => {
      city.mallExtras?.()?.setReveal(r);
      shadowBake?.dirty();
      requestRender();
    },
    setHover: (on) => {
      city.mallExtras?.()?.entrance.setHover(on);
      // the ENTER plaque pulses: keep frames coming while outside (the entrance tick drives it)
      requestRender();
    },
  };

  const upgrade = async () => {
    try {
      // T-7: in mall layout, fetch the material textures while the city chunk loads, and re-render on every
      // texture arrival (an unloaded texture samples black; a static day scene would keep that frame)
      const pre =
        wantLayout === "mall"
          ? import("@/features/terrace/materials/library")
              .then((m) => {
                if (!unsubTex) unsubTex = m.onMallTextureLoad(() => requestRender());
                return Promise.race([m.preloadMallTextures({ quality }), new Promise((r) => setTimeout(r, 4000))]);
              })
              .catch(() => undefined)
          : null;
      const mod = await init.loadCity();
      await pre;
      if (disposed) return;
      const next = await mod.mountCity(ctx, rooms, { focused, daylight, quality, layout: wantLayout });
      // ?layout=mall: until the detailed city supports the terrace layout, keep the terrace stub
      if (wantLayout === "mall" && next.layout !== "mall") {
        next.dispose();
        return;
      }
      if (disposed) return next.dispose();
      next.update(rooms);
      // The city module lights its own scene (sun with a fitted shadow camera + hemisphere + PMREM environment).
      // Two light rigs double the exposure (washed-out day), so the shell's rig steps aside.
      let cityLights = 0;
      scene.traverse((o) => {
        if ((o as THREE.Light).isLight && o !== hemi && o !== sun) cityLights++;
      });
      if (cityLights > 0) {
        scene.remove(hemi, sun, sun.target);
        shellLights = false;
      }
      const old = city;
      city = next;
      if (next.layout === "mall") await setupMallLighting();
      detailed = true;
      old.dispose();
      if (focused) city.focus?.(focused);
      highlight(hovered);
      stats.detailAt = performance.now();
      init.onCityChange?.();
      cityChangeCbs.forEach((cb) => cb());
      requestRender();
    } catch (e) {
      console.warn("[engine3d] detailed city failed; keeping the massing city", e);
    }
  };
  // after first paint (idle), so the massing frame is never delayed by the big chunk
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(() => void upgrade(), { timeout: 400 });
  else setTimeout(() => void upgrade(), 50);

  /* ------------------------------ hover / press feedback ------------------------------ */
  // brand-colour rim (edges) + a soft additive brightening shell + a glow on the ground
  const hl = new THREE.Group();
  hl.visible = false;
  const hlEdgesMat = new THREE.LineBasicMaterial({ color: 0xf2c06b, toneMapped: false, transparent: true, opacity: 0.95 });
  const hlEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), hlEdgesMat);
  const hlShellMat = new THREE.MeshBasicMaterial({ color: 0xf2c06b, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const hlShell = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hlShellMat);
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,0.9)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const hlGlowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xf2c06b, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const hlGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hlGlowMat);
  hlGlow.rotation.x = -Math.PI / 2;
  hl.add(hlEdges, hlShell, hlGlow);
  scene.add(hl);
  function highlight(slug: string | null) {
    hovered = slug;
    if (city.hover) {
      city.hover(slug);
      hl.visible = false;
      requestRender();
      return;
    }
    const r = slug && slug !== focused ? rooms.find((x) => x.slug === slug) : undefined;
    if (!r) {
      hl.visible = false;
      requestRender();
      return;
    }
    const top = city.buildingTopY(r.slug) ?? 0.3;
    const s = 0.8;
    const col = new THREE.Color(r.profile.brand?.primary ?? "#F2C06B");
    hlEdgesMat.color.copy(col);
    hlShellMat.color.copy(col);
    hlGlowMat.color.copy(col);
    hlEdges.scale.set(s, top + 0.02, s);
    hlEdges.position.set(r.x + 0.5, (top + 0.02) / 2, r.y + 0.5);
    hlShell.scale.set(s - 0.01, top + 0.01, s - 0.01);
    hlShell.position.copy(hlEdges.position);
    hlGlow.scale.set(1.5, 1.5, 1);
    hlGlow.position.set(r.x + 0.5, 0.012, r.y + 0.5);
    hl.visible = true;
    requestRender();
  }

  return {
    ctx,
    stats,
    setCamera(x, y, z) {
      cam = { x, y, z };
      applyCamera();
    },
    setSize(nw, nh) {
      w = Math.max(1, nw);
      h = Math.max(1, nh);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap(quality))); // T-8: the governor's tier may have moved
      renderer.setSize(w, h, false);
      composer?.setPixelRatio(renderer.getPixelRatio());
      composer?.setSize(w, h);
      mallLight?.setSize(w, h);
      applyCamera();
      if (cineSlug && !cine) {
        const p = storePose(cineSlug);
        if (p) {
          curPose = p;
          applyPose(p);
        }
      }
    },
    async storeView(slug, ms = 900) {
      if (cineSlug && cineSlug !== slug) {
        const d = city.doorOf?.(cineSlug);
        d?.setHover(false);
        d?.setPulse(false);
        doorHovered = false;
      }
      if (!slug) {
        cineSlug = null;
        await fly(null, ms);
        requestRender();
        return true;
      }
      const p = storePose(slug);
      if (!p) return false;
      cineSlug = slug;
      await fly(p, ms);
      return true;
    },
    async pushIn(slug, ms = 450) {
      const p = storePose(slug, true);
      if (p) await fly(p, ms);
    },
    cinematic: () => cineSlug,
    doorHover(nx, ny) {
      const d = cineSlug ? city.doorOf?.(cineSlug) : null;
      if (!d || activeCam !== persp) return false;
      doorRay.setFromCamera(new THREE.Vector2(nx, ny), persp);
      const hit = doorRay.intersectObject(d.object, true).length > 0;
      if (hit !== doorHovered) {
        doorHovered = hit;
        d.setHover(hit);
        requestRender();
      }
      return hit;
    },
    doorPulse(on) {
      const d = cineSlug ? city.doorOf?.(cineSlug) : null;
      d?.setPulse(on);
      requestRender();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      void applyQuality();
      city.setQuality?.(q);
    },
    setDaylight(d) {
      if (Math.abs(d - daylight) < 0.001) return;
      daylight = d;
      applyDaylight();
      city.setDaylight?.(d);
      mallLight?.setDaylight(d); // after the city: the mall rig owns env intensity + practicals
      for (const cb of settingsCbs) cb({ quality, daylight });
      requestRender();
    },
    setRooms(next) {
      rooms = next;
      city.update(next);
      requestRender();
    },
    setFocused(slug) {
      focused = slug;
      if (slug) highlight(null);
      if (slug) city.focus?.(slug);
      else if (city.unfocus) city.unfocus();
      else city.focus?.(null);
      requestRender();
    },
    setHovered(slug) {
      highlight(slug);
    },
    pick: (x, y) => city.pick(x, y) ?? null,
    click: (x, y) => city.click?.(x, y) ?? false,
    anchorOf: (slug) => (city.anchorOf ? city.anchorOf(slug) : city.layout === "mall" ? terraceAnchor(rooms, slug) : null),
    bounds: () => {
      const b = city.bounds ? city.bounds() : city.layout === "mall" ? terraceBounds(rooms) : null;
      const entrance = entranceOf();
      if (!b || !entrance) return b;
      // pan limits also cover the entrance in front of the dome
      const f = entrance.anchor().frame;
      return {
        min: { x: Math.min(b.min.x, f.min.x), y: Math.min(b.min.y, f.min.y), z: Math.min(b.min.z, f.min.z) },
        max: { x: Math.max(b.max.x, f.max.x), y: Math.max(b.max.y, f.max.y), z: Math.max(b.max.z, f.max.z) },
      };
    },
    frame: () => (city.frame ? city.frame() : city.layout === "mall" ? terraceFrame(rooms) : null),
    hasAnchors: () => typeof city.anchorOf === "function" || city.layout === "mall",
    entrance: () => (entranceOf() ? entranceApi : null),
    onCityChange(cb) {
      cityChangeCbs.add(cb);
      return () => cityChangeCbs.delete(cb);
    },
    buildingTopY: (slug) => city.buildingTopY(slug) ?? 0.3,
    isDetailed: () => detailed,
    onDrawn(cb) {
      drawnCbs.add(cb);
      return () => drawnCbs.delete(cb);
    },
    async construct(slug) {
      if (!city.construct) return null;
      const ms = await city.construct(slug);
      requestRender();
      return typeof ms === "number" ? ms : 2500;
    },
    renderNow,
    dispose() {
      disposed = true;
      arrivalBlur?.dispose();
      hlEdges.geometry.dispose();
      hlShell.geometry.dispose();
      hlGlow.geometry.dispose();
      glowTex.dispose();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      city.dispose();
      composer?.dispose?.();
      unsubTex?.();
      shadowBake?.dispose();
      mallLight?.dispose();
      skyTex.dispose();
      renderer.dispose();
      frameCbs.clear();
      settingsCbs.clear();
    },
  };
}

/** Terrace mall (src/lib/terraces.ts): name pill just above the fascia, floor = centre of the unit box. */
function terraceAnchor(rooms: LiveRoom[], slug: string) {
  const r = rooms.find((x) => x.slug === slug);
  if (!r) return null;
  const slot = cellToTerrace(r.x, r.y);
  const b = slot.box;
  return {
    sign: { x: slot.position.x, y: storefrontTopY(slot, terraceTier(r.netVotes)) + 0.05, z: slot.position.z },
    floor: { x: (b.x0 + b.x1) / 2, y: slot.position.y, z: (b.z0 + b.z1) / 2 },
  };
}
