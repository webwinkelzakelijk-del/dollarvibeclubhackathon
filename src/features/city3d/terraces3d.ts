import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LiveRoom } from "@/lib/rooms";
import { PLAZA, TERRACE, terraceDome, levelCount, levelFrontEdges, levelPlate, levelX, levelY, levelZ } from "@/lib/terraces";
import type { Ground, Layout } from "./ground";
import type { Kit } from "./kit";
import { kitClone } from "./kitprops";
import { escalatorOpening, escalators, plazaProps, type Escalator, type Prop } from "./terrace-props";
import { emitOf, KIND, Parts, T, type PBR } from "./parts";
// T-7: structure surfaces on the realistic material library (routed by palette colour, see ROUTE there)
import { disposeSurfaces, MallParts, mallGlass } from "@/features/terrace/materials/mall-structure";

/**
 * T-1 — the TERRACE MALL structure, matching Kevin's reference
 * (vibe-tribe-concepts/out/21-kevin-terrace-mall.jpg):
 *   a compact stack of L-shaped terraces stepping up and back toward the far corner. Every level's two
 *   back walls carry the storefronts (T-2), which tuck UNDER the next terrace's thick dark slab (closed
 *   tops); open front edges with low glass railings on dark posts; dark metal staircases in the end bays;
 *   dark walkways; ONLY STORES (no activity zones); Tribe Center (arch, stage + LED wall, benches) on the
 *   ground floor. A thin moat + maglev around it, all under a huge glass dome.
 * One merged mesh on the shared city material + one glass mesh + the kit plaza clone + the dome.
 */
const MATTE: PBR = [0.85, 0];
const SATIN: PBR = [0.45, 0.2];
const METAL: PBR = [0.35, 0.7];
// reference palette: dark charcoal structure and walkways; white only inside the lit shops
const CHARCOAL = "#23272e";
const SLAB_EDGE = "#1a1d22";
const WALK = "#40464e";
const BASE = "#2c3138";
const TEAL = "#72c6bd";
const GOLD = "#f2c06b";

/** compact footprint of the mall (all levels) + the dome around it (contract: terraceDome) */
const footprint = (rooms: Pick<LiveRoom, "x" | "y">[]) => terraceDome(rooms);

/** A Layout (cells) around the terrace mall, so CityLife's boats + maglev and the shadow fit work unchanged. */
export function terraceLayout(rooms: Pick<LiveRoom, "x" | "y">[]): Layout {
  const f = footprint(rooms);
  // land: the mall footprint (x1 + 1 = edge, the cell convention); water: the moat inside the dome
  const land = { x0: f.x0, z0: f.z0, x1: f.x1 - 1, z1: f.z1 - 1 };
  const m = f.R - Math.max(f.x1 - f.cx, f.z1 - f.cz);
  const water = { x0: f.cx - f.R, z0: f.cz - f.R, x1: f.cx + f.R - 1, z1: f.cz + f.R - 1 };
  const o = 0.5;
  const TY = 0.42;
  const loop = [new THREE.Vector3(f.x0 - o, TY, f.z0 - o), new THREE.Vector3(f.x1 + o, TY, f.z0 - o), new THREE.Vector3(f.x1 + o, TY, f.z1 + o), new THREE.Vector3(f.x0 - o, TY, f.z1 + o)];
  // boat lanes in the moat in front of the two open sides
  const lane = Math.min(1.2, m * 0.55);
  const channels = [
    { a: new THREE.Vector3(f.x0, -0.1, f.z1 + lane), b: new THREE.Vector3(f.x1, -0.1, f.z1 + lane) },
    { a: new THREE.Vector3(f.x1 + lane, -0.1, f.z1), b: new THREE.Vector3(f.x1 + lane, -0.1, f.z0) },
  ];
  return { rooms: new Set(), lots: [], parks: [], land, water, lanes: [], loop, channels };
}

type DomeUniforms = { uNight: { value: number }; uTime?: { value: number } };

export function buildTerraces(rooms: Pick<LiveRoom, "x" | "y">[], L: Layout, cityMat: THREE.Material, kit: Kit | null, uniforms?: DomeUniforms, quality: "low" | "medium" | "high" = "high"): Ground {
  const group = new THREE.Group();
  group.name = "terrace-mall";
  const p = new MallParts();
  const glass = new Parts();
  const levels = levelCount(rooms);
  const fp = footprint(rooms);
  const F = TERRACE.front;
  const D = TERRACE.unitDepth;
  const H = TERRACE.levelHeight;
  const warm = emitOf("#ffcf8a", KIND.window, 1.1);
  const disposers: (() => void)[] = [];
  const pools: [number, number, number][] = [];
  const steps: { start: THREE.Vector3; run: THREE.Vector3; phase: number; dir: number }[] = [];
  balustrades.length = 0;

  // ---- dome base: a round plinth, the moat (water disk) and the mall's own compact footing
  const disk = (r: number, y0: number, y1: number, col: string, seg = 96) => p.geo(new THREE.CylinderGeometry(r, r, y1 - y0, seg), T(fp.cx, (y0 + y1) / 2, fp.cz), col, MATTE);
  disk(fp.R + 0.35, -0.75, -0.22, "#1c2027");
  p.box(fp.x0, -0.22, fp.z0, fp.x1, 0, fp.z1, BASE, MATTE);
  // teal light line along the mall's open edges (above the moat)
  for (const [a, b, c, d] of [
    [fp.x0, fp.z1 - 0.012, fp.x1, fp.z1 + 0.012],
    [fp.x1 - 0.012, fp.z0, fp.x1 + 0.012, fp.z1],
  ])
    p.box(a, -0.05, b, c, -0.03, d, TEAL, SATIN, emitOf(TEAL, KIND.edge, 0.9));

  // ---- levels
  for (let Lv = 0; Lv < levels; Lv++) {
    const y = levelY(Lv);
    const X = levelX(Lv),
      Z = levelZ(Lv);
    if (Lv > 0) {
      // solid dark mass BEHIND the store rows of the level below; its faces sit 3 cm behind the store
      // backs (no coplanar faces -> no z-fighting stripes in the shops' top-back corners)
      const Xp = levelX(Lv - 1),
        Zp = levelZ(Lv - 1),
        yb = levelY(Lv - 1);
      p.box(X, 0, Z, F, y - TERRACE.slab, Zp - 0.03, CHARCOAL, MATTE);
      p.box(X, 0, Zp - 0.03, Xp - 0.03, y - TERRACE.slab, F, CHARCOAL, MATTE);
      // dark bulkhead between a tier-1 fascia and the slab underside, 4 cm behind the shopfront line
      // (taller storefronts grow in front of it), so no store is ever open on top
      const b0 = yb + TERRACE.unitHeight + TERRACE.fasciaHeight + 0.012;
      p.box(Xp, b0, Zp + D - 0.06, F - TERRACE.escalatorBay, y - TERRACE.slab, Zp + D - 0.04, SLAB_EDGE, MATTE);
      p.box(Xp + D - 0.06, b0, Zp + D - 0.04, Xp + D - 0.04, y - TERRACE.slab, F, SLAB_EDGE, MATTE);
    }
    const hole = Lv > 0 ? escalatorOpening(Lv - 1) : null;
    for (const r0 of levelPlate(Lv))
      for (const r of hole ? minusHole(r0, hole) : [r0]) {
      // thick dark slab band (overhanging the store row below = its ceiling) + dark walkway on top
      if (Lv > 0) p.box(r.x0, y - TERRACE.slab, r.z0, r.x1, y, r.z1, SLAB_EDGE, SATIN);
      p.box(r.x0, y, r.z0, r.x1, y + 0.012, r.z1, WALK, [0.55, 0.08]);
      }
    // glass railing along the low end of the opening (the escalators below pass under it)
    if (hole) railing(p, glass, hole.x0, hole.z0, hole.x0, hole.z1, y, 0.18);
    // front edges: teal LED strip on the dark slab edge + low glass railing on dark posts
    for (const { a, b } of levelFrontEdges(Lv)) {
      const alongX = a[1] === b[1];
      const [x0, z0, x1, z1] = alongX ? [a[0], a[1], b[0], a[1] + 0.02] : [a[0], a[1], a[0] + 0.02, b[1]];
      p.box(x0, y - TERRACE.slab * 0.55, z0, x1, y - TERRACE.slab * 0.5, z1, TEAL, SATIN, emitOf(TEAL, KIND.led, 0.55));
      railing(p, glass, a[0], a[1], b[0], b[1], y, 0.18);
    }
    // ground floor: railing along its open front edges too (above the moat)
    if (Lv === 0) {
      railing(p, glass, TERRACE.x0, F, F, F, y, 0.18);
      railing(p, glass, F, TERRACE.z0, F, F, y, 0.18);
    }
    // back-wall facade band behind the storefront recesses (face 2.5 cm behind the unit backs): up to the
    // next floor, or on the top level just above the store row (no blank black slabs over the mall)
    const bandTop = Lv < levels - 1 ? y + H : y + TERRACE.ceiling + 0.3;
    p.box(X, y, Z - 0.07, F, bandTop, Z - 0.025, CHARCOAL, MATTE);
    p.box(X - 0.07, y, Z, X - 0.025, bandTop, F, CHARCOAL, MATTE);
    // warm downlights: a lit strip under the front lip of the slab above this store row, and soft light
    // pools on the walkway in front of the stores (additive, stronger at night)
    {
      const yl = y + TERRACE.ceiling - 0.02;
      const zf = Z + TERRACE.overhang;
      const xf = X + TERRACE.overhang;
      p.box(X + D, yl, zf - 0.05, F - TERRACE.escalatorBay, yl + 0.015, zf - 0.02, "#fff3d2", SATIN, emitOf("#ffd9a0", KIND.window, 1.1));
      p.box(xf - 0.05, yl, Z + D, xf - 0.02, yl + 0.015, F - 0.05, "#fff3d2", SATIN, emitOf("#ffd9a0", KIND.window, 1.1));
      for (let u = X + D + 0.3; u < F - TERRACE.escalatorBay; u += 0.55) pools.push([u, y + 0.016, Z + D + 0.42]);
      for (let u = Z + D + 0.3; u < F - TERRACE.endBay; u += 0.55) pools.push([X + D + 0.42, y + 0.016, u]);
    }
    // corner: glass lift core (dark frame, lit shaft, lift car) up to the slab underside
    {
      const f = 0.06;
      const Hc = TERRACE.ceiling;
      for (const [px, pz] of [
        [X + D - f, Z + D - f],
        [X + D - f, Z],
        [X, Z + D - f],
      ])
        p.box(px, y, pz, px + f, y + Hc, pz + f, SLAB_EDGE, METAL);
      p.box(X, y + Hc - 0.12, Z, X + D, y + Hc - 0.005, Z + D, SLAB_EDGE, METAL);
      p.box(X + 0.05, y, Z + 0.05, X + D - 0.05, y + 0.012, Z + D - 0.05, "#d9d4c9", MATTE);
      p.box(X + 0.18, y + 0.06, Z + 0.18, X + D - 0.18, y + Hc - 0.15, Z + 0.24, "#cfd6dc", SATIN, emitOf("#eaf6ff", KIND.window, 0.6));
      p.box(X + 0.18, y + 0.06, Z + 0.245, X + 0.24, y + Hc - 0.15, Z + D - 0.18, "#cfd6dc", SATIN, emitOf("#eaf6ff", KIND.window, 0.6));
      const ly = y + 0.05 + ((Lv * 0.37) % 1) * (Hc - 0.75);
      p.box(X + 0.35, ly, Z + 0.35, X + D - 0.3, ly + 0.55, Z + D - 0.3, "#3a4352", METAL);
      p.box(X + 0.4, ly + 0.05, Z + D - 0.301, X + D - 0.35, ly + 0.5, Z + D - 0.295, "#fff3d2", SATIN, warm);
      // glass panes set 2 cm inside the frame line and stopping short of the corner posts
      glass.box(X + D - 0.04, y + 0.02, Z + 0.07, X + D - 0.025, y + Hc - 0.13, Z + D - 0.07, "#cfe7ee", [0.05, 0.1]);
      glass.box(X + 0.07, y + 0.02, Z + D - 0.04, X + D - 0.07, y + Hc - 0.13, Z + D - 0.025, "#cfe7ee", [0.05, 0.1]);
    }
    // end bays: dark metal staircases climbing from this walkway up to the next terrace's front edge
    for (const e of escalators(levels)) if (e.level === Lv) escalator(p, glass, e, steps);
  }
  // top level: a dark roof cap over its store row (closed tops; 1 cm above the ceiling line) with a teal edge
  const top = levels - 1;
  {
    const X = levelX(top),
      Z = levelZ(top),
      y = levelY(top) + TERRACE.ceiling + 0.01,
      o = TERRACE.overhang;
    p.box(X - 0.07, y, Z - 0.07, F, y + 0.14, Z + o, SLAB_EDGE, SATIN);
    p.box(X - 0.07, y, Z + o, X + o, y + 0.14, F, SLAB_EDGE, SATIN);
    p.box(X + o, y + 0.05, Z + o, F, y + 0.08, Z + o + 0.012, TEAL, SATIN, emitOf(TEAL, KIND.led, 0.8));
    p.box(X + o, y + 0.05, Z + o, X + o + 0.012, y + 0.08, F, TEAL, SATIN, emitOf(TEAL, KIND.led, 0.8));
  }

  // ---- TRIBE CENTER: drawn by T-5's plaza module (src/features/terrace/plaza, mounted in mall-extras.ts),
  // dais included; plaza() / archFallback() below are kept for reference
  void plaza;
  void archFallback;
  void kitClone;

  // ---- maglev: elevated track + pylons over the moat
  const loop = [...L.loop, L.loop[0]];
  for (let i = 0; i < 4; i++) {
    const a = loop[i];
    const b = loop[i + 1];
    const x0 = Math.min(a.x, b.x) - 0.04;
    const x1 = Math.max(a.x, b.x) + 0.04;
    const z0 = Math.min(a.z, b.z) - 0.04;
    const z1 = Math.max(a.z, b.z) + 0.04;
    p.box(x0, a.y - 0.03, z0, x1, a.y, z1, "#cfd6dc", SATIN);
    p.box(x0, a.y - 0.034, z0, x1, a.y - 0.028, z1, TEAL, SATIN, emitOf(TEAL, KIND.led, 1.1));
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.round(len / 1.6));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      p.box(a.x + (b.x - a.x) * t - 0.025, -0.3, a.z + (b.z - a.z) * t - 0.025, a.x + (b.x - a.x) * t + 0.025, a.y - 0.03, a.z + (b.z - a.z) * t + 0.025, "#9aa3ad", SATIN);
    }
  }

  // T-7: walkways, plaza, cladding, columns, steel, treads -> one merged mesh per library material
  const surfaces = p.surfaces(quality, uniforms);
  group.add(surfaces);
  // the moving escalator treads (static on low quality) + their clear glass balustrades
  if (steps.length) {
    const s = escalatorSteps(steps, uniforms?.uTime ?? { value: 0 }, quality === "low" ? 0 : 0.11);
    group.add(s.mesh);
    disposers.push(s.dispose);
  }
  if (balustrades.length) {
    const bg = mergeGeometries(balustrades.splice(0));
    const bm = new THREE.MeshBasicMaterial({ color: "#d6eef2", transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const b = new THREE.Mesh(bg, bm);
    b.name = "escalator-glass";
    b.renderOrder = 3;
    group.add(b);
    disposers.push(() => (bg.dispose(), bm.dispose()));
  }

  const mesh = new THREE.Mesh(p.build(), cityMat);
  mesh.name = "terraces";
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  const glassMat = mallGlass(quality);
  const gmesh = new THREE.Mesh(glass.build(), glassMat);
  gmesh.name = "terrace-glass";
  gmesh.renderOrder = 3;
  group.add(gmesh);

  // warm light pools on the walkways (one instanced additive quad, radial falloff in the shader)
  if (pools.length) {
    const pg = new THREE.PlaneGeometry(0.75, 0.75);
    pg.rotateX(-Math.PI / 2);
    const pm = new THREE.ShaderMaterial({
      uniforms: { uNight: (uniforms ?? { uNight: { value: 0 } }).uNight },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float a = smoothstep(0.85, 0.0, d);
          a = a * a * mix(0.06, 0.26, uNight); // soft warm pools: the terrazzo reads through them
          gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const im = new THREE.InstancedMesh(pg, pm, pools.length);
    const m4 = new THREE.Matrix4();
    pools.forEach(([x, y, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, y, z)));
    im.renderOrder = 2;
    im.name = "light-pools";
    group.add(im);
    disposers.push(() => {
      pg.dispose();
      pm.dispose();
    });
  }

  // moat: a water disk inside the dome ring (the mall footing covers its middle)
  const waterMat = new THREE.MeshStandardMaterial({ color: "#1f5d77", roughness: 0.12, metalness: 0.35, emissive: "#0a2533", emissiveIntensity: 0.6 });
  const wgeo = new THREE.CircleGeometry(fp.R, 96);
  wgeo.rotateX(-Math.PI / 2);
  const wmesh = new THREE.Mesh(wgeo, waterMat);
  wmesh.position.set(fp.cx, -0.16, fp.cz);
  wmesh.receiveShadow = true;
  wmesh.name = "water";
  group.add(wmesh);

  // ---- the glass dome over the whole world
  // T-7: the mall's box, so the dome ribs fade wherever they would sit in front of it (never cross a storefront)
  const mallBox = new THREE.Box3(new THREE.Vector3(fp.x0 - 0.05, -0.25, fp.z0 - 0.05), new THREE.Vector3(fp.x1 + 0.05, levelY(levels - 1) + TERRACE.ceiling + 0.4, fp.z1 + 0.05));
  const dome = buildDome(fp.cx, fp.cz, fp.R, fp.scaleY, uniforms ?? { uNight: { value: 0 } }, quality, mallBox);
  group.add(dome.group);
  disposers.push(dome.dispose);

  return {
    group,
    waterMat,
    animated: steps.length > 0 && quality !== "low",
    dispose: () => {
      mesh.geometry.dispose();
      gmesh.geometry.dispose();
      disposeSurfaces(surfaces);
      wgeo.dispose();
      waterMat.dispose();
      disposers.forEach((d) => d());
    },
  };
}

/* ------------------------------------------------------------------ dome */
/**
 * A world under glass: one hemisphere of very light glass (fresnel rim; the camera-facing near side
 * nearly invisible so it never hides a storefront), one merged rib mesh (meridians + parallels, white by
 * day, glowing teal / gold by night), stars on the glass by night, and a ring base with a teal light line.
 * Rendered after the mall (renderOrder), depthWrite off: no sorting trouble with the shop glass.
 */
function buildDome(cx: number, cz: number, R: number, scaleY: number, u: DomeUniforms, quality: "low" | "medium" | "high", mallBox?: THREE.Box3) {
  const group = new THREE.Group();
  group.name = "dome";
  group.position.set(cx, -0.22, cz);
  const lowQ = quality === "low";
  const common = /* glsl */ `
    uniform float uNight;
    varying vec3 vN;     // view-space normal of the sphere at this point
    varying float vH;    // height on the dome 0..1
  `;
  const vert = /* glsl */ `
    ${common}
    void main() {
      vN = normalize(normalMatrix * normalize(position * vec3(1.0, ${(1 / (scaleY * scaleY)).toFixed(4)}, 1.0)));
      vH = position.y / ${(R * scaleY).toFixed(3)};
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  // glass: alpha from the rim (|n.z| small = silhouette), near side faded strongly
  const glassMat = new THREE.ShaderMaterial({
    uniforms: { uNight: u.uNight },
    vertexShader: vert,
    fragmentShader: /* glsl */ `
      ${common}
      void main() {
        float facing = vN.z;                       // > 0: the half of the dome toward the camera
        float rim = pow(1.0 - abs(facing), 3.0);
        float near = facing > 0.0 ? 0.25 : 1.0;    // near side: very faint
        vec3 day = vec3(0.86, 0.95, 1.0);
        vec3 night = vec3(0.30, 0.62, 0.66);
        vec3 col = mix(day, night, uNight);
        float a = (0.015 + 0.30 * rim) * near * mix(1.0, 0.7, uNight);
        // faint sky reflection band near the top
        a += 0.03 * smoothstep(0.55, 1.0, vH) * near;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sg = new THREE.SphereGeometry(R, lowQ ? 40 : 72, lowQ ? 16 : 28, 0, Math.PI * 2, 0, Math.PI / 2);
  sg.scale(1, scaleY, 1);
  const glassMesh = new THREE.Mesh(sg, glassMat);
  glassMesh.renderOrder = 10;
  glassMesh.name = "dome-glass";
  group.add(glassMesh);

  // ribs: meridians + parallels as one LineSegments
  const pts: number[] = [];
  const cols: number[] = [];
  const merid = lowQ ? 12 : 20;
  const par = lowQ ? [0.25, 0.55, 0.8] : [0.18, 0.38, 0.56, 0.72, 0.86, 0.95];
  const seg = lowQ ? 24 : 48;
  const P = (th: number, ph: number) => [R * Math.cos(ph) * Math.cos(th), R * scaleY * Math.sin(ph), R * Math.cos(ph) * Math.sin(th)];
  for (let i = 0; i < merid; i++) {
    const th = (i / merid) * Math.PI * 2;
    for (let k = 0; k < seg / 2; k++) {
      const a = P(th, (k / (seg / 2)) * (Math.PI / 2));
      const b = P(th, ((k + 1) / (seg / 2)) * (Math.PI / 2));
      pts.push(...a, ...b);
      cols.push(0, 0); // 0 = teal rib
    }
  }
  for (const f of par) {
    const ph = f * (Math.PI / 2);
    for (let k = 0; k < seg; k++) {
      pts.push(...P((k / seg) * Math.PI * 2, ph), ...P(((k + 1) / seg) * Math.PI * 2, ph));
      cols.push(1, 1); // 1 = gold ring
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  rg.setAttribute("aKind", new THREE.Float32BufferAttribute(cols, 1));
  // T-7: thin painted-steel ribs (grey, softly shaded) by day, teal / gold light lines by night; any rib
  // fragment in FRONT of the mall (a ray from it along the view direction hits the mall box) fades out
  const box = mallBox ?? new THREE.Box3(new THREE.Vector3(1e5, 1e5, 1e5), new THREE.Vector3(1e5 + 1, 1e5 + 1, 1e5 + 1));
  const ribMat = new THREE.ShaderMaterial({
    uniforms: { uNight: u.uNight, uBoxMin: { value: box.min.clone() }, uBoxMax: { value: box.max.clone() } },
    vertexShader: /* glsl */ `
      ${common}
      attribute float aKind;
      varying float vKind;
      varying vec3 vWorld;
      void main() {
        vKind = aKind;
        vN = normalize(normalMatrix * normalize(position * vec3(1.0, ${(1 / (scaleY * scaleY)).toFixed(4)}, 1.0)));
        vH = position.y / ${(R * scaleY).toFixed(3)};
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${common}
      uniform vec3 uBoxMin;
      uniform vec3 uBoxMax;
      varying float vKind;
      varying vec3 vWorld;
      bool overMall(vec3 o, vec3 d) {
        vec3 inv = 1.0 / (d + vec3(1e-5));
        vec3 t0 = (uBoxMin - o) * inv, t1 = (uBoxMax - o) * inv;
        vec3 tn = min(t0, t1), tf = max(t0, t1);
        float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
        return b > max(a, 0.0);
      }
      void main() {
        float facing = vN.z;
        float rim = 1.0 - abs(facing);
        float near = facing > 0.0 ? mix(0.10, 0.9, pow(rim, 2.0)) : 0.75;  // near side ribs fade out
        vec3 dir = isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(vWorld - cameraPosition);
        if (overMall(vWorld, dir)) near *= 0.06;                            // never draw across the mall / stores
        vec3 steel = vec3(0.46, 0.5, 0.55) * (0.72 + 0.38 * clamp(vN.y * 0.5 + 0.6, 0.0, 1.0));
        vec3 night = mix(vec3(0.45, 0.78, 0.74), vec3(0.95, 0.75, 0.42), vKind) * 1.4;
        vec3 col = mix(steel, night, uNight);
        gl_FragColor = vec4(col, near * mix(0.7, 0.8, uNight));
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const ribs = new THREE.LineSegments(rg, ribMat);
  ribs.renderOrder = 11;
  ribs.name = "dome-ribs";
  group.add(ribs);

  // stars on the glass by night (far side only, never over the shops)
  let starGeo: THREE.BufferGeometry | null = null;
  let starMat: THREE.ShaderMaterial | null = null;
  if (!lowQ) {
    const sp: number[] = [];
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 700; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.asin(0.15 + rnd() * 0.85);
      sp.push(...P(th, ph).map((v) => v * 0.995));
    }
    starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    starMat = new THREE.ShaderMaterial({
      uniforms: { uNight: u.uNight },
      vertexShader: /* glsl */ `
        ${common}
        void main() {
          vN = normalize(normalMatrix * normalize(position * vec3(1.0, ${(1 / (scaleY * scaleY)).toFixed(4)}, 1.0)));
          vH = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 2.0;
        }
      `,
      fragmentShader: /* glsl */ `
        ${common}
        void main() {
          if (vN.z > -0.05 || uNight < 0.05) discard;
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.9), uNight * 0.85);
        }
      `,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = 9;
    stars.name = "dome-stars";
    group.add(stars);
  }

  // ring base: a low charcoal ring on the plinth edge with a teal light line
  const ringGeo = new THREE.CylinderGeometry(R + 0.12, R + 0.3, 0.32, lowQ ? 64 : 128, 1, true);
  const ringMat = new THREE.MeshStandardMaterial({ color: "#20252c", roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.16;
  group.add(ring);
  const capGeo = new THREE.RingGeometry(R - 0.05, R + 0.14, lowQ ? 64 : 128);
  capGeo.rotateX(-Math.PI / 2);
  const capMat = new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.y = 0.325;
  group.add(cap);

  return {
    group,
    dispose: () => {
      sg.dispose();
      glassMat.dispose();
      rg.dispose();
      ribMat.dispose();
      starGeo?.dispose();
      starMat?.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      capGeo.dispose();
      capMat.dispose();
    },
  };
}

const DARK = "#1b1e24";

/** Low glass railing on dark posts along a segment (x0,z0)-(x1,z1) at floor height y. */
function railing(p: Parts, glass: Parts, x0: number, z0: number, x1: number, z1: number, y: number, h = 0.14) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 0.45));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    p.box(x - 0.012, y, z - 0.012, x + 0.012, y + h + 0.015, z + 0.012, DARK, METAL);
  }
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  glass.box(Math.min(x0, x1), y + 0.02, Math.min(z0, z1) - (alongX ? 0.004 : 0), Math.max(x0, x1) + (alongX ? 0 : 0.004), y + h, Math.max(z0, z1) + (alongX ? 0.004 : 0), "#cfe7ee", [0.05, 0.1]);
  p.box(Math.min(x0, x1) - 0.006, y + h, Math.min(z0, z1) - 0.006, Math.max(x0, x1) + 0.006, y + h + 0.014, Math.max(z0, z1) + 0.006, DARK, METAL);
}

/* ------------------------------------------------------------------ plaza */
/** Tribe Center, drawn from the pure grid in terrace-props.ts (every prop has clearance; see the overlap check). */
function plaza(p: Parts, glass: Parts, warm: ReturnType<typeof emitOf>) {
  const { x0, x1, z0, z1 } = PLAZA;
  p.box(x0, 0.012, z0, x1, 0.1, z1, "#8d949c", [0.3, 0.15]);
  const g = emitOf(GOLD, KIND.edge, 1.0);
  p.box(x0, 0.1, z1 - 0.05, x1, 0.104, z1, GOLD, SATIN, g);
  p.box(x1 - 0.05, 0.1, z0, x1, 0.104, z1, GOLD, SATIN, g);
  p.box(x0, 0.1, z0, x1, 0.104, z0 + 0.05, GOLD, SATIN, g);
  p.box(x0, 0.1, z0, x0 + 0.05, 0.104, z1, GOLD, SATIN, g);
  const at = (q: Prop) => new THREE.Matrix4().compose(new THREE.Vector3(q.cx, (q.y0 + q.y1) / 2, q.cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.rot), new THREE.Vector3(1, 1, 1));
  for (const q of plazaProps()) {
    const w = q.hx * 2,
      d = q.hz * 2,
      h = q.y1 - q.y0;
    if (q.name === "stage") p.geo(new THREE.BoxGeometry(w, h, d), at(q), "#2b313a", SATIN);
    else if (q.name.startsWith("bench")) {
      p.geo(new THREE.BoxGeometry(w, 0.05, d), new THREE.Matrix4().makeTranslation(q.cx, q.y1 - 0.025, q.cz), "#b48a63", MATTE);
      for (const s of [-1, 1]) {
        const [lx, lz] = q.hx > q.hz ? [q.cx + s * (q.hx - 0.05), q.cz] : [q.cx, q.cz + s * (q.hz - 0.05)];
        p.box(lx - 0.025, q.y0, lz - 0.05, lx + 0.025, q.y1 - 0.05, lz + 0.05, "#1b1e24", METAL);
      }
    } else if (q.name.startsWith("planter")) {
      p.geo(new THREE.CylinderGeometry(q.hx, q.hx * 0.85, 0.2, 16), new THREE.Matrix4().makeTranslation(q.cx, q.y0 + 0.1, q.cz), "#e9e6df", MATTE);
      p.geo(new THREE.IcosahedronGeometry(q.hx * 1.05, 1), new THREE.Matrix4().makeTranslation(q.cx, q.y0 + 0.32, q.cz), "#4f9a4b", [0.8, 0]);
    }
  }
  // flush uplights in the dais edge (no height: nothing to collide with)
  for (let t = 0.3; t < x1 - x0 - 0.1; t += 0.6) {
    p.box(x0 + t - 0.03, 0.1, z1 - 0.12, x0 + t + 0.03, 0.104, z1 - 0.08, "#fff3d2", SATIN, warm);
    p.box(x1 - 0.12, 0.1, z0 + t - 0.03, x1 - 0.08, 0.104, z0 + t + 0.03, "#fff3d2", SATIN, warm);
  }
  void glass;
}

function archFallback(p: Parts) {
  const c = TERRACE.plazaCentre;
  const arch = new THREE.TorusGeometry(0.9, 0.08, 12, 48, Math.PI);
  arch.rotateY(Math.PI / 4);
  p.geo(arch, T(c.x, 0.05, c.z), "#e2b25a", [0.25, 1], emitOf(GOLD, KIND.edge, 0.6));
  p.geo(new THREE.CylinderGeometry(0.6, 0.64, 0.08, 40), T(c.x, 0.05, c.z), "#d9d4c9", MATTE);
  p.geo(new THREE.CylinderGeometry(0.55, 0.55, 0.02, 40), T(c.x, 0.09, c.z), "#3b7f8f", [0.1, 0.3], emitOf(TEAL, KIND.edge, 0.5));
}

/* ------------------------------------------------------------------ escalators */
/** Rect minus a hole (axis aligned, XZ): up to four rects around it. */
function minusHole(r: { x0: number; z0: number; x1: number; z1: number }, h: { x0: number; z0: number; x1: number; z1: number }) {
  const x0 = Math.max(r.x0, h.x0),
    x1 = Math.min(r.x1, h.x1),
    z0 = Math.max(r.z0, h.z0),
    z1 = Math.min(r.z1, h.z1);
  if (x0 >= x1 || z0 >= z1) return [r];
  const out = [
    { x0: r.x0, z0: r.z0, x1: x0, z1: r.z1 },
    { x0: x1, z0: r.z0, x1: r.x1, z1: r.z1 },
    { x0, z0: r.z0, x1, z1: z0 },
    { x0, z0: z1, x1, z1: r.z1 },
  ];
  return out.filter((q) => q.x1 - q.x0 > 1e-3 && q.z1 - q.z0 > 1e-3);
}

const STEP_PITCH = 0.4;
/** balustrade glass of every escalator (merged into one clear mesh) */
const balustrades: THREE.BufferGeometry[] = [];
/**
 * One escalator (runs along +X, bottom comb at x0 on its floor, top comb at x1 on the next floor): steel truss with
 * brushed aluminium side panels, glass balustrades with brushed-steel skirt trim, a black handrail with a soft LED
 * strip under it, comb + landing plates at both ends. The moving treads are pushed to `steps` (one instanced mesh
 * for all escalators, animated in the vertex shader).
 */
function escalator(p: Parts, glass: Parts, e: Escalator, steps: { start: THREE.Vector3; run: THREE.Vector3; phase: number; dir: number }[]) {
  const run = e.x1 - e.x0;
  const rise = e.y1 - e.y0;
  const len = Math.hypot(run, rise);
  const ang = Math.atan2(rise, run);
  const w = e.width;
  const mid = new THREE.Vector3((e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2, e.z);
  const incl = (l: number, h: number, d: number, up: number, side: number) => {
    // a box along the incline, its centre `up` above the step line (perpendicular to it), `side` across
    const g = new THREE.BoxGeometry(l, h, d);
    g.rotateZ(ang);
    const off = new THREE.Vector3(-Math.sin(ang) * up, Math.cos(ang) * up, side);
    return [g, new THREE.Matrix4().makeTranslation(mid.x + off.x, mid.y + off.y, mid.z + off.z)] as const;
  };
  // truss under the treads + aluminium side panels
  {
    const [g, m] = incl(len + 0.1, 0.3, w - 0.02, -0.18, 0);
    p.geo(g, m, "#16181c", METAL);
  }
  for (const s of [-1, 1]) {
    const [g, m] = incl(len + 0.2, 0.24, 0.02, -0.1, s * (w / 2 + 0.01));
    p.geo(g, m, "#c9ced4", [0.3, 0.75]);
    // brushed-steel skirt / trim along the bottom of the glass
    const [g2, m2] = incl(len + 0.4, 0.06, 0.05, 0.05, s * (w / 2 - 0.01));
    p.geo(g2, m2, "#aeb4bb", [0.25, 0.85]);
  }
  // glass balustrades: vertical parallelogram panels, a little longer than the incline (onto the landings)
  for (const s of [-1, 1]) {
    const z = e.z + s * (w / 2 - 0.005);
    const ax = e.x0 - 0.32,
      bx = e.x1 + 0.32;
    const ya = e.y0 + 0.06,
      yb = e.y1 + 0.06;
    const hgt = 0.78;
    const g = new THREE.BufferGeometry();
    const v = [ax, ya, z, bx, yb, z, bx, yb + hgt, z, ax, ya, z, bx, yb + hgt, z, ax, ya + hgt, z];
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    balustrades.push(g);
    void glass;
    // black moving handrail on top of the glass + the LED strip under it
    const [h, hm] = incl(len + 0.7, 0.045, 0.07, 0.06 + hgt + 0.02, s * (w / 2 - 0.005));
    p.geo(h, hm, "#121418", [0.5, 0.1]);
    const [l, lm] = incl(len + 0.6, 0.012, 0.03, 0.06 + hgt - 0.03, s * (w / 2 - 0.04));
    p.geo(l, lm, "#fff3d2", SATIN, emitOf("#ffd9a0", KIND.window, 1.0));
  }
  // comb + landing plates (flush with the floors)
  p.box(e.x0 - 0.45, e.y0 + 0.012, e.z - w / 2, e.x0 + 0.02, e.y0 + 0.03, e.z + w / 2, "#b8bec5", METAL);
  p.box(e.x0 - 0.02, e.y0 + 0.03, e.z - w / 2 + 0.02, e.x0 + 0.03, e.y0 + 0.04, e.z + w / 2 - 0.02, "#e2b25a", SATIN);
  p.box(e.x1 - 0.02, e.y1 + 0.012, e.z - w / 2, e.x1 + 0.45, e.y1 + 0.03, e.z + w / 2, "#b8bec5", METAL);
  p.box(e.x1 - 0.03, e.y1 + 0.03, e.z - w / 2 + 0.02, e.x1 + 0.02, e.y1 + 0.04, e.z + w / 2 - 0.02, "#e2b25a", SATIN);
  // treads: evenly spaced along the incline, phase-shifted; the shader moves them (dir: up / down)
  const n = Math.max(2, Math.round(len / STEP_PITCH));
  for (let i = 0; i < n; i++) steps.push({ start: new THREE.Vector3(e.x0, e.y0, e.z), run: new THREE.Vector3(run, rise, 0), phase: i / n, dir: e.dir });
}

/** One instanced mesh for every tread of every escalator; the vertex shader slides them along their incline. */
function escalatorSteps(steps: { start: THREE.Vector3; run: THREE.Vector3; phase: number; dir: number }[], uTime: { value: number }, speed: number) {
  const g = new THREE.BoxGeometry(STEP_PITCH * 0.86, 0.07, 0.44);
  g.translate(0, -0.035, 0);
  const start = new Float32Array(steps.length * 3);
  const runv = new Float32Array(steps.length * 3);
  const ph = new Float32Array(steps.length * 2);
  steps.forEach((s, i) => {
    start.set([s.start.x, s.start.y, s.start.z], i * 3);
    runv.set([s.run.x, s.run.y, s.run.z], i * 3);
    ph.set([s.phase, s.dir], i * 2);
  });
  g.setAttribute("aStart", new THREE.InstancedBufferAttribute(start, 3));
  g.setAttribute("aRun", new THREE.InstancedBufferAttribute(runv, 3));
  g.setAttribute("aPhase", new THREE.InstancedBufferAttribute(ph, 2));
  const mat = new THREE.MeshStandardMaterial({ color: "#c4c9cf", metalness: 0.55, roughness: 0.35 });
  const uSpeed = { value: speed };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uSpeed = uSpeed;
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aStart; attribute vec3 aRun; attribute vec2 aPhase;
        uniform float uTime; uniform float uSpeed;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float u = fract(aPhase.x + aPhase.y * uTime * uSpeed);
        // treads sink under the comb plates at both ends
        float sink = smoothstep(0.0, 0.035, u) * smoothstep(1.0, 0.965, u);
        transformed += aStart + aRun * u + vec3(0.0, -0.06 * (1.0 - sink), 0.0);`,
      );
  };
  mat.customProgramCacheKey = () => "terrace-escalator-steps";
  const mesh = new THREE.InstancedMesh(g, mat, steps.length);
  mesh.name = "escalator-steps";
  mesh.frustumCulled = false; // the shader moves the treads away from the instance origin
  mesh.receiveShadow = true;
  return { mesh, dispose: () => (g.dispose(), mat.dispose()) };
}
