/**
 * H-2 — HOLO MAP ENGINE. `createHoloMap(canvas, opts)` -> HoloMap (contract: src/components/world/holo/contract.ts).
 *
 * Layers (one draw call each): terrain tiles (instanced slabs, relief + contours + water + reveal in one shader),
 * roads (one merged ribbon mesh, additive, width/LOD in the vertex shader), lane layers (`layer(name)`).
 * Post: UnrealBloomPass + OutputPass on medium+ tiers. Render on demand; ambient motion (road sweeps, water) capped
 * at the tier's ambientFps; zero allocations per frame.
 */
import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { createKineticPass } from "./kinetic";
import { createGrainOutputPass, GRAIN_AMOUNT, markGlGrain, type GrainOutputPass } from "@/features/holo/grain";
import type { LiveRoom } from "@/lib/rooms";
import type { HoloCameraState, HoloMap, HoloMapOptions, P3, Tier } from "@/components/world/holo/contract";
import { CITY_HEX, CITY_CSS } from "./palette";
import { createCity } from "./city";
import { createTraffic } from "./traffic";
import { holoSound } from "@/features/holo/ui/sound";
import { createSlab } from "./slab";
import { CELL, CORE_R, MAP_HALF, generateDistrict, type District } from "./district";
import { bakeData, bakeMinimap } from "./bake";
import { HoloCamera, DEFAULT_DIST, MAX_DIST, MIN_DIST, type CamState } from "./camera";
import { fitHome } from "./home";
import { brandLayout, brandSectors, sectorBounds } from "../blocks/layout";
import { ROAD_FRAG, ROAD_VERT, TERRAIN_FRAG, TERRAIN_VERT, TILE, createSharedUniforms, type SharedUniforms, HOLO_COMMON } from "./shaders";

type TierCfg = { dpr: number; bloom: boolean; ambientFps: number; lanes: boolean; dataRes: number; msaa: boolean; sweep: number };
const TIER_CFG: TierCfg[] = [
  { dpr: 0.75, bloom: false, ambientFps: 0, lanes: false, dataRes: 256, msaa: false, sweep: 0 },
  { dpr: 1, bloom: false, ambientFps: 0, lanes: false, dataRes: 384, msaa: false, sweep: 0 },
  { dpr: 1.25, bloom: true, ambientFps: 30, lanes: true, dataRes: 512, msaa: false, sweep: 1 },
  { dpr: 1.5, bloom: true, ambientFps: 30, lanes: true, dataRes: 512, msaa: true, sweep: 1 },
  { dpr: 2, bloom: true, ambientFps: 60, lanes: true, dataRes: 768, msaa: true, sweep: 1 },
];

export type HoloMapExtra = Omit<HoloMap, "reveal"> & {
  /** entry tile reveal; { fromHome: true } keeps the camera at home and only brings the tiles up (~0.5 s) */
  reveal: (o?: { instant?: boolean; fromHome?: boolean; ms?: number }) => Promise<void>;
  /** C-6: hold rendering while the boot / home screen cover the map (the first frame still draws, to warm shaders) */
  setPaused: (on: boolean) => void;
  /** RGB kinetic transition pulse (tiers 2+, not with reduced motion): strength 0..1, seconds, radial (+ in / - out) */
  kineticPulse: (strength?: number, duration?: number, radial?: number) => void;
  /**
   * H-TV: present the map through a host-drawn frame (the home TV). While set, every frame renders the map exactly as
   * usual (composer + all passes) into an offscreen target and calls present() instead of drawing to the canvas; the
   * presenter draws its own scene to the canvas with the same renderer (texture = this frame's final map image, same
   * size as the canvas, display-space colours). null = back to the canvas (the handover: pixel-identical).
   * The presenter's owner keeps frames coming with setAnimating(true).
   */
  setPresenter: (fn: ((renderer: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => void) | null) => void;
  /** H-TV: film grain in the output pass (tiers 2+); mirrors to <html data-grain="gl"> so the CSS grain steps aside */
  setGrain: (on: boolean) => void;
  /** H-TV: aim the camera (no flight, no allocation): eases there, or jumps with instant */
  aimCamera: (x: number, z: number, dist: number, heading: number, instant?: boolean) => void;
  /** descent mode (see contract.ts HoloMap.setDescent) */
  setDescent: (on: boolean, above?: number) => void;
  onDescent: (cb: (on: boolean) => void) => () => void;
  /** shared map uniforms + GLSL (reveal, vignette, fog) for lane shaders */
  shared: SharedUniforms;
  holoCommonGlsl: string;
  /** ground point under css px, or null */
  pickGround: (sx: number, sy: number) => P3 | null;
  /** set a raycaster from css px (for the host's picking) */
  setRaycaster: (rc: THREE.Raycaster, sx: number, sy: number) => void;
  /** world -> css px (out.z > 1 when behind the camera) */
  worldToScreen: (p: P3, out: { x: number; y: number; z: number }) => { x: number; y: number; z: number };
  setRooms: (rooms: LiveRoom[]) => void;
  /** highlight a subset on the minimap (null = all) */
  setFilter: (slugs: string[] | null) => void;
  /**
   * C-5 wet streets: feed a planar reflection into the ground shader (no extra draw call). tex + textureMatrix as
   * three's Reflector builds them (world -> projective uv); strength 0 turns it off. Call requestRender after updates.
   */
  setGroundReflection: (tex: THREE.Texture | null, matrix: THREE.Matrix4 | null, strength: number) => void;
  /** the terrain mesh (e.g. to hide it from a mirror pass) */
  terrain: THREE.Mesh;
  /**
   * C-10: add a post pass after the bloom (before the kinetic pass + output), kept across tier changes. Tiers 0-1 have
   * no composer: the pass is simply not used there. While any pass is added the composer targets carry a scene
   * DepthTexture (readBuffer.depthTexture inside Pass.render). Returns the remover.
   */
  addPostPass: (pass: Pass) => () => void;
  district: District;
};

const ROAD_HALF = [2.8, 1.3, 0.7, 1.3];

function buildRoads(d: District): THREE.BufferGeometry {
  let nPts = 0;
  let nIdx = 0;
  for (const r of d.roads) {
    const m = r.pts.length / 2;
    nPts += m;
    nIdx += (m - 1) * 6;
  }
  const pos = new Float32Array(nPts * 2 * 3);
  const nor = new Float32Array(nPts * 2 * 2);
  const road = new Float32Array(nPts * 2 * 4);
  const side = new Float32Array(nPts * 2);
  const idx = new Uint32Array(nIdx);
  let v = 0;
  let ii = 0;
  for (const r of d.roads) {
    const p = r.pts;
    const m = p.length / 2;
    let along = 0;
    const base = v;
    for (let i = 0; i < m; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(m - 1, i + 1);
      let tx = p[i1 * 2] - p[i0 * 2];
      let tz = p[i1 * 2 + 1] - p[i0 * 2 + 1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      let nx = -tz;
      let nz = tx;
      if (i > 0) {
        let sx = p[i * 2] - p[i0 * 2];
        let sz = p[i * 2 + 1] - p[i0 * 2 + 1];
        const sl = Math.hypot(sx, sz) || 1;
        along += sl;
        sx /= sl;
        sz /= sl;
        const dot = nx * -sz + nz * sx;
        const sc = 1 / Math.max(0.5, Math.abs(dot));
        nx *= sc;
        nz *= sc;
      }
      for (let s = 0; s < 2; s++) {
        pos[v * 3] = p[i * 2];
        pos[v * 3 + 1] = 0;
        pos[v * 3 + 2] = p[i * 2 + 1];
        nor[v * 2] = nx;
        nor[v * 2 + 1] = nz;
        road[v * 4] = r.cls;
        road[v * 4 + 1] = along;
        road[v * 4 + 2] = ROAD_HALF[r.cls];
        road[v * 4 + 3] = (r.seed * 0.618) % 1;
        side[v] = s === 0 ? -1 : 1;
        v++;
      }
    }
    for (let i = 0; i < m - 1; i++) {
      const a = base + i * 2;
      idx[ii++] = a;
      idx[ii++] = a + 2;
      idx[ii++] = a + 1;
      idx[ii++] = a + 1;
      idx[ii++] = a + 2;
      idx[ii++] = a + 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aNormal", new THREE.BufferAttribute(nor, 2));
  g.setAttribute("aRoad", new THREE.BufferAttribute(road, 4));
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function buildTiles(): THREE.InstancedBufferGeometry {
  // unit slab: top quad (y=0) + four skirts down to y=-1; x,z in [0,1]
  const P = [
    // top
    0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1,
    // skirt bottoms
    0, -1, 0, 1, -1, 0, 1, -1, 1, 0, -1, 1,
  ];
  const I = [
    0, 3, 1, 1, 3, 2,
    // north (z=0)
    0, 1, 4, 1, 5, 4,
    // east (x=1)
    1, 2, 5, 2, 6, 5,
    // south (z=1)
    2, 3, 6, 3, 7, 6,
    // west (x=0)
    3, 0, 7, 0, 4, 7,
  ];
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  const lo = Math.floor(-MAP_HALF / TILE);
  const hi = Math.ceil(MAP_HALF / TILE);
  const ids: number[] = [];
  for (let j = lo; j < hi; j++) for (let i = lo; i < hi; i++) ids.push(i, j);
  g.setAttribute("aTile", new THREE.InstancedBufferAttribute(new Float32Array(ids), 2));
  g.instanceCount = ids.length / 2;
  return g;
}

export function createHoloMap(canvas: HTMLCanvasElement, opts: HoloMapOptions): HoloMapExtra {
  let tier: Tier = opts.tier;
  let cfg = TIER_CFG[tier];
  const reduced = opts.reducedMotion;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: cfg.msaa && !cfg.bloom, powerPreference: "high-performance", alpha: false });
  renderer.setClearColor(CITY_HEX.void, 1);
  renderer.info.autoReset = false;
  canvas.style.touchAction = "none";
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CITY_HEX.void);
  const shared = createSharedUniforms();
  const cam = new HoloCamera();

  // ---------- district + bakes ----------
  performance.mark("holo:map-create");
  const district = generateDistrict({ lanes: cfg.lanes, patchDensity: tier <= 1 ? 0.7 : 1 });
  performance.mark("holo:district");
  const N = cfg.dataRes;
  const dataTex = new THREE.DataTexture(bakeData(district, N), N, N, THREE.RGBAFormat);
  performance.mark("holo:baked");
  dataTex.minFilter = THREE.LinearFilter;
  dataTex.magFilter = THREE.LinearFilter;
  dataTex.wrapS = dataTex.wrapT = THREE.ClampToEdgeWrapping;
  dataTex.needsUpdate = true;

  // ---------- terrain ----------
  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uData: { value: dataTex },
      uMapHalf: { value: MAP_HALF },
      uTexel: { value: 1 / N },
      uDeep: { value: new THREE.Color(CITY_HEX.shadows) },
      uLand: { value: new THREE.Color(CITY_HEX.ground) },
      uGlow: { value: new THREE.Color(CITY_HEX.active) },
      uWater: { value: new THREE.Color(CITY_HEX.water) },
      uContours: { value: 26 },
      uDetail: { value: 0 },
      uCell: { value: CELL },
      uCoreR: { value: CORE_R },
      uReflectTex: { value: null as THREE.Texture | null },
      uReflectMatrix: { value: new THREE.Matrix4() },
      uWet: { value: 0 },
      uSectors: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
      uSectorN: { value: 0 },
      uClusterR: { value: 0 },
      uTints: { value: [new THREE.Color(CITY_HEX.active), new THREE.Color(CITY_HEX.outline), new THREE.Color(CITY_HEX.signs), new THREE.Color(CITY_HEX.shadows).multiplyScalar(1.6)] },
    },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG.replace(/}\s*$/, "  #include <colorspace_fragment>\n}\n"),
    // the district edge fades by alpha into the sky; blended inside the opaque list (same draw order, after the sky)
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const terrain = new THREE.Mesh(buildTiles(), terrainMat);
  terrain.frustumCulled = false;
  terrain.renderOrder = 0;
  scene.add(terrain);

  // ---------- roads ----------
  const roadMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uHalo: { value: 2.6 },
      uWidthScale: { value: 1 },
      // C-2: roads are quiet teal lines (the traffic carries the light), coast / banks a faint Outline
      uCol0: { value: new THREE.Color(CITY_HEX.active) },
      uCol1: { value: new THREE.Color(CITY_HEX.active).multiplyScalar(0.8) },
      uCol2: { value: new THREE.Color(CITY_HEX.shadows) },
      uCol3: { value: new THREE.Color(CITY_HEX.outline).multiplyScalar(0.55) },
      uClassGain: { value: new THREE.Vector4(0.3, 0.17, 0.11, 0.3) },
      uSweep: { value: cfg.sweep },
    },
    vertexShader: ROAD_VERT,
    fragmentShader: ROAD_FRAG.replace(/}\s*$/, "  #include <colorspace_fragment>\n}\n"),
    // D-1: premultiplied (src + dst * (1 - a)): alpha 0 = the additive night light, alpha > 0 = day ink lines
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const roads = new THREE.Mesh(buildRoads(district), roadMat);
  roads.frustumCulled = false;
  roads.renderOrder = 1;
  scene.add(roads);

  // ---------- C-2: floating slab, filler city, traffic ----------
  const slab = createSlab(shared as unknown as Record<string, THREE.IUniform>);
  // the slab's side walls stay hidden: the district fades softly into the dark at every edge (holoEdge)
  slab.mesh.visible = false;
  // the filler city + traffic are generated just after the first frame (two short tasks, never on the critical path)
  let city: ReturnType<typeof createCity> | null = null;
  let traffic: ReturnType<typeof createTraffic> | null = null;
  let disposed = false;
  const idle = (cb: () => void) => {
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 250 });
    else setTimeout(cb, 30);
  };
  idle(() => {
    if (disposed) return;
    city = createCity(district, shared as unknown as Record<string, THREE.IUniform>, tier);
    city.setRooms(plotsOf(rooms));
    const cm = city.mesh;
    renderer.compileAsync(cm, cam.cam, scene).finally(() => {
      if (disposed) return;
      scene.add(cm);
      requestRender();
    });
    idle(() => {
      if (disposed) return;
      traffic = createTraffic(district, shared as unknown as Record<string, THREE.IUniform>, tier);
      const tm = traffic.mesh;
      renderer.compileAsync(tm, cam.cam, scene).finally(() => {
        if (disposed) return;
        scene.add(tm);
        requestRender();
      });
    });
  });

  // ---------- lane layers ----------
  const layers = new Map<string, THREE.Group>();
  const layer = (name: string) => {
    let g = layers.get(name);
    if (!g) {
      g = new THREE.Group();
      g.name = `layer:${name}`;
      g.renderOrder = 2;
      // lanes can read the shared uniforms (entry reveal, time) from their layer root
      g.userData.holoShared = shared;
      layers.set(name, g);
      scene.add(g);
    }
    return g;
  };

  // ---------- post ----------
  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  let kineticPass: ShaderPass | null = null;
  const extraPasses: Pass[] = [];
  // H-TV: film grain merged into the output pass; the home TV presenter
  let outPass: GrainOutputPass | null = null;
  let grainOn = false;
  let presenter: ((r: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => void) | null = null;
  let presentRT: THREE.WebGLRenderTarget | null = null;
  let flyW = 0;
  // RGB kinetic state: velocity-driven strength + GSAP pulses (transitions)
  const kin = { v: 0, pulse: 0, prad: 0, dirX: 1, dirY: 0, radial: 0, px: 0, pz: 0, pl: 0, k: 0 };
  const kineticOn = () => !reduced && tier >= 2;
  let W = Math.max(1, opts.width);
  let H = Math.max(1, opts.height);
  const setupPost = () => {
    composer?.dispose();
    composer = null;
    bloom = null;
    outPass = null;
    if (!cfg.bloom) {
      markGlGrain(false);
      return;
    }
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: cfg.msaa ? 4 : 0,
      depthTexture: extraPasses.length ? new THREE.DepthTexture(1, 1) : null,
    });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, cam.cam));
    bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.7, 0.5, 0.18);
    // cap what any pixel can feed into the bloom (HDR emissives such as the hub glow count like any bright edge)
    const hp = bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace(
      "gl_FragColor = mix( outputColor, texel, alpha );",
      "gl_FragColor = min( mix( outputColor, texel, alpha ), vec4( 0.85 ) );",
    );
    hp.needsUpdate = true;
    composer.addPass(bloom);
    for (const p of extraPasses) composer.addPass(p); // C-10 sun flare / grade
    if (kineticOn()) {
      kineticPass = createKineticPass();
      kineticPass.uniforms.uOctaves.value = tier >= 3 ? 2 : 1;
      composer.addPass(kineticPass);
    } else kineticPass = null;
    // H-TV: the output pass carries the film grain (no extra fullscreen draw)
    outPass = createGrainOutputPass({ frozen: reduced });
    outPass.setAmount(grainOn ? GRAIN_AMOUNT : 0);
    composer.addPass(outPass);
    markGlGrain(grainOn);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
  };
  const setSize = (w: number, h: number) => {
    W = Math.max(1, Math.round(w));
    H = Math.max(1, Math.round(h));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.dpr));
    renderer.setSize(W, H, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(W, H);
    cam.setSize(W, H);
    shared.uViewportH.value = H;
    frameHome(); // defined below; setSize only runs after mount
    requestRender();
  };

  // ---------- rooms / minimap ----------
  let rooms: LiveRoom[] = opts.rooms ?? [];
  queueMicrotask(() => applySectors(rooms));
  /** C-2: category sectors of the brand cluster -> terrain tint uniforms */
  const applySectors = (rs: LiveRoom[]) => {
    const { sectors, rings } = brandSectors(rs, CELL);
    const b = sectorBounds(sectors);
    const arr = terrainMat.uniforms.uSectors.value as THREE.Vector4[];
    const n = Math.min(24, b.length);
    for (let i = 0; i < n; i++) {
      let s0 = b[i].start;
      let s1 = b[i].end;
      if (s0 < 0) {
        s0 += Math.PI * 2;
        s1 += Math.PI * 2;
      }
      arr[i].set(s0, s1, i % 4, 0);
    }
    terrainMat.uniforms.uSectorN.value = n;
    terrainMat.uniforms.uClusterR.value = (rings + 1) * CELL;
  };
  /** C-2: brand plots in the contiguous cluster (the filler city keeps them clear) */
  const plotsOf = (rs: LiveRoom[]) => {
    const lay = brandLayout(rs, CELL);
    return rs.map((r) => {
      const p = lay.get(r.slug);
      return p ? { x: p.gx, y: p.gy } : { x: r.x, y: r.y };
    });
  };
  let filter: Set<string> | null = null;
  let miniBase: HTMLCanvasElement | null = null;
  let mini: HTMLCanvasElement | null = null;
  let miniCtx: CanvasRenderingContext2D | null = null;
  const MINI = 320;
  const toMini = (v: number) => ((v + MAP_HALF) / (2 * MAP_HALF)) * MINI;
  const fp = new THREE.Vector3();
  const corners = [0, 0, 1, 0, 1, 1, 0, 1];
  const drawMinimap = () => {
    if (!miniCtx || !miniBase) return;
    const c = miniCtx;
    c.globalAlpha = 1;
    c.drawImage(miniBase, 0, 0);
    const lay = brandLayout(rooms, CELL);
    for (const r of rooms) {
      const on = !filter || filter.has(r.slug);
      const p = lay.get(r.slug);
      c.fillStyle = on ? CITY_CSS.signs : "rgba(86,102,117,0.6)";
      c.fillRect(toMini(p ? p.x : (r.x - 0.5) * CELL) - 1, toMini(p ? p.z : (r.y - 0.5) * CELL) - 1, 2.2, 2.2);
    }
    c.strokeStyle = "rgba(244,241,233,0.9)";
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const sx = corners[i * 2] * W;
      const sy = corners[i * 2 + 1] * H;
      if (!cam.groundAt(sx, Math.max(sy, H * 0.02), cam.cur, fp)) continue;
      const x = toMini(Math.max(-MAP_HALF * 1.2, Math.min(MAP_HALF * 1.2, fp.x)));
      const y = toMini(Math.max(-MAP_HALF * 1.2, Math.min(MAP_HALF * 1.2, fp.z)));
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.stroke();
    c.fillStyle = "rgba(114,198,189,0.10)";
    c.fill();
    // Tribe Center beacon
    const g = c.createRadialGradient(MINI / 2, MINI / 2, 0, MINI / 2, MINI / 2, 14);
    g.addColorStop(0, "rgba(244,241,233,0.9)");
    g.addColorStop(0.25, "rgba(114,198,189,0.55)");
    g.addColorStop(1, "rgba(114,198,189,0)");
    c.fillStyle = g;
    c.fillRect(MINI / 2 - 14, MINI / 2 - 14, 28, 28);
    c.fillStyle = CITY_CSS.outline;
    c.beginPath();
    c.arc(toMini(cam.cur.x), toMini(cam.cur.z), 2.2, 0, Math.PI * 2);
    c.fill();
  };
  const minimap = () => {
    if (!mini) {
      miniBase = bakeMinimap(district, MINI);
      mini = document.createElement("canvas");
      mini.width = mini.height = MINI;
      miniCtx = mini.getContext("2d");
      drawMinimap();
    }
    return mini;
  };

  // ---------- home framing: the brand cluster (+ Tribe Center) fills ~60% of the short screen side ----------
  const home = { x: 0, z: 0, dist: DEFAULT_DIST };
  const frameHome = () => {
    fitHome(rooms, W, H, cam, home);
  };

  // ---------- soft collision: block instances in the lane layers (rebuilt at most every 250 ms) ----------
  const MAX_OBST = 512;
  const obst = new Float32Array(MAX_OBST * 6);
  let nObst = 0;
  let obstAt = -1e9;
  const ob = new THREE.Box3();
  const obm = new THREE.Matrix4();
  const MARGIN = 14;
  const rebuildObstacles = () => {
    nObst = 0;
    for (const g of layers.values()) {
      g.updateMatrixWorld();
      g.traverseVisible((o) => {
        const im = o as THREE.InstancedMesh;
        const explicit = o.userData.collide === true;
        if (o.userData.collide === false || (!im.isInstancedMesh && !explicit) || !(o as THREE.Mesh).geometry) return;
        const geo = (o as THREE.Mesh).geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const n = im.isInstancedMesh ? im.count : 1;
        for (let i = 0; i < n && nObst < MAX_OBST; i++) {
          ob.copy(geo.boundingBox!);
          if (im.isInstancedMesh) {
            im.getMatrixAt(i, obm);
            ob.applyMatrix4(obm);
          }
          ob.applyMatrix4(o.matrixWorld);
          // flat things (light pools, rings) and degenerate / hidden instances never block
          if (ob.max.y - ob.min.y < 2 || ob.max.x - ob.min.x < 0.5 || ob.max.x - ob.min.x > 400) continue;
          const k = nObst++ * 6;
          obst[k] = ob.min.x;
          obst[k + 1] = ob.min.y;
          obst[k + 2] = ob.min.z;
          obst[k + 3] = ob.max.x;
          obst[k + 4] = ob.max.y;
          obst[k + 5] = ob.max.z;
        }
      });
    }
  };
  const freshObstacles = () => {
    const now = performance.now();
    if (now - obstAt > 250) {
      obstAt = now;
      rebuildObstacles();
    }
  };
  cam.blocked = (ex, ey, ez) => {
    freshObstacles();
    for (let i = 0; i < nObst; i++) {
      const k = i * 6;
      // clearance grows with the building
      const mg = MARGIN + 0.8 * Math.max(obst[k + 3] - obst[k], obst[k + 4] - obst[k + 1], obst[k + 5] - obst[k + 2]);
      if (ex > obst[k] - mg && ex < obst[k + 3] + mg && ey > obst[k + 1] - mg && ey < obst[k + 4] + mg && ez > obst[k + 2] - mg && ez < obst[k + 5] + mg)
        return true;
    }
    return false;
  };
  // framing floor: a building at the focus may take at most ~half the view height (no white wall up close)
  cam.minDistAt = (x, z) => {
    freshObstacles();
    let d = 0;
    for (let i = 0; i < nObst; i++) {
      const k = i * 6;
      if (x > obst[k] - 10 && x < obst[k + 3] + 10 && z > obst[k + 2] - 10 && z < obst[k + 5] + 10)
        d = Math.max(d, 5 * Math.max(obst[k + 3] - obst[k], obst[k + 4] - obst[k + 1], obst[k + 5] - obst[k + 2]));
    }
    return d;
  };

  // ---------- loop ----------
  const frameCbs: ((dt: number, t: number) => void)[] = [];
  const drawnCbs: ((t: number, full: boolean) => void)[] = [];
  const camCbs: ((s: HoloCameraState) => void)[] = [];
  const sub = <T,>(arr: T[], cb: T) => {
    arr.push(cb);
    return () => {
      const i = arr.indexOf(cb);
      if (i >= 0) arr.splice(i, 1);
    };
  };
  const camState: HoloCameraState = { zoom: 1, metresPerPx: 1, heading: 0, tilt: 0, target: { x: 0, y: 0, z: 0 }, settled: true };
  const stats = { frames: 0, drawCalls: 0, triangles: 0, totalMs: 0 };
  let raf = 0;
  let running = false;
  let dirty = true;
  /** C-6: the host holds the map while the boot / home screen cover it (one warm-up frame compiles the shaders) */
  let paused = false;
  let hostAnimating = false;
  let animCount = 0;
  let revealing = false;
  let last = 0;
  let lastDraw = 0;
  let lastMove = 0;
  let settledSent = true;
  let miniT = 0;
  const t0 = performance.now();
  const keys = new Set<string>();

  const emitCamera = (settled: boolean) => {
    camState.zoom = home.dist / cam.cur.dist;
    camState.metresPerPx = cam.metresPerPx();
    camState.heading = ((cam.cur.heading % 360) + 360) % 360;
    camState.tilt = cam.tilt01();
    camState.target.x = cam.cur.x;
    camState.target.z = cam.cur.z;
    camState.settled = settled;
    for (let i = 0; i < camCbs.length; i++) camCbs[i](camState);
  };

  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const applyKeys = (dt: number) => {
    if (!keys.size || cam.locked) return false;
    const sp = cam.cur.dist * 0.9 * dt;
    let dx = 0;
    let dz = 0;
    if (keys.has("ArrowLeft") || keys.has("a")) dx -= sp;
    if (keys.has("ArrowRight") || keys.has("d")) dx += sp;
    if (keys.has("ArrowUp") || keys.has("w")) dz -= sp;
    if (keys.has("ArrowDown") || keys.has("s")) dz += sp;
    if (dx || dz) {
      const hd = THREE.MathUtils.degToRad(cam.cur.heading);
      const c = Math.cos(hd);
      const s = Math.sin(hd);
      cam.panBy(dx * c + dz * s, -dx * s + dz * c);
    }
    if (keys.has("+") || keys.has("=")) cam.zoomAt(W / 2, H / 2, Math.exp(-1.6 * dt));
    if (keys.has("-") || keys.has("_")) cam.zoomAt(W / 2, H / 2, Math.exp(1.6 * dt));
    if (keys.has("q")) cam.goal.heading -= 60 * dt;
    if (keys.has("e")) cam.goal.heading += 60 * dt;
    return true;
  };

  const frame = (now: number) => {
    if (paused && stats.frames > 0) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const keyMove = applyKeys(dt);
    // cursor light: eased strength, radius grows with distance; off in a room view / while flying
    const curTo = cam.locked || cam.flying ? 0 : hoverCur.to;
    const curMoving = Math.abs(curTo - hoverCur.on) > 0.002;
    hoverCur.on = curMoving ? hoverCur.on + (curTo - hoverCur.on) * (1 - Math.exp(-6 * dt)) : curTo;
    shared.uCursor.value.set(hoverCur.x, hoverCur.z, Math.max(30, cam.cur.dist * 0.16), hoverCur.on);
    const moving = cam.update(dt) || keyMove || curMoving;
    // descent mode: through the cloud base -> the normal mapping returns (the glide carries on to home zoom)
    if (descent && cam.cam.position.y < descentAbove) endDescent(true);
    const t = (now - t0) / 1000;
    for (let i = 0; i < frameCbs.length; i++) frameCbs[i](dt, t);
    // ---- kinetic: screen-space camera velocity -> strength + direction (smoothed, clamped dt) ----
    if (kineticPass && dt > 0) {
      const mpp = cam.metresPerPx();
      const dx = (cam.cur.x - kin.px) / dt;
      const dz = (cam.cur.z - kin.pz) / dt;
      const dl = (Math.log(cam.cur.dist) - kin.pl) / dt;
      const hd = THREE.MathUtils.degToRad(cam.cur.heading);
      // content moves opposite to the camera; uv y points north on screen
      const sx = -(dx * Math.cos(hd) - dz * Math.sin(hd));
      const sy = dx * Math.sin(hd) + dz * Math.cos(hd);
      const speed = Math.hypot(sx, sy) / Math.max(1e-3, mpp); // css px / s
      if (speed > 30) {
        kin.dirX = sx;
        kin.dirY = sy;
      }
      // a jump of more than half a screen in one frame is a teleport (setState ms 0, loop restart): no smear
      const teleport = speed * dt > W * 0.5 || Math.abs(dl * dt) > 0.4;
      const target = teleport ? kin.v : Math.min(1, Math.max(0, (speed - 150) / 2400)) + Math.min(0.8, Math.abs(dl) * 0.35);
      const rate = target > kin.v ? 10 : 5;
      kin.v += (Math.min(1, target) - kin.v) * (1 - Math.exp(-rate * dt));
      kin.radial += (Math.max(-1, Math.min(1, -dl * 0.8)) - kin.radial) * (1 - Math.exp(-8 * dt));
      kin.k = Math.max(kin.v * 0.75, kin.pulse);
      if (kin.k < 0.001) kin.k = 0;
    }
    kin.px = cam.cur.x;
    kin.pz = cam.cur.z;
    kin.pl = Math.log(cam.cur.dist);
    const full = dirty || moving || hostAnimating || revealing || kin.k > 0;
    const amb = cfg.ambientFps > 0 && now - lastDraw >= 1000 / cfg.ambientFps - 2;
    if (moving) {
      lastMove = now;
      settledSent = false;
    }
    if (!full && !amb) {
      if (!settledSent && now - lastMove > 140) {
        settledSent = true;
        emitCamera(true);
        drawMinimap();
      }
      if (cfg.ambientFps === 0 && settledSent) {
        cancelAnimationFrame(raf);
        running = false;
      }
      return;
    }
    // uniforms
    shared.uTime.value = t;
    if (kineticPass) {
      kineticPass.enabled = kin.k > 0;
      const u = kineticPass.uniforms;
      u.uKinetic.value = kin.k;
      u.uDir.value.set(kin.dirX, kin.dirY);
      u.uRadial.value = Math.max(-1, Math.min(1, kin.radial + kin.prad));
      u.uTime.value = t;
      u.uAspect.value = W / H;
    }
    shared.uFocus.value.copy(cam.target);
    shared.uViewR.value = cam.viewRadius();
    shared.uRoadGain.value = 0.42 + 0.58 * sstep(Math.log(300), Math.log(2600), Math.log(cam.cur.dist));
    if (bloom) {
      // bloom fades with distance and drops to ~30% while flying (no sun-blob when passing over the hub)
      flyW += ((cam.flying ? 1 : 0) - flyW) * (1 - Math.exp(-(cam.flying ? 9 : 3) * dt));
      const far = sstep(Math.log(160), Math.log(1400), Math.log(cam.cur.dist));
      bloom.strength = (0.22 + 0.48 * far) * (1 - 0.7 * flyW);
      bloom.radius = 0.3 + 0.2 * far;
      bloom.threshold = 0.32 - 0.14 * far;
      // D-1: by day the white maquette must never bloom (no white blow-out): threshold above the cream, less glow
      const day = shared.uDayLight.value.x;
      if (day > 0) {
        bloom.strength *= 1 - 0.75 * day;
        bloom.threshold += 0.72 * day;
      }
    }
    roadMat.uniforms.uWidthScale.value = 0.38 + 0.62 * sstep(Math.log(200), Math.log(1400), Math.log(cam.cur.dist));
    terrainMat.uniforms.uDetail.value = 1 - sstep(Math.log(450), Math.log(1500), Math.log(cam.cur.dist));
    city?.setDetail(1 - sstep(Math.log(900), Math.log(2600), Math.log(cam.cur.dist)));
    shared.uFogNear.value = cam.cur.dist * 1.1;
    shared.uFogFar.value = cam.cur.dist * 3.2 + 800;
    renderer.info.reset();
    const r0 = performance.now();
    if (stats.frames === 0) performance.mark("holo:first-render-start");
    outPass?.tick(t);
    if (presenter) {
      // H-TV: the map renders as always, into a target; the home TV draws it on its screen
      let tex: THREE.Texture;
      if (composer) {
        composer.renderToScreen = false;
        composer.render(dt);
        tex = composer.readBuffer.texture;
      } else {
        const pr = renderer.getPixelRatio();
        const tw = Math.max(1, Math.round(W * pr));
        const th = Math.max(1, Math.round(H * pr));
        if (!presentRT) {
          presentRT = new THREE.WebGLRenderTarget(tw, th, { type: THREE.HalfFloatType });
          // render targets hold linear colour (three encodes only on the canvas): the presenter applies the sRGB transfer
          presentRT.texture.userData.linear = true;
        } else if (presentRT.width !== tw || presentRT.height !== th) presentRT.setSize(tw, th);
        renderer.setRenderTarget(presentRT);
        renderer.render(scene, cam.cam);
        renderer.setRenderTarget(null);
        tex = presentRT.texture;
      }
      presenter(renderer, tex, dt, t);
    } else if (composer) {
      composer.renderToScreen = true;
      composer.render(dt);
    } else renderer.render(scene, cam.cam);
    stats.totalMs += performance.now() - r0;
    if (stats.frames === 0) performance.mark("holo:first-frame");
    stats.frames++;
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    lastDraw = now;
    dirty = false;
    for (let i = 0; i < drawnCbs.length; i++) drawnCbs[i](now, full);
    if (moving) {
      emitCamera(false);
      if (mini && now - miniT > 90) {
        miniT = now;
        drawMinimap();
      }
    }
  };
  const requestRender = () => {
    dirty = true;
    settledSent = false;
    lastMove = performance.now();
    if (!running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  // ---------- input ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchLen = 0;
  const pinchAnchor = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const rel = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const mid = () => {
    let x = 0;
    let y = 0;
    for (const p of pointers.values()) {
      x += p.x;
      y += p.y;
    }
    return { x: x / pointers.size, y: y / pointers.size };
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  // ---------- descent mode (after the home's district dive: the map starts above the clouds) ----------
  // wheel-DOWN / swipe-UP carry the camera down through the cloud layer toward the home view (centred, like scrolling
  // a page); below `descentAbove` (or on drag / pinch / + - / double-click / a flight) the normal mapping returns.
  let descent = false;
  let descentAbove = 1500;
  const descentCbs: ((on: boolean) => void)[] = [];
  /** wheel momentum right after an automatic end is swallowed (so it does not zoom straight back out) */
  let swallow = false;
  let swallowEnd = 0;
  let lastWheel = 0;
  /** touch: the last y of the one-finger swipe while descending (NaN = not swiping) */
  const swipe = { id: -1, x0: 0, y: 0 };
  const setDescentOn = (on: boolean) => {
    if (descent === on) return;
    descent = on;
    if (!on) swipe.id = -1;
    for (const cb of descentCbs.slice()) cb(on);
  };
  const endDescent = (auto: boolean) => {
    if (!descent) return;
    setDescentOn(false);
    if (auto) {
      // finish the glide to the home view; swallow the wheel's momentum tail
      cam.goal.x = home.x;
      cam.goal.z = home.z;
      cam.goal.dist = home.dist;
      swallow = true;
      swallowEnd = performance.now() + 1500;
      requestRender();
    }
  };
  /** dy > 0 descends (wheel units: ~100 per notch), dy < 0 climbs back up */
  const descendBy = (dy: number) => {
    cam.cancelFlight();
    cam.vx = cam.vz = 0;
    const from = cam.goal.dist;
    const f = Math.exp(-Math.max(-0.35, Math.min(0.35, dy * 0.0009)));
    const to = Math.min(MAX_DIST, Math.max(home.dist, from * f));
    const lf = Math.log(from);
    const lh = Math.log(home.dist);
    const k = lf - lh > 1e-3 ? Math.min(1, Math.max(0, (lf - Math.log(to)) / (lf - lh))) : 1;
    cam.goal.x += (home.x - cam.goal.x) * k;
    cam.goal.z += (home.z - cam.goal.z) * k;
    cam.goal.dist = to;
    requestRender();
  };
  const onDown = (e: PointerEvent) => {
    if (cam.locked || e.button > 0) return;
    const p = rel(e);
    if (descent) {
      // a mouse / pen drag (onMove, past a few px: a click stays a click) or a second finger (pinch) ends descent
      // mode; one finger swipes the descent
      if (pointers.size === 0) {
        swipe.id = e.pointerId;
        swipe.x0 = p.x;
        swipe.y = p.y;
      } else endDescent(false);
    }
    pointers.set(e.pointerId, p);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    cam.releaseTilt();
    if (pointers.size === 1) cam.dragStart(p.x, p.y, performance.now());
    else if (pointers.size === 2) {
      cam.dragEnd(performance.now());
      cam.vx = cam.vz = 0;
      pinchLen = spread();
      const m = mid();
      cam.groundAt(m.x, m.y, cam.cur, pinchAnchor);
    }
    requestRender();
  };
  // C-2 hover parallax + cursor light (mouse only, not with reduced motion)
  const hoverCur = { x: 0, z: 0, on: 0, to: 0 };
  const onHover = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || reduced) return;
    const p = rel(e);
    cam.par.on = true;
    cam.par.tx = Math.max(-1, Math.min(1, (p.x / W) * 2 - 1));
    cam.par.ty = Math.max(-1, Math.min(1, (p.y / H) * 2 - 1));
    if (cam.groundAt(p.x, p.y, cam.cur, tmpP)) {
      hoverCur.x = tmpP.x;
      hoverCur.z = tmpP.z;
      hoverCur.to = pointers.size ? 0 : 1;
    } else hoverCur.to = 0;
    requestRender();
  };
  const onHoverLeave = () => {
    cam.par.tx = cam.par.ty = 0;
    hoverCur.to = 0;
    requestRender();
  };
  const onMove = (e: PointerEvent) => {
    onHover(e);
    if (!pointers.has(e.pointerId)) return;
    const p = rel(e);
    pointers.set(e.pointerId, p);
    if (descent && pointers.size === 1 && swipe.id === e.pointerId) {
      if (e.pointerType !== "touch") {
        if (Math.hypot(p.x - swipe.x0, p.y - swipe.y) > 6) {
          endDescent(false);
          cam.dragStart(p.x, p.y, performance.now());
        }
        return;
      }
      // touch: mostly sideways = a pan (descent ends); up / down = descend / climb (finger up = down through the clouds)
      const dx = p.x - swipe.x0;
      const dy = swipe.y - p.y;
      if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        endDescent(false);
        cam.dragStart(p.x, p.y, performance.now());
        return;
      }
      swipe.x0 += (p.x - swipe.x0) * 0.2; // slow drift so a long vertical swipe does not read as sideways
      swipe.y = p.y;
      descendBy(dy * 2.4);
      return;
    }
    if (pointers.size === 1) cam.dragMove(p.x, p.y, performance.now());
    else if (pointers.size === 2) {
      const len = spread();
      if (pinchLen > 0 && len > 0) {
        cam.cur.dist = Math.min(MAX_DIST, Math.max(MIN_DIST, (cam.cur.dist * pinchLen) / len));
        pinchLen = len;
      }
      const m = mid();
      if (cam.groundAt(m.x, m.y, cam.cur, tmpP)) {
        cam.cur.x += pinchAnchor.x - tmpP.x;
        cam.cur.z += pinchAnchor.z - tmpP.z;
      }
      cam.clampState(cam.cur);
      Object.assign(cam.goal, cam.cur);
    }
    requestRender();
  };
  const onUp = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) cam.dragEnd(performance.now());
    else if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      cam.dragStart(p.x, p.y, performance.now());
    }
    requestRender();
  };
  // Kevin: double-click / double-tap zooms in ONE step (same as "+") toward that point. A brand click opens its room
  // (the camera locks), so the second click / the dblclick of a brand is ignored by the lock.
  const ZOOM_STEP = 0.62;
  let lastStep = 0;
  const zoomStepAt = (x: number, y: number) => {
    // touch browsers may fire both our double-tap and a native dblclick: one step only
    const now = performance.now();
    if (cam.locked || now - lastStep < 450) return;
    lastStep = now;
    endDescent(false);
    cam.zoomAt(x, y, ZOOM_STEP);
    requestRender();
  };
  const onDbl = (e: MouseEvent) => {
    const p = rel(e as unknown as PointerEvent);
    zoomStepAt(p.x, p.y);
  };
  const tap = { t: 0, x: 0, y: 0, dx: 0, dy: 0, id: -1 };
  const onTapDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    tap.dx = e.clientX;
    tap.dy = e.clientY;
    tap.id = e.pointerId;
  };
  const onTapUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse" || e.pointerId !== tap.id || pointers.size > 0) return;
    if (Math.hypot(e.clientX - tap.dx, e.clientY - tap.dy) > 10) return; // a drag, not a tap
    const now = performance.now();
    if (now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 36) {
      tap.t = 0;
      const p = rel(e);
      zoomStepAt(p.x, p.y);
      return;
    }
    tap.t = now;
    tap.x = e.clientX;
    tap.y = e.clientY;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (cam.locked) return;
    let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const now = performance.now();
    if (swallow) {
      if (now - lastWheel < 260 && now < swallowEnd) {
        lastWheel = now;
        return;
      }
      swallow = false;
    }
    lastWheel = now;
    if (descent) {
      if (!e.ctrlKey) return descendBy(-dy); // same direction as the normal map zoom: wheel-UP goes down / in (the inverted mapping felt reversed)
      endDescent(false); // trackpad pinch = a pinch
    }
    if (e.ctrlKey) dy *= 4; // trackpad pinch
    const f = Math.exp(Math.max(-0.7, Math.min(0.7, dy * 0.0016)));
    const p = rel(e);
    cam.zoomAt(p.x, p.y, f);
    requestRender();
  };
  const isTyping = () => {
    const a = document.activeElement as HTMLElement | null;
    return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
  };
  const KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "a", "d", "w", "s", "+", "=", "-", "_", "q", "e"]);
  const onKey = (e: KeyboardEvent) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!KEYS.has(k) || isTyping() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.type === "keydown") {
      if (cam.locked) return;
      if (k === "+" || k === "=" || k === "-" || k === "_") endDescent(false);
      keys.add(k);
      if (k.startsWith("Arrow")) e.preventDefault();
      requestRender();
    } else keys.delete(k);
  };
  const onBlur = () => keys.clear();
  const onVis = () => {
    if (!document.hidden) {
      last = performance.now();
      requestRender();
    }
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    running = false;
  };
  const onRestored = () => requestRender();
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onHoverLeave);
  canvas.addEventListener("dblclick", onDbl);
  canvas.addEventListener("pointerdown", onTapDown);
  canvas.addEventListener("pointerup", onTapUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onVis);

  // ---------- API ----------
  /** grid cell -> world; a cell holding a live room maps to that brand's plot on the category ring (C-2 layout) */
  const cellToWorld = (x: number, y: number): P3 => {
    const r = rooms.find((q) => q.x === x && q.y === y);
    const p = r ? brandLayout(rooms, CELL).get(r.slug) : null;
    return p ? { x: p.x, y: 0, z: p.z } : { x: (x - 0.5) * CELL, y: 0, z: (y - 0.5) * CELL };
  };
  let pulseTl: gsap.core.Timeline | null = null;
  /** GSAP-timed kinetic pulse (0 -> strength -> 0) for transitions; radial > 0 = fly-in, < 0 = pull-out */
  const kineticPulse = (strength = 1, duration = 0.9, radial = 0.6) => {
    if (!kineticPass) return;
    holoSound.play("glitch", { gain: 0.5 + 0.5 * Math.min(1, strength) }); // C-7: a quiet glitch burst on every RGB pulse
    pulseTl?.kill();
    requestRender();
    pulseTl = gsap
      .timeline({ onComplete: () => void (pulseTl = null) })
      .to(kin, { pulse: strength, prad: radial, duration: duration * 0.28, ease: "power2.out" }, 0)
      .to(kin, { pulse: 0, prad: 0, duration: duration * 0.72, ease: "power3.out" }, duration * 0.28);
  };
  const flyTo = (target: P3, o: { distance?: number; tilt?: number; ms?: number } = {}) => {
    endDescent(false);
    const fms = reduced ? 0 : o.ms ?? 1400;
    if (fms >= 500) {
      const inward = (o.distance ?? cam.cur.dist) < cam.cur.dist * 0.8;
      const outward = (o.distance ?? cam.cur.dist) > cam.cur.dist * 1.25;
      kineticPulse(0.85, Math.min(1.1, Math.max(0.8, fms / 1000)), inward ? 0.7 : outward ? -0.6 : 0.2);
    }
    const ms = reduced ? 0 : o.ms ?? 1400;
    requestRender();
    return cam.flyTo(target.x, target.z, o.distance, o.tilt, ms).finally(requestRender);
  };
  let revealTween: gsap.core.Timeline | null = null;
  /** entry tile assembly. instant (= fromHome): keep the camera at home and only bring the tiles up (CRT match-cut, ~0.5 s) */
  const reveal = (o: { instant?: boolean; fromHome?: boolean; ms?: number } = {}) => {
    // a deep link (/p/<slug>) starts fully built at the room: never collapse the city / zoom out after that
    if (opts.startAt && shared.uReveal.value >= 1) {
      performance.mark("holo:revealed");
      return Promise.resolve();
    }
    revealTween?.kill();
    if ((o.instant || o.fromHome) && !reduced) {
      revealing = true;
      requestRender();
      shared.uReveal.value = Math.max(shared.uReveal.value, 0.6); // fillers at home stand; brands build + signs flicker on
      return new Promise<void>((resolve) => {
        revealTween = gsap.timeline({
          onComplete: () => {
            performance.mark("holo:revealed");
            revealing = false;
            revealTween = null;
            requestRender();
            resolve();
          },
        }).to(shared.uReveal, { value: 1, duration: (o.ms ?? 500) / 1000, ease: "power2.out" }, 0);
      });
    }
    if (reduced) {
      performance.mark("holo:revealed");
      shared.uReveal.value = 1;
      requestRender();
      return Promise.resolve();
    }
    revealing = true;
    kineticPulse(1, 1.0, 0.8);
    requestRender();
    shared.uReveal.value = 0;
    const startDist = cam.cur.dist;
    cam.cur.dist = cam.goal.dist = Math.min(3600, Math.max(startDist * 2.6, 2600));
    return new Promise<void>((resolve) => {
      revealTween = gsap
        .timeline({
          onComplete: () => {
            performance.mark("holo:revealed");
            revealing = false;
            revealTween = null;
            requestRender();
            resolve();
          },
        })
        .to(shared.uReveal, { value: 1, duration: 3.8, ease: "power1.inOut" }, 0)
        .to(cam.goal, { dist: startDist, duration: 3.4, ease: "expo.inOut" }, 0.5);
    });
  };
  if (opts.startAt) {
    performance.mark("holo:revealed");
    shared.uReveal.value = 1;
    cam.cur.x = cam.goal.x = opts.startAt.x;
    cam.cur.z = cam.goal.z = opts.startAt.z;
    cam.cur.dist = cam.goal.dist = 420;
    // a share link looks down more steeply (~32 deg from vertical): the neighbours in front never hide the
    // room's facade, so the room reads (and clicks) whole; the first drag / wheel releases the tilt
    cam.tiltOverride = THREE.MathUtils.degToRad(32);
    cam.tiltW = 1;
  }

  const setTier = (t: Tier) => {
    tier = t;
    cfg = TIER_CFG[t];
    roadMat.uniforms.uSweep.value = cfg.sweep;
    city?.setTier(t);
    traffic?.setTier(t);
    setupPost();
    setSize(W, H);
  };

  const v3 = new THREE.Vector3();
  const v2 = new THREE.Vector2();
  const map: HoloMapExtra = {
    THREE,
    renderer,
    scene,
    camera: () => cam.cam,
    layer,
    requestRender,
    // counter semantics: every setAnimating(true) needs a matching setAnimating(false)
    setAnimating: (on) => {
      animCount = Math.max(0, animCount + (on ? 1 : -1));
      hostAnimating = animCount > 0;
      requestRender();
    },
    onFrame: (cb) => sub(frameCbs, cb),
    onDrawn: (cb) => sub(drawnCbs, cb),
    timeUniform: shared.uTime,
    cellToWorld,
    cellSize: CELL,
    groundY: () => 0,
    camera3: {
      flyTo,
      getState: () => ({ ...cam.cur, tilt: cam.tiltW > 0.5 ? cam.tilt01() : undefined }),
      setState: (s, o) => {
        const st = s as (Partial<CamState> & { tilt?: number }) | null;
        if (!st || typeof st.x !== "number" || typeof st.z !== "number") return Promise.resolve();
        if (typeof st.heading === "number") cam.goal.heading = st.heading;
        return flyTo({ x: st.x, y: 0, z: st.z }, { distance: st.dist, tilt: st.tilt, ms: o?.ms ?? 900 });
      },
      setInputLocked: (l) => {
        cam.locked = l;
        if (l) {
          pointers.clear();
          cam.dragEnd(performance.now());
          cam.vx = cam.vz = 0;
          keys.clear();
        }
      },
    },
    onCamera: (cb) => sub(camCbs, cb),
    reveal,
    zoomBy: (steps) => {
      endDescent(false);
      cam.zoomAt(W / 2, H / 2, Math.pow(0.62, steps));
      requestRender();
    },
    kineticPulse,
    setPaused: (on) => {
      if (paused === on) return;
      paused = on;
      if (!on) {
        last = performance.now();
        requestRender();
      }
    },
    setPresenter: (fn) => {
      presenter = fn;
      if (!fn && presentRT) {
        presentRT.dispose();
        presentRT = null;
      }
      requestRender();
    },
    setGrain: (on) => {
      grainOn = on;
      outPass?.setAmount(on ? GRAIN_AMOUNT : 0);
      markGlGrain(on && !!outPass);
      requestRender();
    },
    aimCamera: (x, z, dist, heading, instant) => {
      cam.cancelFlight();
      cam.vx = cam.vz = 0;
      cam.goal.x = x;
      cam.goal.z = z;
      cam.goal.dist = dist;
      cam.goal.heading = heading;
      if (instant) {
        cam.cur.x = x;
        cam.cur.z = z;
        cam.cur.dist = dist;
        cam.cur.heading = heading;
        cam.apply(cam.cam, cam.cur);
      }
      requestRender();
    },
    setDescent: (on, above) => {
      if (above !== undefined) descentAbove = above;
      if (!on) return endDescent(false);
      if (cam.locked) return;
      cam.apply(cam.cam, cam.cur);
      if (cam.cam.position.y > descentAbove) setDescentOn(true);
      requestRender();
    },
    onDescent: (cb) => sub(descentCbs, cb),
    home: () => void flyTo({ x: home.x, y: 0, z: home.z }, { distance: home.dist, ms: 1200 }),
    minimap,
    setSize,
    setTier,
    stats,
    dispose: () => {
      cancelAnimationFrame(raf);
      running = false;
      revealTween?.kill();
      pulseTl?.kill();
      cam.cancelFlight();
      gsap.killTweensOf(cam);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onHoverLeave);
      canvas.removeEventListener("dblclick", onDbl);
      canvas.removeEventListener("pointerdown", onTapDown);
      canvas.removeEventListener("pointerup", onTapUp);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
      frameCbs.length = drawnCbs.length = camCbs.length = 0;
      terrain.geometry.dispose();
      terrainMat.dispose();
      roads.geometry.dispose();
      roadMat.dispose();
      dataTex.dispose();
      slab.dispose();
      disposed = true;
      city?.dispose();
      traffic?.dispose();
      composer?.dispose();
      presentRT?.dispose();
      markGlGrain(false);
      renderer.dispose();
    },
    // extras
    shared,
    holoCommonGlsl: HOLO_COMMON,
    pickGround: (sx, sy) => (cam.groundAt(sx, sy, cam.cur, v3) ? { x: v3.x, y: 0, z: v3.z } : null),
    setRaycaster: (rc, sx, sy) => {
      v2.set((sx / W) * 2 - 1, -(sy / H) * 2 + 1);
      rc.setFromCamera(v2, cam.cam);
    },
    worldToScreen: (p, out) => {
      v3.set(p.x, p.y, p.z).project(cam.cam);
      out.x = (v3.x * 0.5 + 0.5) * W;
      out.y = (-v3.y * 0.5 + 0.5) * H;
      out.z = v3.z;
      return out;
    },
    setRooms: (r) => {
      rooms = r;
      city?.setRooms(plotsOf(r));
      applySectors(r);
      requestRender();
      frameHome();
      drawMinimap();
    },
    setGroundReflection: (tex, matrix, strength) => {
      const u = terrainMat.uniforms;
      u.uReflectTex.value = tex;
      if (matrix) (u.uReflectMatrix.value as THREE.Matrix4).copy(matrix);
      u.uWet.value = tex ? Math.max(0, strength) : 0;
      requestRender();
    },
    terrain,
    addPostPass: (p) => {
      extraPasses.push(p);
      setupPost();
      setSize(W, H);
      return () => {
        const i = extraPasses.indexOf(p);
        if (i < 0) return;
        extraPasses.splice(i, 1);
        if (!disposed) {
          setupPost();
          setSize(W, H);
        }
      };
    },
    setFilter: (slugs) => {
      filter = slugs ? new Set(slugs) : null;
      drawMinimap();
    },
    district,
  };

  setupPost();
  setSize(W, H);
  frameHome();
  if (!opts.startAt) {
    cam.cur.x = cam.goal.x = home.x;
    cam.cur.z = cam.goal.z = home.z;
    cam.cur.dist = cam.goal.dist = home.dist;
  }
  cam.update(0);
  emitCamera(true);
  return map;
}
