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
import type { CityHandle, CityModule, MallCamera, MallHandle, MallModule, Quality, Scene3D } from "./types";
import { createHiBit, hibitScale, type HiBit } from "./hibit";
import { MALL_CAMERA } from "./mallcam";

export type EngineStats = { frames: number; lastFrameMs: number; totalMs: number; firstFrameAt: number; detailAt: number; drawCalls: number; triangles: number };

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
  buildingTopY: (slug: string) => number;
  isDetailed: () => boolean;
  setLevel: (id: string | null) => void;
  construct: (slug: string) => Promise<number | null>;
  renderNow: () => void;
  stats: EngineStats;
  dispose: () => void;
};

const DPR_CAP: Record<Quality, number> = { low: 1, medium: 1.25, high: 2 };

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
    /** "mall": hi-bit pixel pipeline + the mall camera; the city module is MALL-1's mountMall */
    variant?: "city" | "mall";
    loadMall?: () => Promise<MallModule>;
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
  const pixel = init.variant === "mall";
  /* hi-bit: render at ~360 px on the short side, upscale by an integer factor with nearest filtering */
  let pxScale = 1;
  let rw = w;
  let rh = h;
  let hibit: HiBit | null = null;
  let mallCam: MallCamera = MALL_CAMERA;
  let mallRender: MallHandle["render"] | null = null;
  /** MALL-1's handle owns its scene, camera and pixel pipeline: the shell drives it (resize / setCamera / render). */
  let selfMall: SelfDrivenMall | null = null;
  let mallSetSize: MallHandle["setSize"] | null = null;
  const sizeCanvas = () => {
    if (selfMall) {
      const r = selfMall.resize(w, h, 1);
      pxScale = r.scale;
      rw = r.lowW;
      rh = r.lowH;
      canvas.style.width = `${r.cssWidth}px`;
      canvas.style.height = `${r.cssHeight}px`;
      canvas.style.left = `${Math.floor((w - r.cssWidth) / 2)}px`;
      canvas.style.top = `${Math.floor((h - r.cssHeight) / 2)}px`;
      return;
    }
    if (!pixel) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP[quality]));
      renderer.setSize(w, h, false);
      return;
    }
    pxScale = hibitScale(w, h);
    rw = Math.ceil(w / pxScale);
    rh = Math.ceil(h / pxScale);
    renderer.setPixelRatio(1);
    renderer.setSize(rw, rh, false);
    // the canvas is a hair bigger than the viewport (<= 1 low-res px), centred, so the scale stays an integer
    canvas.style.width = `${rw * pxScale}px`;
    canvas.style.height = `${rh * pxScale}px`;
    canvas.style.left = `${Math.floor((w - rw * pxScale) / 2)}px`;
    canvas.style.top = `${Math.floor((h - rh * pxScale) / 2)}px`;
    hibit?.setSize(rw, rh);
    mallSetSize?.(rw, rh, pxScale);
  };
  if (pixel) hibit = createHiBit(Math.ceil(w / hibitScale(w, h)), Math.ceil(h / hibitScale(w, h)));
  sizeCanvas();
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false; // count draw calls across all passes of a frame

  const scene = new THREE.Scene();
  /** false once the city module brings its own light rig */
  let shellLights = true;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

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
  const stats: EngineStats = { frames: 0, lastFrameMs: 0, totalMs: 0, firstFrameAt: 0, detailAt: 0, drawCalls: 0, triangles: 0 };
  let composer: { render: (dt?: number) => void; setSize: (w: number, h: number) => void; setPixelRatio: (r: number) => void; dispose?: () => void } | null = null;
  let bloomPass: { strength: number } | null = null;

  const frame = (t: number) => {
    raf = 0;
    if (hidden) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    for (const cb of frameCbs) cb(dt, t / 1000);
    const t0 = performance.now();
    renderer.info.reset();
    if (selfMall) selfMall.render();
    else if (mallRender) mallRender(renderer, scene, camera, { width: rw, height: rh, scale: pxScale });
    else if (hibit) hibit.render(renderer, scene, camera);
    else if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    stats.lastFrameMs = performance.now() - t0;
    stats.totalMs += stats.lastFrameMs;
    stats.frames++;
    if (!stats.firstFrameAt) stats.firstFrameAt = performance.now();
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    needs = false;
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
    camera,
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
    if (bloomPass) bloomPass.strength = 0.25 + (1 - daylight) * 0.75;
  };

  const applyQuality = async () => {
    sizeCanvas();
    renderer.shadowMap.enabled = quality === "high";
    sun.castShadow = quality === "high" && shellLights;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
    });
    if (quality === "high" && !composer && !pixel) {
      // bloom is lazy: only the high tier downloads the post-processing code
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import("three/examples/jsm/postprocessing/EffectComposer.js"),
        import("three/examples/jsm/postprocessing/RenderPass.js"),
        import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
        import("three/examples/jsm/postprocessing/OutputPass.js"),
      ]);
      if (quality !== "high") return;
      const c = new EffectComposer(renderer);
      c.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.6, 0.5, 0.82);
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
    }
    applyDaylight();
    for (const cb of settingsCbs) cb({ quality, daylight });
    requestRender();
  };

  applyDaylight();
  void applyQuality();

  /* ------------------------------ camera ------------------------------ */
  let cam = { x: 0, y: 0, z: 1 };
  const applyCamera = () => {
    if (selfMall) {
      selfMall.setCamera(cam.x, cam.y, cam.z);
      requestRender();
      return;
    }
    const o = pixel ? mallCam.orthoForDomCamera(cam.x, cam.y, cam.z, rw * pxScale, rh * pxScale) : orthoForDomCamera(cam.x, cam.y, cam.z, w, h);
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
    sun.position.set(o.target.x - 6, 12, o.target.z + 8);
    sun.target.position.set(o.target.x, 0, o.target.z);
    requestRender();
  };

  /* ------------------------------ city (progressive) ------------------------------ */
  // 1) instant massing from data (instanced boxes, ~4 draw calls) -> first meaningful frame right away
  // 2) the detailed city module (kit.glb, packs, textures) streams in after first paint and replaces it
  let rooms = init.rooms;
  let focused: string | null = null;
  let hovered: string | null = null;
  let city: CityHandle;
  if (pixel && init.loadMall) {
    // mall: mount MALL-1's mall directly (no city massing); fall back to the stub if it fails
    let m: MallHandle;
    try {
      const mod = await init.loadMall();
      const raw = (await mod.mountMall(ctx, rooms, { daylight, quality })) as MallHandle & Partial<SelfDrivenMall>;
      if (typeof raw.resize === "function" && typeof raw.setCamera === "function" && typeof raw.render === "function" && raw.render.length === 0) {
        selfMall = raw as unknown as SelfDrivenMall;
        hibit?.dispose();
        hibit = null;
        scene.remove(hemi, sun, sun.target);
        shellLights = false;
        sizeCanvas();
        applyCamera();
        m = adaptSelfDriven(selfMall, mod as unknown as MallExtras);
      } else m = raw;
    } catch (e) {
      console.warn("[engine3d] mall module failed, using the stub mall", e);
      m = (await import("./mallStub")).mountMall(ctx, rooms);
    }
    if (m.camera) mallCam = m.camera;
    let mallLights = 0;
    scene.traverse((o) => {
      if ((o as THREE.Light).isLight && o !== hemi && o !== sun) mallLights++;
    });
    if (mallLights > 0) {
      scene.remove(hemi, sun, sun.target);
      shellLights = false;
    }
    const extra = m.paletteExtra?.() ?? rooms.map((r) => r.profile.brand?.primary).filter((x): x is string => !!x);
    if (selfMall) {
      /* the mall renders itself */
    } else if (m.render) {
      mallRender = m.render.bind(m);
      mallSetSize = m.setSize?.bind(m) ?? null;
      mallSetSize?.(rw, rh, pxScale);
      hibit?.dispose();
      hibit = null;
    } else if (m.hibit === false) {
      hibit?.dispose();
      hibit = null;
    } else hibit?.setPalette(extra, m.palette);
    city = m;
  } else {
    const ph = await import("./placeholder");
    city = ph.mountCity(ctx, rooms);
  }
  let detailed = false;
  let disposed = false;
  requestRender();

  const upgrade = async () => {
    try {
      const mod = await init.loadCity();
      if (disposed) return;
      const next = await mod.mountCity(ctx, rooms, { focused, daylight, quality });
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
      detailed = true;
      old.dispose();
      if (focused) city.focus?.(focused);
      highlight(hovered);
      stats.detailAt = performance.now();
      init.onCityChange?.();
      requestRender();
    } catch (e) {
      console.warn("[engine3d] detailed city failed; keeping the massing city", e);
    }
  };
  // after first paint (idle), so the massing frame is never delayed by the big chunk
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (!pixel) {
    if (ric) ric(() => void upgrade(), { timeout: 400 });
    else setTimeout(() => void upgrade(), 50);
  } else detailed = true;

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
      sizeCanvas();
      composer?.setPixelRatio(renderer.getPixelRatio());
      composer?.setSize(w, h);
      applyCamera();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      selfMall?.setQuality?.(q);
      void applyQuality();
      city.setQuality?.(q);
    },
    setDaylight(d) {
      if (Math.abs(d - daylight) < 0.001) return;
      daylight = d;
      applyDaylight();
      selfMall?.setDaylight?.(d);
      city.setDaylight?.(d);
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
    buildingTopY: (slug) => city.buildingTopY(slug) ?? 0.3,
    isDetailed: () => detailed,
    setLevel(id) {
      (city as MallHandle).setLevel?.(id);
      requestRender();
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
      hlEdges.geometry.dispose();
      hlShell.geometry.dispose();
      hlGlow.geometry.dispose();
      glowTex.dispose();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      city.dispose();
      hibit?.dispose();
      composer?.dispose?.();
      skyTex.dispose();
      renderer.dispose();
      frameCbs.clear();
      settingsCbs.clear();
    },
  };
}

/* ------------------------------ MALL-1 self-driven handle adapter ------------------------------ */
type SelfDrivenMall = {
  update: (rooms: LiveRoom[]) => void;
  pick: (x: number, y: number) => string | null;
  buildingTopY: (slug: string) => number;
  focus: (slug: string | null) => void;
  unfocus: () => void;
  hover: (slug: string | null) => void;
  setLevel: (level: number | null) => void;
  setDaylight?: (d: number) => void;
  setQuality?: (q: Quality) => void;
  setCamera: (camX: number, camY: number, zoom: number, lookY?: number) => void;
  resize: (cssW: number, cssH: number, dpr?: number) => { cssWidth: number; cssHeight: number; lowW: number; lowH: number; scale: number };
  render: () => void;
  dispose: () => void;
};
type MallExtras = { triggerConstruction?: (slug: string) => void; onMovedIn?: (cb: (slug: string) => void) => () => void };

const LEVEL_FLOORS: Record<string, number> = { g: 0, "1": 1, "2": 2, "3": 3, tower: 4 };

function adaptSelfDriven(m: SelfDrivenMall, mod: MallExtras): MallHandle {
  return {
    update: (r) => m.update(r),
    pick: (x, y) => m.pick(x, y),
    buildingTopY: (slug) => m.buildingTopY(slug),
    focus: (slug) => m.focus(slug),
    unfocus: () => m.unfocus(),
    hover: (slug) => m.hover(slug),
    setLevel: (id) => m.setLevel(id == null ? null : (LEVEL_FLOORS[id] ?? null)),
    setDaylight: (d) => m.setDaylight?.(d),
    setQuality: (q) => m.setQuality?.(q),
    // MALL-2's sequence: hoarding -> scaffold -> unit assembles -> sign lights up -> onMovedIn(slug).
    // Resolves (with 0 ms left) when the unit has moved in, so the host's ticker lands with it.
    construct: (slug) =>
      new Promise<number>((resolve) => {
        if (!mod.triggerConstruction) return resolve(0);
        let off: (() => void) | undefined;
        const done = () => {
          off?.();
          resolve(0);
        };
        off = mod.onMovedIn?.((s) => s === slug && done());
        mod.triggerConstruction(slug);
        setTimeout(done, 8000);
      }),
    dispose: () => m.dispose(),
  };
}
