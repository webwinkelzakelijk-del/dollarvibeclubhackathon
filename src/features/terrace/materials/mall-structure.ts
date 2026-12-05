import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { emitOf, KIND, Parts, type Emit, type PBR } from "@/features/city3d/parts";
import { TERRACE } from "@/lib/terraces";
import { getMallMaterials, type MallMaterials, type MallQuality } from "./library";
import { boxUV } from "./uv";

/**
 * T-7 — moves the terrace mall STRUCTURE (T-1's buildTerraces) off the vertex-coloured city material onto
 * the realistic material library, and dresses the exterior, without touching the layout code:
 *
 *   const p = new MallParts();            // instead of new Parts()  (still a Parts: every helper works)
 *   ... unchanged p.box / p.geo calls ...
 *   group.add(p.surfaces(quality, uniforms));   // one merged, world-UV mesh per material + exterior dressing
 *   const mesh = new THREE.Mesh(p.build(), cityMat);   // what is left: emissive strips, props, accents
 *
 * Routing is by T-1's palette colour (+ PBR preset + the piece's box), so a new structure colour = one ROUTE
 * entry. Anything emissive (LED strips, downlights, lit lift shafts) or unlisted stays on the city material.
 *
 * Exterior (flagship look, visuals only, all flush on existing faces): the thick masses whose faces form the
 * mall's outer walls (at TERRACE.front) get warm travertine panels with proud pilasters carrying warm LED lines
 * (teal on the corners), glazed storey bands (most lit warm at night), a gold cornice line under each slab
 * band, warm uplights + light washes at the base; every slab band gets a warm glowing bottom lip; the roof cap
 * a gold cornice; the walkway front edges an extra row of warm light pools.
 */
export type MallSurface = "floorStone" | "floorGranite" | "floorWood" | "wallCladding" | "concreteColumn" | "steelPainted" | "stepGrooved" | "metalBrushed" | "facadeStone";

type Router = (pbr: PBR, box: THREE.Box3) => MallSurface | null;

const F = TERRACE.front;
const EPS = 1e-3;
const size = new THREE.Vector3();
/** a thick mass reaching the mall's outer front extent = an exterior wall */
const outerMass = (b: THREE.Box3) => {
  b.getSize(size);
  return Math.min(size.x, size.z) > 0.2 && size.y > 0.4 && (b.max.x >= F - EPS || b.max.z >= F - EPS);
};

/** the thin dark cap over the top store row (closed tops) */
const isRoofCap = (b: THREE.Box3) => b.max.y - b.min.y < 0.2 && b.min.y > 1 && b.max.x - b.min.x > 0.5 && b.max.z - b.min.z > 0.5;

/** colour (lower-case hex) -> surface; a function picks by PBR / box when one colour has two roles */
export const ROUTE: Record<string, MallSurface | Router> = {
  "#40464e": "floorStone", // WALK: walkway tops
  "#8d949c": "floorGranite", // plaza dais
  // CHARCOAL: the masses behind the store rows; the ones forming the outer walls get the exterior stone
  "#23272e": (_pbr, b) => (outerMass(b) ? "facadeStone" : "wallCladding"),
  "#2c3138": "wallCladding", // BASE: the mall footing (dark plinth)
  "#1c2027": "wallCladding", // round plinth under the dome
  // SLAB_EDGE: slab bands, bulkheads, roof cap (matte/satin) vs. the lift-core frame (metal)
  // (+ the roof cap over the top store row: light concrete, like the reference's light rooftops)
  "#1a1d22": (pbr, b) => (pbr[1] >= 0.5 || isRoofCap(b) ? "concreteColumn" : "wallCladding"),
  "#d9d4c9": "concreteColumn", // lift car floor / plinth tops
  "#1b1e24": "steelPainted", // DARK: railing posts + rails, bench legs
  "#1d2026": "steelPainted", // stair stringers + handrails
  "#2a2e35": "stepGrooved", // stair treads
  "#3a4352": "metalBrushed", // lift car
  "#b48a63": "floorWood", // plaza bench seats
};

const tmp = new THREE.Color();
const isLit = (e?: Emit) => !!e && e[3] > 0;
const SATIN: PBR = [0.45, 0.2];
const WARM = "#ffd9a0";
const GOLD = "#f2c06b";
const TEAL = "#72c6bd";

type Rect = { x0: number; z0: number; x1: number; z1: number; y: number };
/** one outer face: plane x = F (axis "x", u along z) or z = F (axis "z", u along x) */
type Face = { axis: "x" | "z"; u0: number; u1: number; y0: number; y1: number };

export class MallParts extends Parts {
  private bins = new Map<MallSurface, THREE.BufferGeometry[]>();
  private faces: Face[] = [];
  private bands: THREE.Box3[] = [];
  private caps: THREE.Box3[] = [];
  private walks: Rect[] = [];
  /** pieces routed away from the city material, per surface (for stats / tests) */
  readonly counts: Partial<Record<MallSurface, number>> = {};

  constructor(private route: typeof ROUTE = ROUTE) {
    super();
  }

  override add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pbr: PBR, emit?: Emit): this {
    const hex = "#" + tmp.set(color).getHexString();
    const r = isLit(emit) ? undefined : this.route[hex];
    if (!r) return super.add(geo, color, pbr, emit);
    geo.computeBoundingBox();
    const box = geo.boundingBox!.clone();
    const surface = typeof r === "function" ? r(pbr, box) : r;
    if (!surface) return super.add(geo, color, pbr, emit);
    // remember what the exterior dressing hangs on
    box.getSize(size);
    if (surface === "facadeStone") {
      if (box.max.x >= F - EPS) this.faces.push({ axis: "x", u0: box.min.z, u1: box.max.z, y0: box.min.y, y1: box.max.y });
      else this.faces.push({ axis: "z", u0: box.min.x, u1: box.max.x, y0: box.min.y, y1: box.max.y });
    } else if (hex === "#1a1d22" && pbr[1] < 0.5) {
      if (size.y > TERRACE.slab * 0.8) this.bands.push(box);
      else if (isRoofCap(box)) this.caps.push(box);
    } else if (surface === "floorStone" && size.y < 0.05) {
      this.walks.push({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z, y: box.max.y });
    }
    this.bin(surface, geo);
    return this;
  }

  private bin(surface: MallSurface, geo: THREE.BufferGeometry) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    // treads: grooves run in the walking direction (the tread's short horizontal side)
    let rotateFloor = false;
    if (surface === "stepGrooved") {
      g.computeBoundingBox();
      const s = g.boundingBox!.getSize(new THREE.Vector3());
      rotateFloor = s.x < s.z;
    }
    boxUV(g, { rotateFloor });
    let list = this.bins.get(surface);
    if (!list) this.bins.set(surface, (list = []));
    list.push(g);
    this.counts[surface] = (this.counts[surface] ?? 0) + 1;
  }

  /** box on an outer face: u along the face, d = distance in front of the face plane */
  private faceBox(f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number) {
    const g = f.axis === "x" ? new THREE.BoxGeometry(d1 - d0, y1 - y0, u1 - u0) : new THREE.BoxGeometry(u1 - u0, y1 - y0, d1 - d0);
    const uc = (u0 + u1) / 2,
      yc = (y0 + y1) / 2,
      dc = F + (d0 + d1) / 2;
    if (f.axis === "x") g.translate(dc, yc, uc);
    else g.translate(uc, yc, dc);
    return g;
  }

  /** exterior + night-glow dressing: geometry into the bins / the city material, glow quads returned */
  private dress(): { washes: number[]; pools: [number, number, number][] } {
    const washes: number[] = []; // quads: axis(0 x / 1 z), u, y0, height, width
    const pools: [number, number, number][] = [];
    const ledWarm = emitOf(WARM, KIND.edge, 1.0);
    const ledTeal = emitOf(TEAL, KIND.led, 0.9);
    const gold = emitOf(GOLD, KIND.edge, 1.1);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const f of this.faces) {
      const len = f.u1 - f.u0;
      const h = f.y1 - f.y0;
      if (len < 0.3 || h < 0.4) continue;
      const n = Math.max(1, Math.round(len / 0.62));
      const step = len / n;
      const pil = 0.07;
      // pilasters (stone, proud) with an LED line; corner ones teal
      for (let i = 0; i <= n; i++) {
        const u = Math.min(f.u1 - pil / 2 - 0.01, Math.max(f.u0 + pil / 2 + 0.01, f.u0 + i * step));
        this.bin("facadeStone", this.faceBox(f, u - pil / 2, u + pil / 2, f.y0, f.y1 - 0.03, 0, 0.03));
        const corner = i === 0 || i === n;
        super.add(this.faceBox(f, u - 0.007, u + 0.007, f.y0 + 0.06, f.y1 - 0.06, 0.03, 0.036), corner ? TEAL : "#fff1d6", SATIN, corner ? ledTeal : ledWarm);
        // warm uplight at the foot + its wash up the wall (only where the wall meets the ground)
        if (f.y0 < 0.05) {
          super.add(this.faceBox(f, u - 0.035, u + 0.035, f.y0, f.y0 + 0.025, 0.03, 0.08), "#2a2e35", [0.4, 0.6]);
          super.add(this.faceBox(f, u - 0.025, u + 0.025, f.y0 + 0.025, f.y0 + 0.03, 0.035, 0.075), "#fff1d6", SATIN, emitOf("#ffcf8a", KIND.window, 1.6));
          washes.push(f.axis === "x" ? 0 : 1, u, f.y0, Math.min(1.3, h), 0.46);
        }
      }
      // glazed storey bands between the pilasters (1 unit = one storey), most lit warm at night
      for (let i = 0; i < n; i++) {
        const a = f.u0 + i * step + pil / 2 + 0.06;
        const b = f.u0 + (i + 1) * step - pil / 2 - 0.06;
        if (b - a < 0.12) continue;
        for (let y = f.y0 + 0.32; y + 0.42 <= f.y1 - 0.22; y += 1.0) {
          const lit = rnd() < 0.78;
          const e: Emit | undefined = lit ? emitOf(rnd() < 0.5 ? "#ffcf8a" : "#ffe2b8", KIND.window, 0.55 + rnd() * 0.3) : undefined;
          super.add(this.faceBox(f, a, b, y, y + 0.42, 0, 0.006), "#4f6676", [0.1, 0.5], e);
          // slim brushed transom + sill
          this.bin("metalBrushed", this.faceBox(f, a - 0.01, b + 0.01, y - 0.012, y, 0, 0.012));
          this.bin("metalBrushed", this.faceBox(f, a - 0.01, b + 0.01, y + 0.42, y + 0.432, 0, 0.012));
        }
      }
      // gold cornice line at the top of the wall (under the slab band above)
      super.add(this.faceBox(f, f.u0, f.u1, f.y1 - 0.03, f.y1 - 0.012, 0, 0.02), GOLD, SATIN, gold);
    }
    // slab bands: a warm glowing lip along the bottom of every camera-facing (+x / +z) face
    const lip = emitOf(WARM, KIND.window, 1.5);
    for (const b of this.bands) {
      const y0 = b.min.y,
        y1 = b.min.y + 0.014;
      super.add(boxAt(b.min.x, y0, b.max.z, b.max.x, y1, b.max.z + 0.012), "#fff3d2", SATIN, lip);
      super.add(boxAt(b.max.x, y0, b.min.z, b.max.x + 0.012, y1, b.max.z), "#fff3d2", SATIN, lip);
    }
    // roof cap: lit gold cornice along its top edge
    for (const b of this.caps) {
      const y0 = b.max.y - 0.018,
        y1 = b.max.y;
      super.add(boxAt(b.min.x, y0, b.max.z, b.max.x, y1, b.max.z + 0.014), GOLD, SATIN, gold);
      super.add(boxAt(b.max.x, y0, b.min.z, b.max.x + 0.014, y1, b.max.z), GOLD, SATIN, gold);
    }
    // walkway front edges (+x / +z sides not shared with another plate): a row of warm pools inset 0.32
    const inside = (x: number, z: number, y: number) => this.walks.some((r) => Math.abs(r.y - y) < 0.02 && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    for (const r of this.walks) {
      for (let x = r.x0 + 0.35; x < r.x1 - 0.2; x += 0.6) if (!inside(x, r.z1 + 0.05, r.y)) pools.push([x, r.y + 0.006, r.z1 - 0.32]);
      for (let z = r.z0 + 0.35; z < r.z1 - 0.2; z += 0.6) if (!inside(r.x1 + 0.05, z, r.y)) pools.push([r.x1 - 0.32, r.y + 0.006, z]);
    }
    return { washes, pools };
  }

  /**
   * One merged mesh per surface on the shared library materials (cast + receive shadows), plus the exterior
   * dressing (wall washes + walkway pools as two additive meshes driven by `uniforms.uNight`).
   * Call BEFORE build(): the dressing's emissive strips go onto the city-material mesh.
   */
  surfaces(quality: MallQuality = "high", uniforms?: { uNight: { value: number } }, materials?: MallMaterials): THREE.Group {
    const M = materials ?? getMallMaterials(null, { quality });
    const group = new THREE.Group();
    group.name = "mall-surfaces";
    const { washes, pools } = this.dress();
    for (const [surface, list] of this.bins) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, M[surface]);
      mesh.name = `mall-${surface}`;
      mesh.castShadow = surface !== "floorStone" && surface !== "floorGranite";
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    this.bins.clear();
    const uNight = (uniforms ?? { uNight: { value: 0 } }).uNight;
    if (washes.length) group.add(washMesh(washes, uNight));
    if (pools.length) group.add(poolMesh(pools, uNight));
    return group;
  }
}

function boxAt(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const g = new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** warm uplight washes: vertical quads 4 cm in front of the outer walls, bright at the foot, fading up */
function washMesh(w: number[], uNight: { value: number }) {
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < w.length; i += 5) {
    const [axis, u, y0, h, wd] = w.slice(i, i + 5);
    const d = F + 0.04;
    const P = (uu: number, yy: number) => (axis === 0 ? [d, yy, uu] : [uu, yy, d]);
    const a = P(u - wd / 2, y0),
      b = P(u + wd / 2, y0),
      c = P(u + wd / 2, y0 + h),
      e = P(u - wd / 2, y0 + h);
    pos.push(...a, ...b, ...c, ...a, ...c, ...e);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { uNight },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; varying vec2 vUv;
      void main(){
        float across = 1.0 - pow(abs(vUv.x - 0.5) * 2.0, 2.0);
        float up = pow(1.0 - vUv.y, 2.2);
        float a = across * up * mix(0.0, 0.55, uNight);
        gl_FragColor = vec4(vec3(1.0, 0.76, 0.46) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "mall-wall-washes";
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

/** extra warm light pools along the walkway front edges (one instanced additive quad) */
function poolMesh(pts: [number, number, number][], uNight: { value: number }) {
  const pg = new THREE.PlaneGeometry(0.85, 0.85);
  pg.rotateX(-Math.PI / 2);
  const pm = new THREE.ShaderMaterial({
    uniforms: { uNight },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        a = a * a * mix(0.0, 0.5, uNight);
        gl_FragColor = vec4(vec3(1.0, 0.8, 0.52) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const im = new THREE.InstancedMesh(pg, pm, pts.length);
  const m4 = new THREE.Matrix4();
  pts.forEach(([x, y, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, y, z)));
  im.renderOrder = 2;
  im.name = "mall-edge-pools";
  return im;
}

/** dispose what surfaces() created (geometries + the glow shader materials; library materials are shared) */
export function disposeSurfaces(group: THREE.Object3D) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    if ((m.material as THREE.Material & { isShaderMaterial?: boolean }).isShaderMaterial) (m.material as THREE.Material).dispose();
  });
}

/** the library glass for the structure (railings, lift panes) */
export function mallGlass(quality: MallQuality = "high"): THREE.Material {
  return getMallMaterials(null, { quality }).glass;
}
