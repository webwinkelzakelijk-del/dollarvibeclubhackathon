import * as THREE from "three";
import { drawMark } from "./screen";

/**
 * Entrance details (T-6, Kevin's entrance review): what makes the gate read as a real, premium mall entrance
 * and makes it obvious WHERE to enter.
 *   - ENTER plaque on the doors (gold border, gently pulsing, fades as the doors open) + hover outline on the
 *     door opening + an animated chevron light path from the forecourt up the steps to the doors
 *   - polished canopy over the doors with recessed downlights
 *   - flagpoles with Vibe Tribe banners flanking the arch, a wayfinding pylon (Open 24/7), EST. 2026 /
 *     OPEN 24/7 plaques on the arch legs, a welcome mat, a granite kerb, flower beds, bins, a bike rack,
 *     a display-window wing with the brand posters, warm wall-washers on the arch legs
 *   - wet-look forecourt at night (the paving's roughness drops after dark)
 * Local entrance frame (see entrance.ts): +Z outward (toward the camera), +X screen right, 1 unit = 5 m.
 */
export type DetailDims = {
  legIn: number;
  legOut: number;
  Y0: number;
  FY: number;
  archZ1: number;
  doorU: number;
  doorH: number;
  doorTop: number;
  podW: number;
  podFront: number;
  fcFront: number;
  FD: number;
  xL: number;
  xR: number;
  panelW: number;
  diamond: { c: number; h: number };
};
export type DetailMats = { alu: THREE.Material; steel: THREE.Material; gold: THREE.Material; concrete: THREE.Material; granite: THREE.Material; wood: THREE.Material; plant: THREE.Material; glass: THREE.Material };
export type Poster = { name: string; color: string; accent?: string | null };
export type EntranceDetails = {
  /** objects of the tall layer (fade with the portal's reveal) */
  tall: THREE.Object3D[];
  tallMats: THREE.Material[];
  update(dt: number, t: number, doorT: number, reveal: number): boolean;
  setNight(n: number): void;
  setHover(on: boolean): void;
  setPosters(list: Poster[]): void;
  dispose(): void;
};

const GOLD = "#f2c06b";
const TEAL = "#72c6bd";
const INK = "#10151d";
const WARM = "#ffd9a0";
const FONT = `"Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;

type Box = [number, number, number, number, number, number];
function boxGeo([x0, y0, z0, x1, y1, z1]: Box) {
  const g = new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") n.deleteAttribute(k);
    return n;
  });
  let count = 0;
  for (const p of parts) count += p.getAttribute("position").count;
  const pos = new Float32Array(count * 3),
    nor = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  let o = 0;
  for (const p of parts) {
    const n = p.getAttribute("position").count;
    pos.set(p.getAttribute("position").array as Float32Array, o * 3);
    nor.set(p.getAttribute("normal").array as Float32Array, o * 3);
    const u = p.getAttribute("uv");
    if (u) uv.set(u.array as Float32Array, o * 2);
    o += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  parts.forEach((p) => p.dispose());
  list.forEach((p) => p.dispose());
  return g;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const t = new THREE.CanvasTexture(c ?? undefined);
  if (c) {
    c.width = w;
    c.height = h;
    draw(c.getContext("2d")!, w, h);
  }
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number) {
  let s = size;
  g.font = `${weight} ${s}px ${FONT}`;
  while (s > 8 && g.measureText(text).width > maxW) {
    s *= 0.94;
    g.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

export function buildEntranceDetails(group: THREE.Group, d: DetailDims, M: DetailMats, quality: "low" | "medium" | "high"): EntranceDetails {
  const disposers: (() => void)[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (disposers.push(() => x.dispose()), x);
  const add = (o: THREE.Object3D) => (group.add(o), o);
  const lowQ = quality === "low";
  const tall: THREE.Object3D[] = [];
  const tallMats: THREE.Material[] = [];
  const { legIn, legOut, Y0, FY, archZ1, doorU, doorH, doorTop, podW, podFront, fcFront, FD, xL, xR, panelW } = d;

  /* ------------------------------------------------ geometry buckets (one mesh per material) */
  const alu: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const concrete: THREE.BufferGeometry[] = [];
  const granite: THREE.BufferGeometry[] = [];
  const wood: THREE.BufferGeometry[] = [];
  const tallAlu: THREE.BufferGeometry[] = [];
  const warmLights: THREE.BufferGeometry[] = [];
  const tallWarm: THREE.BufferGeometry[] = [];
  const plantCols: { g: THREE.BufferGeometry; c: string }[] = [];
  const cyl = (r: number, h: number, x: number, y: number, z: number, seg = 12) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);

  /* ------------------------------------------------ canopy over the doors (tall layer) */
  {
    const cx = legIn - 0.09;
    // shallow + high: seen from the elevated camera a deep canopy would hide the top of the doors (ENTER plaque)
    const y0 = doorTop + 0.3,
      y1 = doorTop + 0.36;
    const z0 = doorU + 0.12,
      z1 = doorU + 0.58;
    tallAlu.push(boxGeo([-cx, y0, z0, cx, y1, z1]));
    // fascia lip + two tie rods back to the arch face
    tallAlu.push(boxGeo([-cx, y0 - 0.05, z1 - 0.03, cx, y1, z1]));
    for (const sx of [-1, 1]) {
      const a = new THREE.Vector3(sx * (cx - 0.25), y1, z1 - 0.06);
      const b = new THREE.Vector3(sx * (cx - 0.25), y1 + 0.55, doorU + 0.13);
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(0.014, 0.014, len, 8);
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)));
      tallAlu.push(g);
    }
    // recessed downlights (warm discs flush with the soffit)
    for (let x = -cx + 0.45; x <= cx - 0.44; x += (2 * cx - 0.9) / 4) for (const z of [(z0 + z1) / 2]) tallWarm.push(cyl(0.045, 0.006, x, y0 - 0.002, z, 14));
  }

  /* ------------------------------------------------ welcome mat (podium top, in front of the doors) */
  const matTex = own(
    canvas(1024, 384, (g, w, h) => {
      g.fillStyle = "#1a1d22";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#8a6a34";
      g.lineWidth = 10;
      g.strokeRect(22, 22, w - 44, h - 44);
      g.fillStyle = GOLD;
      fit(g, "WELCOME", 800, 150, w - 200);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("WELCOME", w / 2, h / 2 + 6);
    }),
  );
  const matMat = own(new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.95, metalness: 0 }));
  {
    const m = new THREE.Mesh(own(new THREE.PlaneGeometry(1.8, 0.62).rotateX(-Math.PI / 2)), matMat);
    m.position.set(0, Y0 + 0.004, doorU + 0.12 + 0.31);
    m.receiveShadow = true;
    add(m);
  }

  /* ------------------------------------------------ ENTER plaque on the doors + hover outline (tall layer) */
  const markImg = typeof Image !== "undefined" ? new Image() : null;
  const enterTex = own(canvas(1024, 320, (g, w, h) => drawEnter(g, w, h, null)));
  if (markImg) {
    markImg.onload = () => {
      const c = enterTex.image as HTMLCanvasElement;
      drawEnter(c.getContext("2d")!, c.width, c.height, markImg);
      enterTex.needsUpdate = true;
    };
    markImg.src = "/brand/mark-512.png";
  }
  const enterMat = own(new THREE.MeshBasicMaterial({ map: enterTex, transparent: true, depthWrite: false, toneMapped: false }));
  const enter = new THREE.Mesh(own(new THREE.PlaneGeometry(1.95, 0.61)), enterMat);
  enter.position.set(0, Y0 + 1.72, doorU + 0.1);
  enter.renderOrder = 6;
  enter.name = "entrance-enter-sign";
  add(enter);
  const hoverMat = own(new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  {
    const z = doorU + 0.085;
    const t = 0.035;
    const x = panelW + 0.04;
    const g = merge([boxGeo([-x - t, Y0, z - 0.01, -x, doorTop, z + 0.01]), boxGeo([x, Y0, z - 0.01, x + t, doorTop, z + 0.01]), boxGeo([-x - t, doorTop - t, z - 0.01, x + t, doorTop, z + 0.01])]);
    const m = new THREE.Mesh(own(g), hoverMat);
    m.renderOrder = 6;
    m.name = "entrance-door-outline";
    add(m);
    tall.push(m);
  }

  /* ------------------------------------------------ chevron light path to the doors (animated) */
  const chev: THREE.BufferGeometry[] = [];
  const idx: number[] = [];
  {
    const arm = 0.3,
      wdt = 0.06;
    const stops: { z: number; y: number }[] = [];
    for (let z = FD - 0.55; z > fcFront + 0.15; z -= 0.52) stops.push({ z, y: FY + 0.016 });
    for (const z of [podFront - 0.25, archZ1 + 0.45]) stops.push({ z, y: Y0 + 0.008 });
    stops.forEach((s, i) => {
      for (const sx of [-1, 1]) {
        const g = new THREE.BoxGeometry(arm, 0.006, wdt);
        g.applyMatrix4(new THREE.Matrix4().makeRotationY(sx * (Math.PI / 2 - 0.62)).setPosition((sx * arm * Math.sin(0.62 + 0.33)) / 2.2, s.y, s.z + 0.11));
        const n = g.index ? g.toNonIndexed() : g;
        chev.push(n);
        for (let k = 0; k < n.getAttribute("position").count; k++) idx.push(i);
      }
    });
  }
  const chevGeo = own(merge(chev));
  chevGeo.setAttribute("aIdx", new THREE.Float32BufferAttribute(idx, 1));
  const chevMat = own(
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(GOLD) }, uLevel: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aIdx; varying float vIdx;
        void main() { vIdx = aIdx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColor; uniform float uLevel; varying float vIdx;
        void main() {
          float w = 0.5 + 0.5 * cos(6.2832 * (uTime * 0.55 - vIdx * 0.11));
          float k = 0.3 + 0.7 * pow(w, 6.0);
          gl_FragColor = vec4(uColor * k * uLevel, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  const chevMesh = new THREE.Mesh(chevGeo, chevMat);
  chevMesh.renderOrder = 2;
  chevMesh.name = "entrance-light-path";
  add(chevMesh);

  /* ------------------------------------------------ plaques on the arch legs (tall layer) */
  const plaque = (text: string, sub: string, text2: string, sub2: string) =>
    own(
      canvas(2048, 340, (g, W, h) => {
        const w = W / 2;
        for (const [i, t, s] of [[0, text, sub], [1, text2, sub2]] as const) {
        g.save();
        g.translate(i * w, 0);
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "#3a2c18");
        grd.addColorStop(1, "#22190e");
        g.fillStyle = grd;
        rr(g, 0, 0, w, h, 26);
        g.fill();
        g.strokeStyle = GOLD;
        g.lineWidth = 9;
        rr(g, 14, 14, w - 28, h - 28, 18);
        g.stroke();
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = "#f6d391";
        fit(g, t, 800, 150, w - 120);
        g.fillText(t, w / 2, h * 0.44);
        g.fillStyle = "rgba(246,211,145,0.75)";
        fit(g, s, 600, 48, w - 140);
        g.fillText(s, w / 2, h * 0.78);
        g.restore();
        }
      }),
    );
  // both plaques in one texture (left half / right half) -> one mesh, one draw call
  const plaqueTex = plaque("EST. 2026", "VIBE TRIBE · TERRACE MALL", "OPEN 24/7", "EVERY DAY · ALL YEAR");
  const plaqueMat = own(new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35, metalness: 0.6, emissive: "#ffffff", emissiveMap: plaqueTex, emissiveIntensity: 0 }));
  const plaqueMats = [plaqueMat];
  tallMats.push(plaqueMat);
  {
    const halves = [-1, 1].map((sx, i) => {
      const g = new THREE.PlaneGeometry(1.05, 0.35);
      const uv = g.getAttribute("uv");
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 2);
      g.translate((sx * (legIn + legOut)) / 2, Y0 + 0.78, archZ1 + 0.13);
      return g;
    });
    const p = new THREE.Mesh(own(merge(halves)), plaqueMat);
    p.name = "entrance-plaques";
    add(p);
    tall.push(p);
  }

  /* ------------------------------------------------ flagpoles with Vibe Tribe banners, flanking the arch */
  const bannerTex = own(
    canvas(320, 900, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, "#17202c");
      grd.addColorStop(1, "#0d1219");
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = GOLD;
      g.fillRect(0, 0, w, 14);
      g.fillRect(0, h - 14, w, 14);
      drawMark(g, w / 2 - 110, 90, 220);
      g.textAlign = "center";
      g.fillStyle = GOLD;
      g.font = `800 64px ${FONT}`;
      g.fillText("VIBE", w / 2, 420);
      g.fillText("TRIBE", w / 2, 495);
      g.fillStyle = TEAL;
      g.font = `700 30px ${FONT}`;
      g.fillText("TERRACE", w / 2, 600);
      g.fillText("MALL", w / 2, 640);
    }),
  );
  const bannerMat = own(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }));
  const bannerGeos: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const x = sx * (legOut + 0.42);
    const z = archZ1 + 0.42;
    const top = Y0 + 3.6;
    steel.push(cyl(0.035, top - Y0, x, (Y0 + top) / 2, z, 10));
    steel.push(cyl(0.07, 0.08, x, Y0 + 0.04, z, 14));
    alu.push(new THREE.SphereGeometry(0.06, 12, 8).translate(x, top + 0.04, z));
    // crossarms + the vertical banner hanging outward (away from the arch)
    const bx0 = x + sx * 0.05,
      bx1 = x + sx * 0.6;
    for (const y of [top - 0.12, top - 1.62]) steel.push(boxGeo([Math.min(bx0, bx1), y - 0.012, z - 0.012, Math.max(bx0, bx1), y + 0.012, z + 0.012]));
    bannerGeos.push(new THREE.PlaneGeometry(0.52, 1.46).translate((bx0 + bx1) / 2, top - 0.87, z + 0.02));
  }
  {
    const b = new THREE.Mesh(own(merge(bannerGeos)), bannerMat);
    b.name = "entrance-banners";
    add(b);
  }

  /* ------------------------------------------------ wayfinding pylon (left of the promenade) */
  const pylonTex = own(
    canvas(512, 1400, (g, w, h) => {
      g.fillStyle = "#121820";
      g.fillRect(0, 0, w, h);
      g.fillStyle = GOLD;
      g.fillRect(0, 0, w, 10);
      drawMark(g, w / 2 - 95, 70, 190);
      g.textAlign = "center";
      g.fillStyle = "#f4f1e9";
      g.font = `800 66px ${FONT}`;
      g.fillText("VIBE TRIBE", w / 2, 370);
      g.fillStyle = TEAL;
      g.font = `700 38px ${FONT}`;
      g.fillText("TERRACE MALL", w / 2, 430);
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.fillRect(48, 480, w - 96, 3);
      const rows: [string, string][] = [
        ["↑", "Main entrance"],
        ["◆", "Tribe Center"],
        ["▲", "3 terraces of stores"],
        ["★", "10 brands · live launches"],
      ];
      g.textAlign = "left";
      rows.forEach(([i, t], k) => {
        const y = 570 + k * 110;
        g.fillStyle = GOLD;
        g.font = `800 50px ${FONT}`;
        g.fillText(i, 60, y);
        g.fillStyle = "#e6e2d8";
        g.font = `600 40px ${FONT}`;
        g.fillText(t, 130, y);
      });
      g.fillStyle = GOLD;
      rr(g, 48, 1080, w - 96, 200, 22);
      g.fill();
      g.fillStyle = INK;
      g.textAlign = "center";
      g.font = `800 70px ${FONT}`;
      g.fillText("OPEN 24/7", w / 2, 1170);
      g.font = `600 34px ${FONT}`;
      g.fillText("Mon – Sun · all day", w / 2, 1235);
    }),
  );
  const pylonMat = own(new THREE.MeshStandardMaterial({ map: pylonTex, roughness: 0.45, metalness: 0.1, emissive: "#ffffff", emissiveIntensity: 0 }));
  pylonMat.emissiveMap = pylonTex;
  {
    const x = -podW - 0.75,
      z = FD - 2.05,
      w = 0.56,
      h = 1.55;
    steel.push(boxGeo([x - w / 2 - 0.03, FY, z - 0.1, x + w / 2 + 0.03, FY + h + 0.06, z + 0.06]));
    granite.push(boxGeo([x - w / 2 - 0.08, FY, z - 0.14, x + w / 2 + 0.08, FY + 0.06, z + 0.1]));
    const f = new THREE.Mesh(own(new THREE.PlaneGeometry(w, w * (1400 / 512))), pylonMat);
    f.position.set(x, FY + 0.06 + (w * (1400 / 512)) / 2 + 0.0, z + 0.062);
    f.scale.y = (h - 0.02) / (w * (1400 / 512));
    add(f);
  }

  /* ------------------------------------------------ display-window wing with the brand posters (left of the arch) */
  let posterTex = own(canvas(1500, 700, (g, w, h) => drawPosters(g, w, h, [])));
  const posterMat = own(new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.6, metalness: 0, emissive: "#ffffff", emissiveMap: posterTex, emissiveIntensity: 0 }));
  {
    const x0 = xL + 1.05,
      x1 = -podW - 0.55;
    const z0 = -0.15,
      z1 = 0.32;
    const top = FY + 1.45;
    concrete.push(boxGeo([x0 - 0.06, FY, z0 - 0.1, x1 + 0.06, top + 0.1, z0]));
    alu.push(boxGeo([x0 - 0.06, top, z0, x1 + 0.06, top + 0.1, z1 + 0.04]));
    alu.push(boxGeo([x0 - 0.06, FY, z1 - 0.02, x1 + 0.06, FY + 0.18, z1 + 0.04]));
    for (const x of [x0 - 0.03, (x0 + x1) / 2, x1 + 0.03]) alu.push(boxGeo([x - 0.025, FY + 0.18, z1 - 0.02, x + 0.025, top, z1 + 0.02]));
    const glass = new THREE.Mesh(own(boxGeo([x0, FY + 0.18, z1 - 0.006, x1, top, z1])), M.glass);
    glass.renderOrder = 3;
    add(glass);
    const p = new THREE.Mesh(own(new THREE.PlaneGeometry(x1 - x0 - 0.1, top - FY - 0.36)), posterMat);
    p.position.set((x0 + x1) / 2, (FY + 0.18 + top) / 2, z0 + 0.02);
    add(p);
    // warm wall-washer strip under the cornice
    warmLights.push(boxGeo([x0, top - 0.025, z1 - 0.06, x1, top, z1 - 0.03]));
  }

  /* ------------------------------------------------ granite kerb, flower beds, bins, bike rack, washers */
  {
    const ch = 0.9;
    granite.push(boxGeo([xL + ch, FY, FD - 0.16, xR - ch, FY + 0.05, FD - 0.05]));
    // flower beds at the foot of the steps (both sides)
    const flowers = ["#e0565b", "#f2c06b", "#f08fb4", "#ffffff", "#b38df0"];
    for (const sx of [-1, 1]) {
      const xa = sx * 4.25,
        xb = sx * 5.15;
      const z0 = fcFront + 0.18,
        z1 = fcFront + 0.72;
      granite.push(boxGeo([Math.min(xa, xb), FY, z0, Math.max(xa, xb), FY + 0.16, z1]));
      plantCols.push({ g: boxGeo([Math.min(xa, xb) + 0.04, FY + 0.16, z0 + 0.04, Math.max(xa, xb) - 0.04, FY + 0.18, z1 - 0.04]), c: "#3b2f25" });
      let k = 0;
      for (let x = Math.min(xa, xb) + 0.12; x < Math.max(xa, xb) - 0.08; x += 0.13)
        for (let z = z0 + 0.12; z < z1 - 0.08; z += 0.13, k++) {
          plantCols.push({ g: new THREE.IcosahedronGeometry(0.07, 0).translate(x, FY + 0.22, z), c: k % 3 === 0 ? "#4f9a4b" : flowers[k % flowers.length] });
        }
    }
    // bins between the benches (left promenade)
    for (const z of [fcFront + 3.05]) {
      steel.push(cyl(0.11, 0.3, -podW - 1.6, FY + 0.15, z, 16));
      alu.push(cyl(0.12, 0.03, -podW - 1.6, FY + 0.31, z, 16));
    }
    // bike rack (front right): five hoops on a rail
    const bz = FD - 1.6;
    for (let i = 0; i < 5; i++) {
      const x = 6.75 + i * 0.32;
      const hoop = new THREE.TorusGeometry(0.16, 0.012, 6, 16, Math.PI);
      hoop.translate(x, FY + 0.02, bz);
      alu.push(hoop);
    }
    steel.push(boxGeo([6.55, FY, bz - 0.02, 6.75 + 4 * 0.32 + 0.2, FY + 0.02, bz + 0.02]));
    // warm wall-washers at the foot of the arch legs (light the gold from below)
    for (const sx of [-1, 1]) {
      const xa = sx * (legIn + 0.25),
        xb = sx * (legOut - 0.25);
      tallWarm.push(boxGeo([Math.min(xa, xb), Y0, archZ1 + 0.14, Math.max(xa, xb), Y0 + 0.025, archZ1 + 0.2]));
    }
  }

  /* ------------------------------------------------ build the meshes */
  const mesh = (list: THREE.BufferGeometry[], mat: THREE.Material, name: string, shadow = true) => {
    if (!list.length) return null;
    const m = new THREE.Mesh(own(merge(list)), mat);
    m.name = name;
    m.castShadow = shadow && !lowQ;
    m.receiveShadow = true;
    add(m);
    return m;
  };
  mesh(alu, M.alu, "entrance-detail-alu");
  mesh(steel, M.steel, "entrance-detail-steel");
  mesh(concrete, M.concrete, "entrance-detail-concrete");
  mesh(granite, M.granite, "entrance-detail-granite", false);
  mesh(wood, M.wood, "entrance-detail-wood");
  const tallAluMesh = mesh(tallAlu, M.alu, "entrance-canopy");
  if (tallAluMesh) tall.push(tallAluMesh);
  const warmMat = own(new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false }));
  mesh(warmLights, warmMat, "entrance-detail-washers", false);
  const tallWarmMat = own(new THREE.MeshBasicMaterial({ color: WARM, toneMapped: false, transparent: true }));
  tallMats.push(tallWarmMat);
  const tw = mesh(tallWarm, tallWarmMat, "entrance-canopy-lights", false);
  if (tw) tall.push(tw);
  {
    // flowers: vertex colours on the plant material
    const geos = plantCols.map(({ g, c }) => {
      const n = g.index ? g.toNonIndexed() : g;
      const col = new THREE.Color(c);
      const arr = new Float32Array(n.getAttribute("position").count * 3);
      for (let i = 0; i < arr.length; i += 3) arr.set([col.r, col.g, col.b], i);
      n.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      return n;
    });
    if (geos.length) {
      const g = merge(geos.map((x) => x.clone()));
      let off = 0;
      const colArr = new Float32Array(g.getAttribute("position").count * 3);
      for (const x of geos) {
        colArr.set(x.getAttribute("color").array as Float32Array, off);
        off += x.getAttribute("color").array.length;
      }
      geos.forEach((x) => x.dispose());
      g.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
      const m = new THREE.Mesh(own(g), M.plant);
      m.name = "entrance-flowers";
      add(m);
    }
  }
  tall.push(enter);
  tallMats.push(enterMat);

  /* ------------------------------------------------ state */
  let hover = false;
  let night = 0;
  return {
    tall,
    tallMats,
    update(dt, t, doorT, reveal) {
      chevMat.uniforms.uTime.value = t;
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
      const k = hover ? 1 : 0.86 + 0.14 * pulse;
      enterMat.color.setScalar(k * (0.92 + 0.06 * night));
      enter.scale.setScalar(hover ? 1.06 : 1 + 0.015 * pulse);
      enterMat.opacity = reveal * (1 - Math.min(1, doorT * 1.6));
      enter.visible = enterMat.opacity > 0.01;
      hoverMat.opacity = reveal * (hover ? 0.95 : 0) * (1 - doorT);
      chevMat.uniforms.uLevel.value = reveal * (0.55 + 0.4 * night);
      chevMesh.visible = reveal > 0.01;
      void dt;
      return !lowQ && reveal > 0.05;
    },
    setNight(n) {
      night = n;
      warmMat.color.set(WARM).multiplyScalar(0.55 + 0.4 * n);
      tallWarmMat.color.set(WARM).multiplyScalar(0.55 + 0.4 * n);
      for (const m of plaqueMats) m.emissiveIntensity = 0.12 * n;
      pylonMat.emissiveIntensity = 0.35 * n;
      posterMat.emissiveIntensity = 0.3 * n;
    },
    setHover(on) {
      hover = on;
    },
    setPosters(list) {
      const c = posterTex.image as HTMLCanvasElement | undefined;
      if (!c?.getContext) return;
      drawPosters(c.getContext("2d")!, c.width, c.height, list);
      posterTex.needsUpdate = true;
      void posterTex;
      posterTex = posterTex;
    },
    dispose() {
      disposers.forEach((x) => x());
    },
  };
}

function drawEnter(g: CanvasRenderingContext2D, w: number, h: number, mark: HTMLImageElement | null) {
  g.clearRect(0, 0, w, h);
  const r = h / 2 - 10;
  rr(g, 8, 8, w - 16, h - 16, r);
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, "rgba(30,37,48,0.94)");
  grd.addColorStop(1, "rgba(12,16,22,0.94)");
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = GOLD;
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(242,192,107,0.45)";
  rr(g, 26, 26, w - 52, h - 52, r - 18);
  g.stroke();
  const s = h * 0.56;
  if (mark && mark.complete && mark.naturalWidth) g.drawImage(mark, 70, (h - s) / 2, s, s);
  else drawMark(g, 70, (h - s) / 2, s);
  g.fillStyle = "#ffe6ad";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.font = `800 ${Math.round(h * 0.42)}px ${FONT}`;
  g.fillText("ENTER", 90 + s, h / 2 + 6);
  const tw = g.measureText("ENTER").width;
  // arrow
  const ax = 90 + s + tw + 50,
    ay = h / 2;
  g.strokeStyle = TEAL;
  g.lineWidth = 16;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(ax, ay - 40);
  g.lineTo(ax + 40, ay);
  g.lineTo(ax, ay + 40);
  g.stroke();
}

function drawPosters(g: CanvasRenderingContext2D, w: number, h: number, list: Poster[]) {
  g.fillStyle = "#1b2028";
  g.fillRect(0, 0, w, h);
  const cols = 5,
    rows = 2,
    pad = 18;
  const cw = (w - pad * (cols + 1)) / cols,
    chh = (h - pad * (rows + 1)) / rows;
  const fallback = ["#38A3F1", "#E5322D", "#7C5CFF", "#22C55E", "#F59E0B", "#0EA5E9", "#EC4899", "#14B8A6", "#F97316", "#6366F1"];
  for (let i = 0; i < cols * rows; i++) {
    const p = list[i];
    const x = pad + (i % cols) * (cw + pad),
      y = pad + Math.floor(i / cols) * (chh + pad);
    const col = p?.color ?? fallback[i % fallback.length];
    const grd = g.createLinearGradient(x, y, x + cw, y + chh);
    grd.addColorStop(0, col);
    grd.addColorStop(1, "#0d1117");
    g.fillStyle = grd;
    g.fillRect(x, y, cw, chh);
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 3;
    g.strokeRect(x + 1.5, y + 1.5, cw - 3, chh - 3);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const name = p?.name ?? "Coming soon";
    fit(g, name, 800, 40, cw - 24);
    g.fillText(name, x + cw / 2, y + chh * 0.55);
    g.font = `600 20px ${FONT}`;
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.fillText(p ? "NOW OPEN" : "VIBE TRIBE", x + cw / 2, y + chh * 0.8);
    drawMark(g, x + cw / 2 - 26, y + 22, 52);
  }
}
