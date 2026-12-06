/**
 * C-2 — CATEGORY DISTRICTS: every category of the live rooms gets its own neighbourhood around the core, in the
 * direction of its brands from the Tribe Center: a faint Shadows ground plate with a dashed Outline border and the
 * district name lying on the ground ("WEB DESIGN · 02"). One instanced mesh + one canvas atlas; redrawn only when
 * the categories change. Visible from mid zoom outwards (it is the map legend you fly across), hidden up close.
 */
import * as THREE from "three";

export type DistrictInfo = { category: string; x: number; z: number; count: number; slugs: string[] };

const SW = 1024;
const SH = 256;
const MAX = 24;
const RADIUS = 340; // m from the Tribe Center (just outside the brand ring)
const PLATE_W = 150;

const VERT = /* glsl */ `
attribute vec4 aD; // slot, visible, 0, 0
uniform float uRows;
uniform float uFocusDist;
varying vec2 vUv;
varying float vA;
void main() {
  float row = aD.x;
  vUv = vec2(uv.x, 1.0 - (row + 1.0 - uv.y) / uRows);
  // mid zoom outwards (metres per px x 1000): fades in after the rooftop signs, stays on at far zoom
  vA = aD.y * smoothstep(380.0, 650.0, uFocusDist) * (1.0 - smoothstep(4200.0, 6500.0, uFocusDist));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uDayLight; // C-10: x = day -> dark ink on the pale city
varying vec2 vUv;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(t.rgb, t.rgb * 0.06, uDayLight.x), mix(a, min(1.0, a * 1.25), uDayLight.x));
}
`;

/** rooms at their WORLD positions (x, z in metres) */
export function districtsOf(rooms: { slug: string; x: number; z: number; category: string }[]): DistrictInfo[] {
  const by = new Map<string, DistrictInfo>();
  for (const r of rooms) {
    const key = r.category.trim() || "Other";
    let d = by.get(key.toLowerCase());
    if (!d) by.set(key.toLowerCase(), (d = { category: key, x: 0, z: 0, count: 0, slugs: [] }));
    d.x += r.x;
    d.z += r.z;
    d.count++;
    d.slugs.push(r.slug);
  }
  const list = [...by.values()].map((d) => ({ ...d, x: d.x / d.count, z: d.z / d.count }));
  // spread around the core in the direction of each category's brands, at least a fair share of the circle apart
  const ang = list.map((d, i) => ({ d, a: Math.hypot(d.x, d.z) > 1 ? Math.atan2(d.z, d.x) : (i / Math.max(1, list.length)) * Math.PI * 2 }));
  ang.sort((p, q) => p.a - q.a);
  const minSep = ((Math.PI * 2) / Math.max(1, ang.length)) * 0.85;
  for (let pass = 0; pass < 8; pass++)
    for (let i = 0; i < ang.length; i++) {
      const a = ang[i];
      const b = ang[(i + 1) % ang.length];
      let gap = b.a - a.a;
      if (i === ang.length - 1) gap += Math.PI * 2;
      if (ang.length > 1 && gap < minSep) {
        const push = (minSep - gap) / 2;
        a.a -= push;
        b.a += push;
      }
    }
  return ang.map(({ d, a }) => ({ ...d, x: Math.cos(a) * RADIUS, z: Math.sin(a) * RADIUS }));
}

export function createDistricts(focusDist: THREE.IUniform<number>, dayLight?: THREE.IUniform) {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
  }
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const aD = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  geo.setAttribute("aD", aD);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: tex }, uRows: { value: 1 }, uFocusDist: focusDist, uDayLight: dayLight ?? { value: new THREE.Vector4(0, 0, 1, 1) } },
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.name = "holo-blocks:districts";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.count = 0;
  mesh.userData.collide = false;
  mesh.visible = !!tex;
  let key = "";
  const m4 = new THREE.Matrix4();
  let list: DistrictInfo[] = [];
  return {
    mesh,
    get list() {
      return list;
    },
    update(next: DistrictInfo[]) {
      list = next.slice(0, MAX);
      const k = list.map((d) => `${d.category}:${d.count}:${d.x.toFixed(0)}:${d.z.toFixed(0)}`).join("|");
      if (k === key || !canvas || !tex) return;
      key = k;
      canvas.width = SW;
      canvas.height = SH * Math.max(1, list.length);
      const g = canvas.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      const css = getComputedStyle(document.documentElement);
      const mono = (css.getPropertyValue("--font-holo-mono") || "").trim();
      const fam = `${mono ? mono + ", " : ""}"JetBrains Mono", ui-monospace, monospace`;
      list.forEach((d, i) => {
        const y = i * SH;
        // plate
        g.fillStyle = "rgba(86,102,117,0.10)";
        g.fillRect(8, y + 8, SW - 16, SH - 16);
        g.setLineDash([22, 14]);
        g.lineWidth = 4;
        g.strokeStyle = "rgba(244,241,233,0.28)";
        g.strokeRect(8, y + 8, SW - 16, SH - 16);
        g.setLineDash([]);
        // corner ticks in Active teal
        g.fillStyle = "rgba(114,198,189,0.75)";
        for (const [cx, cy] of [[8, y + 8], [SW - 40, y + 8], [8, y + SH - 14], [SW - 40, y + SH - 14]] as const) g.fillRect(cx, cy, 32, 6);
        // name
        const name = d.category.toUpperCase();
        let size = 86;
        g.font = `800 ${size}px ${fam}`;
        while (g.measureText(name).width > SW - 120 && size > 30) g.font = `800 ${(size -= 4)}px ${fam}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = "rgba(244,241,233,0.42)";
        g.fillText(name, SW / 2, y + SH * 0.44);
        g.font = `600 34px ${fam}`;
        g.fillStyle = "rgba(114,198,189,0.85)";
        g.fillText(`DISTRICT · ${String(d.count).padStart(2, "0")} ${d.count === 1 ? "BRAND" : "BRANDS"}`, SW / 2, y + SH * 0.78);
      });
      tex.needsUpdate = true;
      mat.uniforms.uRows.value = Math.max(1, list.length);
      const a = aD.array as Float32Array;
      list.forEach((d, i) => {
        m4.makeScale(PLATE_W, 1, PLATE_W / 4).setPosition(d.x, 26, d.z);
        mesh.setMatrixAt(i, m4);
        a[i * 4] = i;
        a[i * 4 + 1] = 1;
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      aD.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex?.dispose();
    },
  };
}
