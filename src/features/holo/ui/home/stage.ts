/**
 * C-6 HOME STAGE: the Vibe Tribe monument (three.js, our own design). The stacked-tile mark from the brief cover
 * (two isometric tiles) extruded into translucent holographic slabs over a low plinth: cream edges, a fine Shadows
 * grid on every face, a teal scanning plane sweeping through, gold inlays on the tile tops, gold ticks on a ring
 * around the plinth, and particles orbiting in three bands. Parallax tilt follows the pointer.
 *
 * Perf: ~9 draw calls, one shared time value, zero allocations per frame, clamped dt + exponential easing, DPR cap +
 * a tiny FPS governor, renders only while active (and only on demand with reduced motion).
 */
import * as THREE from "three";
import gsap from "gsap";

export type HomeStage = {
  /** pointer in -1..1 (x right, y up) */
  setPointer: (x: number, y: number) => void;
  /** where the monument sits on screen (fraction of the viewport): wide = right of the copy, tall = top half */
  setSize: (w: number, h: number, focus: { x: number; y: number }) => void;
  /** zoom-through from the CRT: the camera pulls back out of the monument */
  intro: () => Promise<void>;
  /** ENTER: the camera dives into the upper tile; onMid fires when the screen is mostly the dive */
  dive: (onMid: () => void) => Promise<void>;
  setActive: (on: boolean) => void;
  dispose: () => void;
};

const GLSL_PALETTE = /* glsl */ `
const vec3 CANVAS = vec3(0.0627, 0.0824, 0.1137);
const vec3 CREAM = vec3(0.957, 0.945, 0.914);
const vec3 TEAL = vec3(0.447, 0.776, 0.741);
const vec3 GOLD = vec3(0.949, 0.753, 0.420);
const vec3 SHADOW = vec3(0.337, 0.400, 0.459);
`;

const SLAB_VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SLAB_FRAG = /* glsl */ `
${GLSL_PALETTE}
uniform vec3 uHalf;
uniform float uScan;
uniform float uGold;
uniform float uGrid;
uniform float uBack;
uniform float uFade;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  // distance to each pair of face planes: the smallest is the face we are on, the middle one is the nearest edge
  vec3 d = uHalf - abs(vLocal);
  float mn = min(d.x, min(d.y, d.z));
  float mx = max(d.x, max(d.y, d.z));
  float mid = d.x + d.y + d.z - mn - mx;
  float w = fwidth(mid);
  float edge = 1.0 - smoothstep(0.006, 0.006 + w * 1.6, mid);
  float halo = exp(-mid * 22.0);
  // the fine surface grid on the two in-face axes
  vec3 faceAxis = step(d, vec3(mn + 1e-5));
  vec3 gp = vLocal * uGrid;
  vec3 g = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec3(1e-4));
  float gl = min(min(mix(g.x, 9.0, faceAxis.x), mix(g.y, 9.0, faceAxis.y)), mix(g.z, 9.0, faceAxis.z));
  float grid = 1.0 - min(gl, 1.0);
  // fresnel rim, the scan band
  vec3 V = normalize(cameraPosition - vWorld);
  float fr = pow(1.0 - abs(dot(V, normalize(vNormalW))), 2.2);
  float sb = exp(-pow((vWorld.y - uScan) * 6.0, 2.0));
  // gold inlay on the top face: an inset square outline + a small centre square
  float top = faceAxis.y * step(0.0, vLocal.y);
  vec2 q = abs(vLocal.xz) / uHalf.xz;
  float sq = max(q.x, q.y);
  float ring = 1.0 - smoothstep(0.0, fwidth(sq) * 1.5 + 0.004, abs(sq - 0.64));
  float dot_ = 1.0 - smoothstep(0.12, 0.12 + fwidth(sq) * 1.5, sq);
  float inlay = top * (ring + dot_ * 0.7) * uGold;
  vec3 col = CANVAS * 0.9 + SHADOW * grid * 0.42 + TEAL * fr * 0.22 + TEAL * sb * 0.42 + CREAM * edge * 0.9
    + CREAM * halo * 0.08 + GOLD * inlay * 0.85 + TEAL * sb * edge * 0.25;
  float a = 0.36 + fr * 0.22 + grid * 0.14 + sb * 0.22 + edge * 0.64 + inlay * 0.6;
  col *= mix(1.0, 0.5, uBack);
  a *= mix(1.0, 0.55, uBack);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uFade);
}
`;

const FLOOR_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const FLOOR_FRAG = /* glsl */ `
${GLSL_PALETTE}
uniform float uTime;
uniform float uFade;
varying vec2 vP;
void main() {
  float r = length(vP);
  float rr = r / 0.9;
  float ring = 1.0 - min(abs(fract(rr - 0.5) - 0.5) / max(fwidth(rr), 1e-4), 1.0);
  vec2 gp = vP / 0.45;
  vec2 gg = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
  float grid = 1.0 - min(min(gg.x, gg.y), 1.0);
  float ang = atan(vP.y, vP.x) / 6.2831853 + 0.5;
  float sw = fract(ang - uTime * 0.05);
  float sweep = pow(sw, 28.0) * smoothstep(0.6, 2.4, r) * 0.6;
  float fade = 1.0 - smoothstep(2.2, 8.5, r);
  float pool = exp(-r * r * 0.32);
  vec3 col = SHADOW * grid * 0.16 + SHADOW * ring * 0.3 + TEAL * pool * 0.14 + TEAL * sweep * 0.2;
  gl_FragColor = vec4(col * fade * uFade, 1.0);
}
`;

const SCAN_FRAG = /* glsl */ `
${GLSL_PALETTE}
uniform float uFade;
uniform float uLife;
varying vec2 vP;
void main() {
  // a square scan frame slightly larger than the tiles + a soft fill (iso-aligned like the logo)
  vec2 q = abs(vP) / 1.12;
  float sq = max(q.x, q.y);
  float frame = 1.0 - smoothstep(0.0, fwidth(sq) * 1.6, abs(sq - 1.0));
  float fill = (1.0 - smoothstep(0.2, 1.0, sq)) * 0.10;
  gl_FragColor = vec4(TEAL * (frame * 0.42 + fill) * uLife * uFade * step(sq, 1.08), 1.0);
}
`;

const PART_VERT = /* glsl */ `
${GLSL_PALETTE}
attribute vec4 aOrb;   // radius, angle0, height, angular speed
attribute vec2 aKind;  // colour (0 cream, 1 teal, 2 gold), tilt
uniform float uTime;
uniform float uDpr;
varying vec3 vCol;
varying float vA;
void main() {
  float ang = aOrb.y + uTime * aOrb.w;
  vec3 p = vec3(cos(ang) * aOrb.x, aOrb.z + sin(uTime * 0.6 + aOrb.y * 3.0) * 0.06, sin(ang) * aOrb.x);
  float ct = cos(aKind.y), st = sin(aKind.y);
  p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = mix(2.0, 4.2, fract(aOrb.y * 7.31));
  gl_PointSize = size * uDpr * clamp(9.0 / -mv.z, 0.5, 3.0);
  vCol = aKind.x < 0.5 ? CREAM : (aKind.x < 1.5 ? TEAL : GOLD);
  vA = 0.5 + 0.5 * sin(uTime * 1.7 + aOrb.y * 11.0);
}
`;
const PART_FRAG = /* glsl */ `
uniform float uFade;
varying vec3 vCol;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  gl_FragColor = vec4(vCol * a * (0.45 + 0.55 * vA) * uFade, 1.0);
}
`;

type SlabUniforms = { uHalf: { value: THREE.Vector3 }; uScan: { value: number }; uGold: { value: number }; uGrid: { value: number }; uBack: { value: number }; uFade: { value: number } };

export function createHomeStage(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean; lowPower: boolean }): HomeStage | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.lowPower, alpha: false, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  const reduce = opts.reducedMotion;
  let dprCap = opts.lowPower ? 1.25 : 1.75;
  let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x10151d, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
  const target = new THREE.Vector3(0, 0.85, 0);
  const fade = { value: 0 };
  const time = { value: 0 };
  const scan = { value: 0.5 };
  const disposables: { dispose: () => void }[] = [];

  // ---------------- the monument
  const monument = new THREE.Group();
  scene.add(monument);
  const slab = (half: THREE.Vector3, gold: number, grid: number) => {
    const geo = new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2);
    disposables.push(geo);
    const mk = (back: boolean) => {
      const u: SlabUniforms = { uHalf: { value: half }, uScan: scan, uGold: { value: gold }, uGrid: { value: grid }, uBack: { value: back ? 1 : 0 }, uFade: fade };
      const m = new THREE.ShaderMaterial({ vertexShader: SLAB_VERT, fragmentShader: SLAB_FRAG, uniforms: u, transparent: true, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide });
      disposables.push(m);
      return m;
    };
    const g = new THREE.Group();
    const back = new THREE.Mesh(geo, mk(true));
    back.renderOrder = 1;
    const front = new THREE.Mesh(geo, mk(false));
    front.renderOrder = 2;
    g.add(back, front);
    return g;
  };
  // the two logo tiles: lower-front and upper-back (stacked, overlapping at a corner, like the brief cover)
  const tileHalf = new THREE.Vector3(0.82, 0.19, 0.82);
  const lower = slab(tileHalf, 0.55, 5);
  lower.position.set(0.45, 0.78, 0.45);
  const upper = slab(tileHalf, 1, 5);
  upper.position.set(-0.45, 1.42, -0.45);
  const tiles = new THREE.Group();
  tiles.add(lower, upper);
  monument.add(tiles);
  // plinth
  const plinth = slab(new THREE.Vector3(1.4, 0.06, 1.4), 0, 9);
  plinth.position.y = 0.06;
  monument.add(plinth);

  // gold + shadow ticks on a ring around the plinth (one LineSegments)
  {
    const N = 72;
    const pos = new Float32Array(N * 6);
    const col = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const major = i % 6 === 0;
      const r0 = 2.15;
      const r1 = major ? 2.42 : 2.27;
      pos.set([Math.cos(a) * r0, 0.02, Math.sin(a) * r0, Math.cos(a) * r1, 0.02, Math.sin(a) * r1], i * 6);
      const c = major ? [0.949, 0.753, 0.42] : [0.337 * 0.8, 0.4 * 0.8, 0.459 * 0.8];
      col.set([...c, ...c], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 });
    disposables.push(geo, mat);
    const ticks = new THREE.LineSegments(geo, mat);
    ticks.name = "ticks";
    scene.add(ticks);
  }

  // floor (additive)
  {
    const geo = new THREE.PlaneGeometry(20, 20);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: { uTime: time, uFade: fade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    disposables.push(geo, mat);
    const floor = new THREE.Mesh(geo, mat);
    floor.renderOrder = 0;
    scene.add(floor);
  }

  // the teal scanning plane (moves with the scan uniform)
  const scanLife = { value: 1 };
  const scanPlane = (() => {
    const geo = new THREE.PlaneGeometry(2.6, 2.6);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ vertexShader: FLOOR_VERT.replace("vP = w.xz;", "vP = position.xz;"), fragmentShader: SCAN_FRAG, uniforms: { uFade: fade, uLife: scanLife }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    disposables.push(geo, mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 3;
    monument.add(m);
    return m;
  })();

  // orbiting particles: three bands (cream wide, teal tilted, gold inner)
  {
    const N = opts.lowPower ? 320 : 640;
    const orb = new Float32Array(N * 4);
    const kind = new Float32Array(N * 2);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const band = i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2;
      const r = band === 0 ? 2.1 + rnd() * 1.1 : band === 1 ? 1.7 + rnd() * 0.4 : 1.25 + rnd() * 0.25;
      const h = band === 0 ? 0.2 + rnd() * 2.6 : band === 1 ? 1.0 + (rnd() - 0.5) * 0.25 : 1.9 + (rnd() - 0.5) * 0.2;
      const sp = (band === 0 ? 0.05 + rnd() * 0.08 : band === 1 ? 0.22 + rnd() * 0.06 : -0.3 - rnd() * 0.08) * (rnd() < 0.1 ? 1.6 : 1);
      orb.set([r, rnd() * Math.PI * 2, h, sp], i * 4);
      kind.set([band === 0 ? (rnd() < 0.8 ? 0 : 1) : band === 1 ? 1 : 2, band === 1 ? 0.32 : band === 2 ? -0.12 : 0], i * 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute("aOrb", new THREE.BufferAttribute(orb, 4));
    geo.setAttribute("aKind", new THREE.BufferAttribute(kind, 2));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 5);
    const mat = new THREE.ShaderMaterial({ vertexShader: PART_VERT, fragmentShader: PART_FRAG, uniforms: { uTime: time, uDpr: { value: dpr }, uFade: fade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    disposables.push(geo, mat);
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 4;
    pts.name = "particles";
    monument.add(pts);
  }
  const partMat = (monument.getObjectByName("particles") as THREE.Points).material as THREE.ShaderMaterial;
  const ticks = scene.getObjectByName("ticks")!;

  // ---------------- camera rig (spherical around the target; all eased, no allocations)
  const rig = { dist: 9, distK: 1, fov: 32, az: Math.PI / 4, el: 0.36 };
  const ptr = { x: 0, y: 0, cx: 0, cy: 0 };
  let W = 1;
  let H = 1;
  let focus = { x: 0.5, y: 0.5 };
  let baseDist = 9;
  const fit = () => {
    // fit a sphere of radius R in the smaller of the two fields of view
    const R = 3.3;
    const vf = THREE.MathUtils.degToRad(32) / 2;
    const hf = Math.atan(Math.tan(vf) * (W / H));
    baseDist = R / Math.sin(Math.min(vf, hf));
    // tall screens: the monument has the top half, so let it be a little larger than the strict fit
    if (W / H < 0.9) baseDist *= 0.86;
  };
  const place = () => {
    const d = baseDist * rig.distK;
    const az = rig.az + ptr.cx * 0.12;
    const el = rig.el + ptr.cy * 0.06;
    camera.position.set(target.x + Math.cos(el) * Math.sin(az) * d, target.y + Math.sin(el) * d, target.z + Math.cos(el) * Math.cos(az) * d);
    camera.lookAt(target);
    if (camera.fov !== rig.fov) {
      camera.fov = rig.fov;
      camera.updateProjectionMatrix();
    }
  };

  // ---------------- loop
  let active = true;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  let spin = 0;
  let slow = 0;
  let frames = 0;
  let dirty = true;
  let tweening = 0;
  const frame = (now: number) => {
    raf = 0;
    if (!active) return;
    const raw = now - last;
    const dt = Math.min(0.05, Math.max(0, raw / 1000));
    last = now;
    // FPS governor: two slow-frame streaks drop the DPR one step (never below 1)
    if (++frames > 30) {
      slow = raw > 22 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 20 && dpr > 1) {
        slow = 0;
        dprCap = Math.max(1, dpr * 0.8);
        dpr = dprCap;
        renderer.setPixelRatio(dpr);
        renderer.setSize(W, H, false);
        partMat.uniforms.uDpr.value = dpr;
      }
    }
    const k = 1 - Math.exp(-4 * dt);
    ptr.cx += (ptr.x - ptr.cx) * k;
    ptr.cy += (ptr.y - ptr.cy) * k;
    if (!reduce) {
      t += dt;
      time.value = t;
      spin += dt * 0.16;
      monument.rotation.y = spin;
      ticks.rotation.y = -spin * 0.35;
      tiles.position.y = Math.sin(t * 0.8) * 0.05;
      // scan: up through the monument, a pause below, again (one smooth period)
      const ph = (t % 4.2) / 4.2;
      scan.value = -0.2 + ph * 2.9;
      scanPlane.position.y = scan.value;
      scanLife.value = Math.sin(Math.min(1, ph) * Math.PI);
    }
    // parallax tilt toward the pointer
    monument.rotation.x = ptr.cy * 0.05;
    monument.rotation.z = -ptr.cx * 0.05;
    place();
    renderer.render(scene, camera);
    dirty = false;
    const settled = Math.abs(ptr.x - ptr.cx) < 0.001 && Math.abs(ptr.y - ptr.cy) < 0.001;
    if (!reduce || tweening > 0 || !settled || dirty) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    dirty = true;
    if (!raf && active) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  const tween = (vars: gsap.TweenVars, obj: object) =>
    new Promise<void>((resolve) => {
      tweening++;
      kick();
      gsap.to(obj, {
        ...vars,
        onComplete: () => {
          tweening--;
          kick();
          resolve();
        },
      });
    });

  return {
    setPointer(x, y) {
      ptr.x = Math.max(-1, Math.min(1, x));
      ptr.y = Math.max(-1, Math.min(1, y));
      kick();
    },
    setSize(w, h, f) {
      W = Math.max(1, w);
      H = Math.max(1, h);
      focus = f;
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      // shift the projection so the target sits at `focus` (fraction of the viewport)
      camera.setViewOffset(W, H, -(focus.x - 0.5) * W, -(focus.y - 0.5) * H, W, H);
      fit();
      camera.updateProjectionMatrix();
      kick();
    },
    intro() {
      if (reduce) {
        fade.value = 1;
        kick();
        return Promise.resolve();
      }
      // start inside the monument with a wide lens, pull back out of it (continuing the push through the CRT glass)
      rig.distK = 0.16;
      rig.fov = 74;
      fade.value = 0;
      return Promise.all([
        tween({ distK: 1, fov: 32, duration: 1.6, ease: "expo.out" }, rig),
        tween({ value: 1, duration: 0.7, ease: "power2.out" }, fade),
      ]).then(() => undefined);
    },
    dive(onMid) {
      if (reduce) {
        onMid();
        return Promise.resolve();
      }
      let fired = false;
      return new Promise<void>((resolve) => {
        tweening++;
        kick();
        gsap
          .timeline({
            onComplete: () => {
              tweening--;
              resolve();
            },
            onUpdate() {
              if (!fired && this.progress() > 0.42) {
                fired = true;
                onMid();
              }
            },
          })
          .to(rig, { distK: 0.1, fov: 84, el: 0.62, duration: 0.95, ease: "power3.in" }, 0)
          .to(fade, { value: 0.25, duration: 0.5, ease: "power1.in" }, 0.45);
      });
    },
    setActive(on) {
      active = on;
      if (on) kick();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    dispose() {
      active = false;
      cancelAnimationFrame(raf);
      gsap.killTweensOf(rig);
      gsap.killTweensOf(fade);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
