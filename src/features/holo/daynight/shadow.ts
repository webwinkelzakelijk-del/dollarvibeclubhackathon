/**
 * D-1 — the sun's shadow for the maquette (tiers 2+): ONE orthographic depth map over the whole slab, rendered ON
 * DEMAND only — when the sun turns by more than ~2 deg, when the casters change (filler city arrives, brands grow a
 * floor / are added) or while the entry reveal raises the city (every 4th frame). Nothing per frame otherwise.
 *
 * Casters (filler city + brand towers) keep their own vertex shaders (instancing, reveal, hover lift): the shadow
 * pass swaps in a twin material with the same vertex shader + uniforms and an empty fragment shader, and renders
 * only layer 7 (the casters) into a DepthTexture. Receivers read it through dnShadow() (daynight/glsl.ts).
 * Tiers 0-1 never create it: the baked ground AO (ao.ts) carries the model's depth there.
 */
import * as THREE from "three";

const LAYER = 7;
const MAX_H = 240; // tallest brand tower + antenna (m)

type Caster = { mesh: THREE.Mesh; mat: THREE.Material; twin: THREE.ShaderMaterial; ver: number; count: number };

export type SunShadow = {
  /** per frame (cheap): re-render when needed. Returns true when it rendered (the frame must draw). */
  update: (sunDir: THREE.Vector3, active: boolean) => boolean;
  invalidate: () => void;
  setSize: (n: number) => void;
  dispose: () => void;
};

export function createSunShadow(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  shared: Record<string, THREE.IUniform>,
  half: number,
  size: number,
): SunShadow {
  let n = size;
  const mkRt = (s: number) => {
    const dt = new THREE.DepthTexture(s, s);
    dt.type = THREE.UnsignedIntType;
    dt.minFilter = dt.magFilter = THREE.NearestFilter;
    const rt = new THREE.WebGLRenderTarget(s, s, { depthBuffer: true, depthTexture: dt, generateMipmaps: false });
    rt.texture.minFilter = rt.texture.magFilter = THREE.NearestFilter;
    return rt;
  };
  let rt = mkRt(n);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10);
  cam.layers.set(LAYER);
  const lastDir = new THREE.Vector3(0, -1, 0);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const tmp = new THREE.Vector3();
  const corners: THREE.Vector3[] = [];
  for (const x of [-half, half]) for (const y of [0, MAX_H]) for (const z of [-half, half]) corners.push(new THREE.Vector3(x, y, z));
  const casters: Caster[] = [];
  let dirty = true;
  let lastReveal = -1;
  let frameNo = 0;
  let wasActive = false;
  const clear = new THREE.Color();

  const twinOf = (m: THREE.Material): THREE.ShaderMaterial | null => {
    const sm = m as THREE.ShaderMaterial;
    if (!sm.isShaderMaterial) return null;
    return new THREE.ShaderMaterial({
      vertexShader: sm.vertexShader,
      fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
      uniforms: sm.uniforms,
      defines: sm.defines,
      side: THREE.DoubleSide,
    });
  };
  /** find the casters by name (the filler city appears a moment after mount; blocks re-allocate on growth) */
  const scan = () => {
    const names = ["holo-city:fillers", "holo-blocks:buildings"];
    for (const name of names) {
      const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
      const known = casters.find((c) => c.mesh.name === name);
      if (known && known.mesh === mesh) continue;
      if (known) {
        known.twin.dispose();
        casters.splice(casters.indexOf(known), 1);
      }
      if (!mesh) continue;
      const twin = twinOf(mesh.material as THREE.Material);
      if (!twin) continue;
      mesh.layers.enable(LAYER);
      casters.push({ mesh, mat: mesh.material as THREE.Material, twin, ver: -1, count: -1 });
      dirty = true;
    }
  };

  const fit = (dir: THREE.Vector3) => {
    cam.position.copy(dir).multiplyScalar(half * 3);
    cam.up.set(0, 1, 0);
    if (Math.abs(dir.y) > 0.98) cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const c of corners) {
      tmp.copy(c).applyMatrix4(inv);
      x0 = Math.min(x0, tmp.x);
      x1 = Math.max(x1, tmp.x);
      y0 = Math.min(y0, tmp.y);
      y1 = Math.max(y1, tmp.y);
      z0 = Math.min(z0, tmp.z);
      z1 = Math.max(z1, tmp.z);
    }
    cam.left = x0;
    cam.right = x1;
    cam.bottom = y0;
    cam.top = y1;
    cam.near = -z1 - 10;
    cam.far = -z0 + 10;
    cam.updateProjectionMatrix();
    (shared.uShadowMat.value as THREE.Matrix4).multiplyMatrices(bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const p = shared.uShadowP.value as THREE.Vector4;
    p.y = 1 / n;
    p.z = 1.2 / (cam.far - cam.near); // ~1.2 m in depth units
  };

  const render = () => {
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.getClearColor(clear);
    const prevAlpha = renderer.getClearAlpha();
    const bg = scene.background;
    scene.background = null;
    for (const c of casters) c.mesh.material = c.twin;
    renderer.setRenderTarget(rt);
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    for (const c of casters) c.mesh.material = c.mat;
    scene.background = bg;
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(clear, prevAlpha);
  };

  return {
    update: (sunDir, active) => {
      const p = shared.uShadowP.value as THREE.Vector4;
      if (!active) {
        if (wasActive) {
          wasActive = false;
          p.x = 0;
          return true;
        }
        return false;
      }
      frameNo++;
      if ((frameNo & 15) === 0 || casters.length < 2) scan();
      // caster changes: blocks re-upload their matrices (growth, new brand, filter) -> re-render
      for (const c of casters) {
        const m = c.mesh as THREE.InstancedMesh;
        const ver = m.isInstancedMesh ? m.instanceMatrix.version : 0;
        const cnt = m.isInstancedMesh ? m.count : (m.geometry as THREE.InstancedBufferGeometry).instanceCount ?? 0;
        if (ver !== c.ver || cnt !== c.count) {
          c.ver = ver;
          c.count = cnt;
          dirty = true;
        }
      }
      const rev = (shared.uReveal?.value as number) ?? 1;
      if (rev !== lastReveal && (frameNo & 3) === 0) {
        lastReveal = rev;
        dirty = true;
      }
      if (sunDir.angleTo(lastDir) > THREE.MathUtils.degToRad(2)) dirty = true;
      if (!dirty && wasActive) return false;
      dirty = false;
      wasActive = true;
      lastDir.copy(sunDir);
      fit(sunDir);
      render();
      shared.uShadowMap.value = rt.depthTexture;
      p.x = 1;
      return true;
    },
    invalidate: () => {
      dirty = true;
    },
    setSize: (s) => {
      if (s === n) return;
      n = s;
      rt.dispose();
      rt = mkRt(n);
      dirty = true;
    },
    dispose: () => {
      for (const c of casters) {
        c.twin.dispose();
        c.mesh.layers.disable(LAYER);
      }
      casters.length = 0;
      (shared.uShadowP.value as THREE.Vector4).x = 0;
      shared.uShadowMap.value = null;
      rt.dispose();
    },
  };
}
