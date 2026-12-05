import * as THREE from "three";
import { paintCard, vibeMark, type AdCard } from "@/features/terrace/ads/content";
import type { LiveRoom } from "@/lib/rooms";
import type { SponsorSlotDTO, SponsorsPayload } from "@/features/launches/sponsor-types";
import type { DomeInfo, Quality, WorldUniforms } from "./shared";

/**
 * Three elegant blimps on slow elliptical orbits around the dome, each with a conforming LED ad panel on
 * both flanks (T-6's paintCard: sponsor rotation, brand colours, "Advertise here"), red/green/white
 * navigation lights blinking at night and a gentle bob.
 *
 * Kevin's rule (nothing covers a storefront): in the iso view an object at height h hides what lies
 * h·cot(30°) behind it, so each orbit is an ellipse whose front pass (toward the camera) is far enough out
 * that the blimp's image lands on the bay IN FRONT of the dome, and whose side passes clear the dome
 * laterally. Draw calls: hulls 1 + panels 1 (both instanced, cards in one canvas atlas) + nav lights 1.
 */
export type Blimps = {
  group: THREE.Group;
  update: (dt: number, t: number) => void;
  setSponsors: (s: SponsorsPayload | SponsorSlotDTO[] | null) => void;
  setRooms: (rooms: LiveRoom[]) => void;
  setQuality: (q: Quality) => void;
  /** any blimp inside the frustum (frames are only needed while one is on screen) */
  inView: (f: THREE.Frustum) => boolean;
  /** the current card pool (sponsors, DEMO brands, "Advertise here") */
  cards: () => AdCard[];
  /** ad panel under the ray -> the card's store slug (null = "Advertise here") */
  pick: (ray: THREE.Raycaster) => { slug: string | null; blimp: number } | null;
  dispose: () => void;
};

const LEN = 10.5; // hull length (~52 m)
const RAD = 1.35;
const ROTATE_MS = 9000;
const COT30 = 1 / Math.tan(Math.PI / 6);
const CAM_DIR = Math.PI / 4; // the default iso camera looks from +x +z

function hullRadius(x: number) {
  const f = x / (LEN / 2);
  // fuller nose, tapering tail
  const k = f > 0 ? Math.sqrt(Math.max(0, 1 - f * f)) : Math.pow(Math.max(0, 1 - f * f), 0.62);
  return RAD * k;
}

function hullGeometry(): THREE.BufferGeometry {
  // lathe around +x: profile points (r, x)
  const pts: THREE.Vector2[] = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const x = -LEN / 2 + (LEN * i) / N;
    pts.push(new THREE.Vector2(Math.max(0.001, hullRadius(x)), x));
  }
  const lathe = new THREE.LatheGeometry(pts, 24);
  lathe.rotateZ(-Math.PI / 2); // lathe axis y -> x
  const parts: THREE.BufferGeometry[] = [lathe.toNonIndexed()];
  lathe.dispose();
  // tail fins (cross)
  const fin = (rot: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(2.2, 0);
    s.lineTo(2.6, 1.5);
    s.lineTo(1.2, 1.5);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
    g.translate(0, 0, -0.04);
    g.translate(-LEN / 2 + 0.1, 0.55, 0);
    g.rotateX(rot);
    return g.toNonIndexed();
  };
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) parts.push(fin(r));
  // gondola
  const gon = new THREE.CapsuleGeometry(0.32, 2.0, 4, 10).rotateZ(Math.PI / 2).translate(0.8, -RAD - 0.12, 0).toNonIndexed();
  parts.push(gon);
  const cols: [number, number, number][] = [
    [0.93, 0.94, 0.95],
    [0.2, 0.24, 0.3],
    [0.2, 0.24, 0.3],
    [0.2, 0.24, 0.3],
    [0.2, 0.24, 0.3],
    [0.16, 0.18, 0.22],
  ];
  const pos: number[] = [],
    nrm: number[] = [],
    col: number[] = [];
  parts.forEach((p, i) => {
    p.computeVertexNormals();
    const a = p.attributes.position.array as Float32Array;
    pos.push(...a);
    nrm.push(...(p.attributes.normal.array as Float32Array));
    for (let k = 0; k < a.length / 3; k++) col.push(...cols[i]);
    p.dispose();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** panel conforming to the hull flank on both sides, u along the hull; side B mirrors u so text reads */
function panelGeometry(): THREE.BufferGeometry {
  const X0 = -3.4,
    X1 = 3.4;
  const A = 0.62; // half angle (rad) of the panel around the flank
  const NX = 16,
    NA = 6;
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= NX; i++) {
      const x = X0 + ((X1 - X0) * i) / NX;
      const r = hullRadius(x) + 0.05;
      for (let j = 0; j <= NA; j++) {
        const a = -A + (2 * A * j) / NA;
        pos.push(x, Math.sin(a) * r, side * Math.cos(a) * r);
        uv.push(side > 0 ? i / NX : 1 - i / NX, j / NA);
      }
    }
    for (let i = 0; i < NX; i++)
      for (let j = 0; j < NA; j++) {
        const a = base + i * (NA + 1) + j,
          b = a + NA + 1;
        if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function buildBlimps(dome: DomeInfo, u: WorldUniforms, opts: { quality: Quality; rooms: LiveRoom[]; requestRender: () => void }): Blimps {
  const group = new THREE.Group();
  group.name = "vt-world-blimps";
  const C = new THREE.Vector3(dome.cx, 0, dome.cz);
  const R = dome.R;
  let quality = opts.quality;
  let rooms = opts.rooms;
  let sponsors: SponsorSlotDTO[] = [];
  let disposed = false;

  // orbits: lateral semi-axis b (screen left/right), front/back semi-axis a: the front pass lands in front
  const orbits = [0, 1, 2].map((i) => {
    const h = 12 + i * 4.5;
    const b = R + 11 + i * 4;
    const front = R + h * COT30 + RAD + 6;
    const back = R + 14 + i * 5;
    return { h, b, front, back, speed: (0.022 - i * 0.004) * (i === 1 ? -1 : 1), phase: (i * Math.PI * 2) / 3 + 0.6 };
  });

  const hullGeo = hullGeometry();
  const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 });
  hullMat.name = "vt-world-blimp";
  const hulls = new THREE.InstancedMesh(hullGeo, hullMat, 3);
  hulls.name = "world-blimps";
  hulls.frustumCulled = false;
  group.add(hulls);

  // ad panels: ONE instanced mesh, the three cards in three rows of one canvas atlas
  const panelGeo = panelGeometry();
  const rowW = quality === "low" ? 512 : 768;
  const rowH = rowW / 4;
  const atlas = document.createElement("canvas");
  atlas.width = rowW;
  atlas.height = rowH * 3;
  const rowCv = document.createElement("canvas");
  rowCv.width = rowW;
  rowCv.height = rowH;
  const atlasTex = new THREE.CanvasTexture(atlas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 4;
  panelGeo.setAttribute("aRow", new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
  const panelMat = new THREE.MeshBasicMaterial({ map: atlasTex, toneMapped: false });
  panelMat.name = "vt-world-blimp-ad";
  panelMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aRow;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv.y = (vMapUv.y + 2.0 - aRow) / 3.0;");
  };
  panelMat.customProgramCacheKey = () => "vt-world-blimp-ad";
  const panelMesh = new THREE.InstancedMesh(panelGeo, panelMat, 3);
  panelMesh.name = "world-blimp-ads";
  panelMesh.frustumCulled = false;
  group.add(panelMesh);
  const panels = orbits.map(() => ({ card: null as AdCard | null }));

  // navigation lights: port red, starboard green (fin tips), white strobe under the gondola
  const LIGHTS: [number, number, number, number][] = [
    [-LEN / 2 + 2.4, 0.55, 2.05, 0], // red: +z fin tip (port when flying +x... close enough)
    [-LEN / 2 + 2.4, 0.55, -2.05, 1], // green
    [0.8, -RAD - 0.48, 0, 2], // white strobe
    [LEN / 2 - 0.05, 0, 0, 2],
  ];
  const navGeo = new THREE.BufferGeometry();
  const navPos = new Float32Array(orbits.length * LIGHTS.length * 3);
  const navKind = new Float32Array(orbits.length * LIGHTS.length);
  orbits.forEach((_, i) => LIGHTS.forEach((l, k) => (navKind[i * LIGHTS.length + k] = l[3])));
  navGeo.setAttribute("position", new THREE.BufferAttribute(navPos, 3));
  navGeo.setAttribute("aKind", new THREE.BufferAttribute(navKind, 1));
  const viewH = { value: 900 };
  const navMat = new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uViewH: viewH },
    vertexShader: /* glsl */ `
      attribute float aKind; uniform float uTime; uniform float uViewH; varying float vKind; varying float vOn;
      void main() {
        vKind = aKind;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float s = aKind > 1.5 ? 0.9 : 0.6;
        float px = projectionMatrix[3][3] > 0.5 ? s * projectionMatrix[1][1] * uViewH * 0.5 : s * projectionMatrix[1][1] * uViewH * 0.5 / max(0.1, -mv.z);
        gl_PointSize = clamp(px, 2.0, 24.0);
        float t = fract(uTime * 0.8 + position.x * 0.01);
        vOn = aKind > 1.5 ? step(0.9, t) : 0.55 + 0.45 * step(0.5, fract(uTime * 0.5));
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; varying float vKind; varying float vOn;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(1.0, 0.0, d); core *= core;
        vec3 c = vKind < 0.5 ? vec3(1.0, 0.12, 0.08) : vKind < 1.5 ? vec3(0.15, 1.0, 0.3) : vec3(1.0);
        float a = core * vOn * (0.25 + 0.75 * uNight);
        if (a < 0.01) discard;
        gl_FragColor = vec4(c * a * 1.6, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const nav = new THREE.Points(navGeo, navMat);
  nav.name = "world-blimp-lights";
  nav.frustumCulled = false;
  nav.renderOrder = 4;
  nav.onBeforeRender = (r) => {
    viewH.value = r.getDrawingBufferSize(_sz).y;
  };
  group.add(nav);

  /* ---------------- motion (no allocations) ---------------- */
  const _sz = new THREE.Vector2();
  const spots = orbits.map(() => new THREE.Sphere(new THREE.Vector3(), LEN * 0.6));
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const _s = new THREE.Vector3(1, 1, 1);
  const _v = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _X = new THREE.Vector3(1, 0, 0);
  const ca = Math.cos(CAM_DIR),
    sa = Math.sin(CAM_DIR);
  /** position on orbit i at angle th: local frame (f = toward camera, l = lateral) */
  const at = (o: (typeof orbits)[number], th: number, t: number, out: THREE.Vector3) => {
    const c = Math.cos(th),
      s = Math.sin(th);
    const f = c > 0 ? c * o.front : c * o.back;
    const l = s * o.b;
    // f along (ca, sa), l along (-sa, ca)
    out.set(C.x + f * ca - l * sa, o.h + Math.sin(t * 0.45 + o.phase * 3) * 0.35, C.z + f * sa + l * ca);
    return out;
  };
  function place(t: number) {
    orbits.forEach((o, i) => {
      const th = o.phase + t * o.speed;
      at(o, th, t, _p);
      spots[i].center.copy(_p);
      at(o, th + 0.01 * Math.sign(o.speed), t, _v);
      _fwd.subVectors(_v, _p).setY(0).normalize();
      _q.setFromUnitVectors(_X, _fwd);
      _q2.setFromAxisAngle(_X, Math.sin(t * 0.35 + i) * 0.03);
      _q.multiply(_q2);
      _m.compose(_p, _q, _s);
      hulls.setMatrixAt(i, _m);
      panelMesh.setMatrixAt(i, _m);
      for (let k = 0; k < LIGHTS.length; k++) {
        _v.set(LIGHTS[k][0], LIGHTS[k][1], LIGHTS[k][2]).applyMatrix4(_m);
        const o3 = (i * LIGHTS.length + k) * 3;
        navPos[o3] = _v.x;
        navPos[o3 + 1] = _v.y;
        navPos[o3 + 2] = _v.z;
      }
    });
    hulls.instanceMatrix.needsUpdate = true;
    panelMesh.instanceMatrix.needsUpdate = true;
    nav.visible = quality !== "low" || u.uNight.value > 0.15;
    navGeo.attributes.position.needsUpdate = true;
  }
  place(0);

  /* ---------------- ad content (T-6 cards, rotating) ---------------- */
  const logos = new Map<string, HTMLImageElement>();
  const logoFor = (slug: string) => {
    const hit = logos.get(slug);
    if (hit) return hit;
    const src = rooms.find((r) => r.slug === slug)?.profile.brand?.logo;
    if (!src || typeof Image === "undefined") return null;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => !disposed && paint(true);
    img.src = src;
    logos.set(slug, img);
    return img;
  };
  function pool(t: number): AdCard[] {
    const seen = new Set<string>();
    const out: AdCard[] = [];
    for (const s of sponsors) {
      if (Date.parse(s.startsAt) > t || Date.parse(s.endsAt) <= t || seen.has(s.roomSlug)) continue;
      seen.add(s.roomSlug);
      out.push({ type: "sponsor", key: s.id, slug: s.roomSlug, name: s.roomName, line: s.headline || s.tagline || "", brand: s.brand || "#F2C06B", accent: s.accent, demo: s.isDemo, logo: null });
    }
    // no bookings yet: the mall's own brands as DEMO cards so the sky is not all "Advertise here"
    if (!out.length)
      for (const r of rooms.slice(0, 10))
        out.push({ type: "sponsor", key: `demo-${r.slug}`, slug: r.slug, name: r.profile.name, line: r.profile.tagline || "", brand: r.profile.brand?.primary || "#F2C06B", accent: r.profile.brand?.accent ?? null, demo: true, logo: null });
    out.push({ type: "advertise", key: "advertise" });
    return out;
  }
  function paint(force = false) {
    if (disposed) return;
    const t = Date.now();
    const tick = quality === "low" ? 0 : Math.floor(t / ROTATE_MS);
    const p = pool(t);
    let changed = false;
    panels.forEach((pn, i) => {
      const card = p[(tick + i * Math.max(1, Math.floor(p.length / 3))) % p.length];
      if (card.type === "sponsor") card.logo = logoFor(card.slug);
      const key = (c: AdCard | null) => (c ? c.key + (c.type === "sponsor" && c.logo?.complete ? "+logo" : "") : "");
      if (!force && key(pn.card) === key(card)) return;
      pn.card = card;
      paintCard(rowCv, card, { led: quality !== "low" });
      const g = atlas.getContext("2d")!;
      g.clearRect(0, i * rowH, rowW, rowH);
      g.drawImage(rowCv, 0, i * rowH);
      changed = true;
    });
    if (changed) {
      atlasTex.needsUpdate = true;
      opts.requestRender();
    }
  }
  vibeMark(() => !disposed && paint(true));
  paint(true);
  let timer: ReturnType<typeof setInterval> | null = null;
  const schedule = () => {
    if (timer) clearInterval(timer);
    timer = quality === "low" ? null : setInterval(() => !document.hidden && paint(), 1000);
  };
  schedule();

  return {
    group,
    update(_dt, t) {
      place(t);
    },
    setSponsors(s) {
      sponsors = !s ? [] : Array.isArray(s) ? s : [...(s.billboard ?? []), ...(s.tourStops ?? []), ...(s.ads ?? [])];
      paint(true);
    },
    setRooms(r) {
      rooms = r;
      paint(true);
    },
    setQuality(q) {
      quality = q;
      schedule();
      paint(true);
    },
    cards: () => pool(Date.now()),
    inView: (f) => spots.some((sp) => f.intersectsSphere(sp)),
    pick(ray) {
      // the panel, else the hull itself: the card on its flank
      const h = ray.intersectObject(panelMesh, false)[0] ?? ray.intersectObject(hulls, false)[0];
      if (h && h.instanceId !== undefined) {
        const c = panels[h.instanceId].card;
        return { slug: c?.type === "sponsor" ? c.slug : null, blimp: h.instanceId };
      }
      return null;
    },
    dispose() {
      disposed = true;
      if (timer) clearInterval(timer);
      group.removeFromParent();
      hullGeo.dispose();
      hullMat.dispose();
      hulls.dispose();
      panelGeo.dispose();
      atlasTex.dispose();
      panelMat.dispose();
      panelMesh.dispose();
      navGeo.dispose();
      navMat.dispose();
    },
  };
}
