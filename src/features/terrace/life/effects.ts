import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LifeLayout } from "./layout";

/**
 * T-7 mall life effects. Every effect = ONE draw call (turntables: plinths + holograms = 2), one material,
 * animated only in its shaders from the shared uniforms (uTime, uNight): no per-frame JS work, no allocations.
 */
export type LifeUniforms = {
  uTime: { value: number };
  uNight: { value: number };
  /** drawing-buffer height in px (point sizes) */
  uViewH: { value: number };
};

const TAU = Math.PI * 2;
const SUN = new THREE.Vector3(-0.55, 1, 0.35).normalize();

const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function tagged(g: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  return g.index ? g.toNonIndexed() : g;
}

/* ============================================================ 1. motes + fireflies (Points) */
export function buildMotes(l: LifeLayout, U: LifeUniforms) {
  const n = l.motes.length;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const kind = new Float32Array(n);
  // day motes first, then fireflies, interleaved by a stable shuffle so a reduced draw range keeps both kinds
  const order = l.motes.map((_, i) => i).sort((a, b) => ((a * 7919) % 104729) - ((b * 7919) % 104729));
  order.forEach((src, i) => {
    const m = l.motes[src];
    pos.set([m.p.x, m.p.y, m.p.z], i * 3);
    seed[i] = ((src * 0.6180339) % 1 + 1) % 1;
    kind[i] = m.kind;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  g.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uViewH: U.uViewH, uAmp: { value: l.amp } },
    vertexShader: /* glsl */ `
      attribute float aSeed; attribute float aKind;
      uniform float uTime, uNight, uViewH, uAmp;
      varying float vA; varying vec3 vC;
      void main() {
        float s = aSeed * 6.2831;
        vec3 p = position + uAmp * vec3(sin(uTime * 0.13 + s), 0.8 * sin(uTime * 0.09 + s * 1.7), cos(uTime * 0.11 + s * 2.3));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * (1.1 + aSeed * 1.9) + s * 3.0);
        float day = 1.0 - uNight;
        if (aKind < 0.5) {
          // sunlit dust by day, soft teal-white sparkles by night
          vA = day * 0.34 * (0.55 + 0.45 * tw) + uNight * 0.7 * pow(tw, 4.0);
          vC = mix(vec3(1.0, 0.95, 0.85), vec3(0.75, 1.0, 0.96), uNight);
        } else {
          // fireflies over the moat: night only, slow blinks
          vA = uNight * pow(tw, 6.0) * 1.1;
          vC = vec3(1.0, 0.86, 0.45);
        }
        float world = aKind < 0.5 ? 0.03 : 0.045;
        gl_PointSize = clamp(world * projectionMatrix[1][1] * uViewH * 0.5, 1.5, 7.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vC;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(d)) * vA;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vC * a, a);
        ${OUT}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.name = "life-motes";
  pts.renderOrder = 12;
  return { obj: pts, count: n, dispose: () => (g.dispose(), m.dispose()) };
}

/* ============================================================ 2. drones with a VIBE TRIBE banner */
function bannerTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 80;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0f2a2e";
  g.fillRect(0, 0, 256, 80);
  g.strokeStyle = "#f2c06b";
  g.lineWidth = 4;
  g.strokeRect(4, 4, 248, 72);
  g.fillStyle = "#f2c06b";
  g.font = "bold 34px system-ui, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("VIBE TRIBE", 128, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildDrones(l: LifeLayout, U: LifeUniforms) {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.BoxGeometry(0.15, 0.034, 0.1);
  parts.push(tagged(body, 0));
  for (const s of [1, -1]) {
    const arm = new THREE.BoxGeometry(0.27, 0.012, 0.014);
    arm.rotateY(s * 0.55);
    parts.push(tagged(arm, 0));
  }
  for (const [x, z] of [
    [0.115, 0.065],
    [0.115, -0.065],
    [-0.115, 0.065],
    [-0.115, -0.065],
  ]) {
    const r = new THREE.CircleGeometry(0.05, 20);
    r.rotateX(-Math.PI / 2);
    r.translate(x, 0.024, z);
    parts.push(tagged(r, 1));
  }
  for (const x of [-0.13, 0.13]) {
    const cord = new THREE.BoxGeometry(0.004, 0.15, 0.004);
    cord.translate(x, -0.09, 0);
    parts.push(tagged(cord, 0));
  }
  const ban = new THREE.PlaneGeometry(0.32, 0.1);
  ban.translate(0, -0.2, 0);
  parts.push(tagged(ban, 2));
  const ban2 = new THREE.PlaneGeometry(0.32, 0.1);
  ban2.rotateY(Math.PI);
  ban2.translate(0, -0.2, -0.001);
  parts.push(tagged(ban2, 2));
  for (const z of [0.052, -0.052]) {
    const nav = new THREE.BoxGeometry(0.02, 0.012, 0.006);
    nav.translate(0.06, 0, z);
    parts.push(tagged(nav, 3));
  }
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  parts.forEach((p) => p.dispose());
  const n = l.drones.count;
  const ig = new THREE.InstancedBufferGeometry().copy(g as unknown as THREE.InstancedBufferGeometry);
  g.dispose();
  ig.instanceCount = n;
  ig.setAttribute("aPhase", new THREE.InstancedBufferAttribute(new Float32Array([0, 2.1, 4.2].slice(0, n)), 1));
  const tex = bannerTexture();
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime,
      uNight: U.uNight,
      uMap: { value: tex },
      uC: { value: new THREE.Vector2(l.dome.cx, l.dome.cz) },
      uR: { value: l.drones.r },
      uY: { value: l.drones.y },
      uA0: { value: l.drones.a0 },
      uA1: { value: l.drones.a1 },
      uSun: { value: SUN },
    },
    vertexShader: /* glsl */ `
      attribute float aPart; attribute float aPhase;
      uniform float uTime, uR, uY, uA0, uA1; uniform vec2 uC;
      varying float vPart; varying vec3 vN; varying vec2 vUv; varying vec3 vL;
      void main() {
        float w = uTime * 0.035 + aPhase * 2.1;
        float u = 0.5 + 0.5 * sin(w);
        float th = uA0 + (uA1 - uA0) * u;
        float dir = cos(w) >= 0.0 ? 1.0 : -1.0;
        vec2 t = vec2(-sin(th), cos(th)) * dir;                 // heading along the arc
        vec3 p = position * 1.5;
        if (aPart > 1.5 && aPart < 2.5) p.z += 0.025 * sin(uTime * 1.6 + aPhase + p.x * 9.0) * (-p.y - 0.15) * 6.0; // banner flutter
        if (aPart < 2.5) p.y += 0.0;
        vec3 q = vec3(p.x * t.x - p.z * t.y, p.y, p.x * t.y + p.z * t.x);
        vec3 c = vec3(uC.x + cos(th) * uR, uY + 0.06 * sin(uTime * 0.7 + aPhase * 3.0), uC.y + sin(th) * uR);
        vec3 nn = vec3(normal.x * t.x - normal.z * t.y, normal.y, normal.x * t.y + normal.z * t.x);
        vPart = aPart; vN = nn; vUv = uv; vL = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(c + q, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight; uniform sampler2D uMap; uniform vec3 uSun;
      varying float vPart; varying vec3 vN; varying vec2 vUv; varying vec3 vL;
      void main() {
        float lit = mix(0.42 + 0.58 * max(dot(normalize(vN), uSun), 0.0), 0.3, uNight);
        vec3 col; float a = 1.0;
        if (vPart < 0.5) col = vec3(0.17, 0.18, 0.2) * lit + vec3(0.03);
        else if (vPart < 1.5) { col = vec3(0.6); a = 0.28; }                                  // spinning rotor blur
        else if (vPart < 2.5) col = texture2D(uMap, vUv).rgb * (lit + 0.55 * uNight);         // banner (lit at night)
        else { float on = step(0.55, fract(uTime * 0.7 + vL.z * 3.0)); col = (vL.z > 0.0 ? vec3(0.2, 1.0, 0.4) : vec3(1.0, 0.2, 0.2)) * (0.4 + 2.0 * on); }
        gl_FragColor = vec4(col, a);
        ${OUT}
      }`,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(ig, m);
  mesh.name = "life-drones";
  mesh.frustumCulled = false; // placed in the vertex shader
  mesh.renderOrder = 8;
  return { obj: mesh, dispose: () => (ig.dispose(), m.dispose(), tex.dispose()) };
}

/* ============================================================ 3. kinetic mobiles (lit, tiers turning in the vertex shader) */
export function buildMobiles(l: LifeLayout, U: LifeUniforms) {
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  const push = (g: THREE.BufferGeometry, hex: string, px: number, pz: number, spin: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    const n = ng.getAttribute("position").count;
    col.set(hex);
    const c = new Float32Array(n * 3);
    const pv = new Float32Array(n * 2);
    const sp = new Float32Array(n).fill(spin);
    for (let i = 0; i < n; i++) {
      c.set([col.r, col.g, col.b], i * 3);
      pv.set([px, pz], i * 2);
    }
    ng.setAttribute("color", new THREE.BufferAttribute(c, 3));
    ng.setAttribute("aPivot", new THREE.BufferAttribute(pv, 2));
    ng.setAttribute("aSpin", new THREE.BufferAttribute(sp, 1));
    ng.deleteAttribute("uv");
    parts.push(ng);
  };
  const BRASS = "#c9a45c",
    WHITE = "#efece4",
    TEAL = "#5fb8ad";
  for (const mb of l.mobiles) {
    const { x, z, y0, y1 } = mb;
    const H = Math.min(1.25, y1 - y0 - 0.2);
    const cable = new THREE.CylinderGeometry(0.004, 0.004, y1 - (y0 + H), 6);
    cable.translate(x, (y0 + H + y1) / 2, z);
    push(cable, "#2a2e35", x, z, 0);
    const tiers = [
      { y: y0 + H, r: 0.52, spin: 0.11 },
      { y: y0 + H * 0.62, r: 0.4, spin: -0.16 },
      { y: y0 + H * 0.26, r: 0.28, spin: 0.23 },
    ];
    tiers.forEach((t, i) => {
      const bar = new THREE.BoxGeometry(2 * t.r, 0.012, 0.012);
      bar.translate(x, t.y, z);
      push(bar, BRASS, x, z, t.spin);
      if (i < 2) {
        const drop = new THREE.CylinderGeometry(0.003, 0.003, t.y - tiers[i + 1].y, 5);
        drop.translate(x, (t.y + tiers[i + 1].y) / 2, z);
        push(drop, "#2a2e35", x, z, t.spin);
      }
      for (const s of [-1, 1]) {
        const ex = x + s * t.r;
        const disc = new THREE.CylinderGeometry(0.11 - i * 0.02, 0.11 - i * 0.02, 0.01, 28);
        disc.rotateX(Math.PI / 2);
        disc.rotateY(0.6 * s + i);
        disc.translate(ex, t.y - 0.16, z);
        push(disc, (i + (s > 0 ? 1 : 0)) % 2 ? WHITE : TEAL, x, z, t.spin);
        const hang = new THREE.CylinderGeometry(0.0025, 0.0025, 0.05, 4);
        hang.translate(ex, t.y - 0.03, z);
        push(hang, "#2a2e35", x, z, t.spin);
        const ball = new THREE.SphereGeometry(0.028, 14, 10);
        ball.translate(ex, t.y, z);
        push(ball, BRASS, x, z, t.spin);
      }
    });
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  g.computeBoundingSphere();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.3, envMapIntensity: 1.2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aPivot;\nattribute float aSpin;\nuniform float uTime;")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nfloat la = uTime * aSpin; mat2 lr = mat2(cos(la), sin(la), -sin(la), cos(la));\nobjectNormal.xz = lr * objectNormal.xz;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.xz = aPivot + lr * (transformed.xz - aPivot);");
  };
  m.customProgramCacheKey = () => "life-mobile-v1";
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "life-mobiles";
  mesh.matrixAutoUpdate = false;
  return { obj: mesh, dispose: () => (g.dispose(), m.dispose()) };
}

/* ============================================================ 4. walkway turntables: plinth + rotating hologram */
export function buildTurntables(l: LifeLayout, U: LifeUniforms, brandHex: string[]) {
  const n = l.turntables.length;
  // plinth: polished stone drum with a brushed metal top ring (vertex colours, one material)
  const drum = new THREE.CylinderGeometry(0.09, 0.1, 0.19, 32);
  drum.translate(0, 0.095, 0);
  const ring = new THREE.CylinderGeometry(0.095, 0.095, 0.012, 32);
  ring.translate(0, 0.196, 0);
  const colr = (g: THREE.BufferGeometry, hex: string) => {
    const ng = g.toNonIndexed();
    const c = new THREE.Color(hex);
    const k = ng.getAttribute("position").count;
    const a = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) a.set([c.r, c.g, c.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(a, 3));
    ng.deleteAttribute("uv");
    return ng;
  };
  const pg = mergeGeometries([colr(drum, "#e7e2d8"), colr(ring, "#b9bcc0")])!;
  drum.dispose();
  ring.dispose();
  const pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.25 });
  const plinths = new THREE.InstancedMesh(pg, pm, n);
  plinths.name = "life-plinths";
  const m4 = new THREE.Matrix4();
  l.turntables.forEach((t, i) => plinths.setMatrixAt(i, m4.makeTranslation(t.x, t.y, t.z)));
  plinths.computeBoundingSphere();
  plinths.castShadow = false;
  plinths.receiveShadow = true;

  // hologram: faceted gem (rotating) + light cone + base glow, additive, colour cycling between two brands
  const gem = new THREE.IcosahedronGeometry(0.075, 0);
  gem.translate(0, 0.3, 0);
  const cone = new THREE.CylinderGeometry(0.02, 0.085, 0.1, 24, 1, true);
  cone.translate(0, 0.252, 0);
  const disc = new THREE.CircleGeometry(0.09, 32);
  disc.rotateX(-Math.PI / 2);
  disc.translate(0, 0.203, 0);
  const hg = mergeGeometries([tagged(gem, 0), tagged(cone, 1), tagged(disc, 2)].map((g) => { g.deleteAttribute("uv"); return g; }))!;
  const ig = new THREE.InstancedBufferGeometry().copy(hg as unknown as THREE.InstancedBufferGeometry);
  hg.dispose();
  ig.instanceCount = n;
  const ca = new Float32Array(n * 3),
    cb = new Float32Array(n * 3),
    ph = new Float32Array(n),
    off = new Float32Array(n * 3);
  const c = new THREE.Color();
  const pal = brandHex.length ? brandHex : ["#72c6bd", "#f2c06b"];
  l.turntables.forEach((t, i) => {
    c.set(pal[(i * 2) % pal.length]);
    ca.set([c.r, c.g, c.b], i * 3);
    c.set(pal[(i * 2 + 1) % pal.length]);
    cb.set([c.r, c.g, c.b], i * 3);
    ph[i] = i * 0.37;
    off.set([t.x, t.y, t.z], i * 3);
  });
  const aColA = new THREE.InstancedBufferAttribute(ca, 3);
  const aColB = new THREE.InstancedBufferAttribute(cb, 3);
  ig.setAttribute("aColA", aColA);
  ig.setAttribute("aColB", aColB);
  ig.setAttribute("aPhase", new THREE.InstancedBufferAttribute(ph, 1));
  ig.setAttribute("aOffset", new THREE.InstancedBufferAttribute(off, 3));
  const hm = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight },
    vertexShader: /* glsl */ `
      attribute float aPart; attribute float aPhase; attribute vec3 aColA; attribute vec3 aColB; attribute vec3 aOffset;
      uniform float uTime;
      varying float vPart; varying vec3 vCol; varying vec3 vN; varying float vY; varying vec3 vW;
      void main() {
        vec3 p = position; vec3 n = normal;
        if (aPart < 0.5) {
          float a = uTime * 0.9 + aPhase * 6.0;
          mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
          p.y -= 0.3; p.xz = r * p.xz; n.xz = r * n.xz;
          float b = 0.35; mat2 tl = mat2(cos(b), sin(b), -sin(b), cos(b)); p.xy = tl * p.xy; n.xy = tl * n.xy;
          p.y += 0.3 + 0.012 * sin(uTime * 1.3 + aPhase * 4.0);
        }
        float f = smoothstep(0.35, 0.65, fract(uTime / 22.0 + aPhase));
        vCol = mix(aColA, aColB, f);
        vPart = aPart; vY = position.y;
        vec4 w = modelMatrix * vec4(p + aOffset, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(viewMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight;
      varying float vPart; varying vec3 vCol; varying vec3 vN; varying float vY; varying vec3 vW;
      void main() {
        float k = mix(1.0, 1.1, uNight);
        vec3 col = mix(vCol, vec3(1.0), 0.25);
        float a;
        if (vPart < 0.5) {
          float fr = pow(1.0 - abs(vN.z), 1.5);
          float scan = 0.65 + 0.35 * sin(vW.y * 420.0 - uTime * 5.0);
          a = (0.35 + 0.65 * fr) * scan;
        } else if (vPart < 1.5) {
          a = 0.22 * smoothstep(0.302, 0.202, vY);
        } else {
          a = 0.5;
        }
        a *= k;
        gl_FragColor = vec4(col * a, a);
        ${OUT}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const holo = new THREE.Mesh(ig, hm);
  holo.name = "life-holograms";
  holo.frustumCulled = false;
  holo.renderOrder = 6;
  const setBrands = (hex: string[]) => {
    const p = hex.length ? hex : pal;
    for (let i = 0; i < n; i++) {
      c.set(p[(i * 2) % p.length]);
      ca.set([c.r, c.g, c.b], i * 3);
      c.set(p[(i * 2 + 1) % p.length]);
      cb.set([c.r, c.g, c.b], i * 3);
    }
    aColA.needsUpdate = true;
    aColB.needsUpdate = true;
  };
  return { plinths, holo, setBrands, dispose: () => (pg.dispose(), pm.dispose(), ig.dispose(), hm.dispose()) };
}

/* ============================================================ 5. fountain floor ripples */
export function buildRipples(l: LifeLayout, U: LifeUniforms) {
  const { x, y, z, r0, r1 } = l.ripples;
  const g = new THREE.RingGeometry(r0, r1, 96, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uC: { value: new THREE.Vector2(x, z) }, uR: { value: new THREE.Vector2(r0, r1) } },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight; uniform vec2 uC, uR; varying vec3 vW;
      void main() {
        float r = length(vW.xz - uC);
        float t = (r - uR.x) / (uR.y - uR.x);
        float w = sin(r * 26.0 - uTime * 1.1);
        float ring = smoothstep(0.82, 1.0, w);
        float fade = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.55, t);
        float a = ring * fade * mix(0.07, 0.2, uNight);
        vec3 col = mix(vec3(0.85, 0.97, 1.0), vec3(0.45, 0.85, 0.8), uNight);
        gl_FragColor = vec4(col * a, a);
        ${OUT}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "life-ripples";
  mesh.renderOrder = 3;
  return { obj: mesh, dispose: () => (g.dispose(), m.dispose()) };
}

/* ============================================================ 6. light chase along the slab LED strips (every 30 s) */
export function buildChase(l: LifeLayout, U: LifeUniforms) {
  const pos: number[] = [];
  const us: number[] = [];
  for (const c of l.chase) {
    const [ax, az] = c.a,
      [bx, bz] = c.b;
    const len = Math.hypot(bx - ax, bz - az);
    const P = (t: number, y: number) => (c.alongX ? [ax + (bx - ax) * t, y, az + 0.0225] : [ax + 0.0225, y, az + (bz - az) * t]);
    const steps = Math.max(2, Math.ceil(len / 0.25));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps,
        t1 = (i + 1) / steps;
      const a = P(t0, c.y0 - 0.004),
        b = P(t1, c.y0 - 0.004),
        cc = P(t1, c.y1 + 0.004),
        d = P(t0, c.y1 + 0.004);
      pos.push(...a, ...b, ...cc, ...a, ...cc, ...d);
      const u0 = t0 * len,
        u1 = t1 * len;
      us.push(u0, u1, u1, u0, u1, u0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aU", new THREE.Float32BufferAttribute(us, 1));
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight },
    vertexShader: /* glsl */ `attribute float aU; varying float vU; varying float vY; void main(){ vU = aU; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight; varying float vU; varying float vY;
      void main() {
        // every 30 s (levels offset by their height) a soft white-teal pulse runs out from the inner corner in 5 s
        float cyc = mod(uTime + vY * 1.7, 30.0);
        float head = cyc / 5.0 * 6.5 - 0.5;
        float d = vU - head;
        float a = exp(-d * d / 0.08) + 0.35 * exp(-max(-d, 0.0) * 2.0) * step(d, 0.0) * step(cyc, 5.5);
        a *= step(cyc, 6.0) * mix(0.45, 1.0, uNight);
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.45, 0.95, 0.88), vec3(1.0), 0.45) * a, a);
        ${OUT}
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "life-chase";
  mesh.renderOrder = 4;
  return { obj: mesh, dispose: () => (g.dispose(), m.dispose()) };
}

/* ============================================================ 7. split-flap arrivals board (canvas on change only) */
export type BoardRow = { name: string; info: string };
const COLS = 18;
function drawBoard(c: HTMLCanvasElement, title: string, rows: BoardRow[]) {
  const g = c.getContext("2d")!;
  const W = c.width,
    H = c.height;
  g.fillStyle = "#0c1116";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#c9a45c";
  g.lineWidth = 6;
  g.strokeRect(3, 3, W - 6, H - 6);
  g.fillStyle = "#f2c06b";
  g.font = "bold 30px system-ui, Arial, sans-serif";
  g.textBaseline = "middle";
  g.fillText(title, 22, 34);
  g.fillStyle = "#72c6bd";
  g.fillRect(22, 58, W - 44, 3);
  const rowH = (H - 76) / 5;
  const cw = (W - 44) / COLS;
  g.font = "bold 26px ui-monospace, Consolas, monospace";
  g.textAlign = "center";
  for (let r = 0; r < 5; r++) {
    const row = rows[r];
    const text = row ? (row.name.toUpperCase().slice(0, COLS - 6).padEnd(COLS - 6) + row.info.toUpperCase().slice(0, 6).padStart(6)) : "".padEnd(COLS);
    const y = 70 + r * rowH;
    for (let i = 0; i < COLS; i++) {
      const x = 22 + i * cw;
      g.fillStyle = "#1a222b";
      g.fillRect(x + 1.5, y + 3, cw - 3, rowH - 6);
      g.fillStyle = "#0c1116";
      g.fillRect(x + 1.5, y + rowH / 2 - 0.75, cw - 3, 1.5); // the flap split
      const ch = text[i];
      if (ch && ch !== " ") {
        g.fillStyle = i >= COLS - 6 ? "#f2c06b" : "#f4f1e9";
        g.fillText(ch, x + cw / 2, y + rowH / 2 + 1);
      }
    }
  }
  g.textAlign = "left";
}

export function buildBoard(l: LifeLayout, U: LifeUniforms) {
  const { x, y, z, w, h } = l.board;
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 320;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { c, t };
  };
  const A = mk(),
    B = mk();
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY(Math.PI / 2); // faces +X
  g.translate(x, y, z);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uOld: { value: A.t }, uNew: { value: B.t }, uFlip: { value: -100 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uFlip; uniform sampler2D uOld, uNew; varying vec2 vUv;
      void main() {
        // rows below the header flip one after another (split-flap): old -> new with a dark passing flap
        float v = 1.0 - vUv.y;                       // 0 top
        float hdr = 76.0 / 320.0;
        float row = floor((v - hdr) / ((1.0 - hdr) / 5.0));
        float p = v < hdr ? 1.0 : clamp((uTime - uFlip - row * 0.14 - fract(vUv.x * 18.0 + 0.5) * 0.0) / 0.32, 0.0, 1.0);
        vec3 col = p < 0.5 ? texture2D(uOld, vUv).rgb : texture2D(uNew, vUv).rgb;
        col *= 1.0 - 0.55 * sin(p * 3.14159);
        col *= mix(0.92, 1.25, uNight);
        gl_FragColor = vec4(col, 1.0);
        ${OUT}
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "life-board";
  let cur = B; // shown (uNew)
  let prev = A;
  /** draw the next page into the hidden canvas and start a flip at time t (call on state change only) */
  const show = (title: string, rows: BoardRow[], t: number) => {
    const next = prev;
    drawBoard(next.c, title, rows);
    next.t.needsUpdate = true;
    m.uniforms.uOld.value = cur.t;
    m.uniforms.uNew.value = next.t;
    m.uniforms.uFlip.value = t;
    prev = cur;
    cur = next;
  };
  return { obj: mesh, show, dispose: () => (g.dispose(), m.dispose(), A.t.dispose(), B.t.dispose()) };
}

/* ============================================================ 8. LED rain curtain on the left facade */
export function buildRain(l: LifeLayout, U: LifeUniforms) {
  const { x, z, y0, y1, w } = l.rain;
  const g = new THREE.PlaneGeometry(w, y1 - y0);
  g.translate(x, (y0 + y1) / 2, z); // faces +Z
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uAspect: { value: (y1 - y0) / w } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uAspect; varying vec2 vUv;
      float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        float cols = 26.0;
        float ci = floor(vUv.x * cols);
        float cx = fract(vUv.x * cols);
        float sp = 0.06 + 0.08 * h1(ci);
        float y = fract(vUv.y + uTime * sp + h1(ci + 7.0));
        // drop head + trail (falling: head at low y)
        float trail = smoothstep(0.0, 0.035, y) * exp(-y * 9.0);
        float y2 = fract(vUv.y + uTime * sp * 0.7 + h1(ci + 3.0) + 0.5);
        trail = max(trail, 0.6 * smoothstep(0.0, 0.035, y2) * exp(-y2 * 12.0));
        float led = smoothstep(0.5, 0.25, abs(cx - 0.5));
        float rowLed = smoothstep(0.5, 0.2, abs(fract(vUv.y * cols * uAspect) - 0.5));
        float a = trail * led * rowLed;
        vec3 base = vec3(0.035, 0.05, 0.06);
        vec3 c = base + vec3(0.35, 0.95, 0.88) * a * mix(1.1, 1.6, uNight) + vec3(1.0) * pow(a, 4.0) * 0.6;
        // a thin brushed frame
        float fr = step(min(min(vUv.x, 1.0 - vUv.x) * uAspect, min(vUv.y, 1.0 - vUv.y)), 0.012);
        c = mix(c, vec3(0.62, 0.64, 0.66), fr);
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "life-rain";
  return { obj: mesh, dispose: () => (g.dispose(), m.dispose()) };
}

export { TAU };
