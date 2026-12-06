/**
 * C-2 — CATEGORY DISTRICTS: every category of the live rooms gets its own neighbourhood around the core, in the
 * direction of its brands from the Tribe Center: a faint Shadows ground plate with a dashed Outline border and the
 * district name lying on the ground ("WEB DESIGN · 02"). One instanced mesh + one canvas atlas; redrawn only when
 * the categories change. Visible from mid zoom outwards (it is the map legend you fly across), hidden up close.
 */
import * as THREE from "three";
import { sectorBounds, type Sector } from "./layout";
import { DN_GLSL, DN_LIGHT_DECL, dnUniformsFrom } from "../daynight/glsl";

export type DistrictInfo = { category: string; x: number; z: number; count: number; slugs: string[] };

const SW = 1024;
const SH = 256;
const MAX = 24;
export const PLATE_W = 56;

const VERT = /* glsl */ `
attribute vec4 aD; // slot, visible, 0, 0
uniform float uRows;
uniform float uFocusDist;
${DN_LIGHT_DECL}
${DN_GLSL}
varying vec2 vUv;
varying float vA;
varying float vNt;
void main() {
  vNt = uDayLight.x > 0.001 ? dnNight((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz) : 1.0;
  float row = aD.x;
  vUv = vec2(uv.x, 1.0 - (row + 1.0 - uv.y) / uRows);
  // mid zoom outwards (metres per px x 1000): fades in after the rooftop signs, stays on at far zoom
  vA = aD.y * smoothstep(150.0, 260.0, uFocusDist) * (1.0 - smoothstep(1300.0, 2000.0, uFocusDist));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vA;
varying float vNt; // D-1: dark ink on the cream model by day, light by night (flips with the sweep)
void main() {
  if (vA < 0.01) discard;
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(t.rgb * 0.06, t.rgb, vNt), mix(min(1.0, a * 1.25), a, vNt));
}
`;

/** one sector label per category, just outside the contiguous brand cluster, in the middle of its sector */
export function districtsOf(sectors: readonly Sector[], rings: number, cell: number): DistrictInfo[] {
  const bounds = sectorBounds(sectors);
  const R = (rings + 1.75) * cell;
  return sectors.map((s, i) => {
    const m = bounds[i].mid; // clockwise from north
    return { category: s.category, x: Math.sin(m) * R, z: -Math.cos(m) * R, count: s.count, slugs: [...s.slugs] };
  });
}

export function createDistricts(focusDist: THREE.IUniform<number>, dn?: Record<string, THREE.IUniform>) {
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
    uniforms: { uMap: { value: tex }, uRows: { value: 1 }, uFocusDist: focusDist, ...(dn ?? dnUniformsFrom(null)) },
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
      // drawn in 1024 x 256 slot units at half resolution (GPU memory: the plates are a quiet legend)
      canvas.width = SW / 2;
      canvas.height = (SH / 2) * Math.max(1, list.length);
      const g = canvas.getContext("2d");
      if (!g) return;
      g.setTransform(0.5, 0, 0, 0.5, 0, 0);
      g.clearRect(0, 0, SW, SH * Math.max(1, list.length));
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
        m4.makeScale(PLATE_W, 1, PLATE_W / 4).setPosition(d.x, 0.45, d.z);
        mesh.setMatrixAt(i, m4);
        a[i * 4] = i;
        a[i * 4 + 1] = 1;
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      aD.needsUpdate = true;
    },
    /** declutter: show / hide one plate (no upload unless something changed) */
    setVisible(i: number, v: number): boolean {
      const a = aD.array as Float32Array;
      if (i >= list.length || a[i * 4 + 1] === v) return false;
      a[i * 4 + 1] = v;
      return true;
    },
    flushVisible() {
      aD.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex?.dispose();
    },
  };
}
