/**
 * C-5 — REFLECTIVE STREETS (tier 3+): three's Reflector (MIT, three/examples) renders a low-res planar mirror of
 * ONLY the meshes on layer REFLECT_LAYER (billboard screens + frames, brand buildings) into a half-width /
 * half-height target (1/4 of the pixels, mipmapped); our own wet-street shader on a big additive plane reads it with
 * puddle noise, ripples, a mip blur that grows on the dry parts, fresnel and a hard brightness cap. The map's
 * terrain shader is untouched (agreed with C-2). Cost: 1 draw for the plane + 1 per reflected mesh (3).
 */
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { SHEEN_FRAG, SHEEN_VERT } from "./shaders";

export const REFLECT_LAYER = 7;
/** meshes mirrored in the wet streets (found by name; C-2's buildings + our billboards) */
export const REFLECT_NAMES = new Set(["holo-blocks:buildings", "holo-billboards:screens", "holo-billboards:frames"]);

export type Reflection = {
  mesh: THREE.Object3D;
  setEnabled: (on: boolean, scale: number) => void;
  dispose: () => void;
};

/** C-2's ground-shader hook (HoloMapExtra.setGroundReflection + terrain): when present the mirror feeds the terrain
 *  shader directly (masked to the roads, puddles, fresnel) and our own sheen plane is not drawn (one draw call less) */
export type GroundHook = {
  setGroundReflection: (tex: THREE.Texture | null, matrix: THREE.Matrix4 | null, strength: number) => void;
  terrain: THREE.Mesh;
};

export function createReflection(
  renderer: THREE.WebGLRenderer,
  common: string,
  shared: Record<string, THREE.IUniform> | null,
  half: number,
  ground: GroundHook | null = null,
): Reflection {
  const geo = new THREE.PlaneGeometry(half * 2, half * 2);
  const refl = new Reflector(geo, {
    textureWidth: 256,
    textureHeight: 256,
    clipBias: 0.002,
    multisample: 0,
    color: 0xffffff,
    shader: {
      name: "holo-wet-streets",
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uStrength: { value: 0.9 },
        uFloor: { value: new THREE.Vector3(0.004, 0.004, 0.005) },
        uTime: { value: 0 },
        uWorldR: { value: half },
      },
      vertexShader: SHEEN_VERT,
      fragmentShader: SHEEN_FRAG.replace("#HOLO_COMMON", common),
    },
  });
  refl.name = "holo-billboards:wet-streets";
  refl.rotation.x = -Math.PI / 2;
  refl.position.y = 0.12;
  refl.renderOrder = 1;
  refl.frustumCulled = false;
  refl.userData.collide = false;
  (refl as unknown as { camera: THREE.Camera }).camera.layers.set(REFLECT_LAYER);
  const mat = refl.material as THREE.ShaderMaterial;
  // the map's shared uniforms by reference (Reflector cloned the declared ones)
  if (shared) for (const k of Object.keys(shared)) mat.uniforms[k] = shared[k];
  mat.transparent = true;
  mat.blending = THREE.AdditiveBlending;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -4;
  const rt = refl.getRenderTarget();
  rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  rt.texture.magFilter = THREE.LinearFilter;

  // tag what the mirror camera sees (meshes may be rebuilt by their owners: re-tag every ~30 renders)
  let tagN = 0;
  const tag = (o: THREE.Object3D) => {
    if (REFLECT_NAMES.has(o.name)) o.layers.enable(REFLECT_LAYER);
    for (let i = 0; i < o.children.length; i++) tag(o.children[i]);
  };
  let scale = 0.5;
  const size = new THREE.Vector2();
  const orig = refl.onBeforeRender;
  refl.onBeforeRender = function (r, scene, camera, geometry, material, group) {
    if (tagN-- <= 0) {
      tagN = 30;
      tag(scene);
    }
    r.getDrawingBufferSize(size);
    const w = Math.max(64, Math.round(size.x * scale));
    const h = Math.max(64, Math.round(size.y * scale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    orig.call(refl, r, scene, camera, geometry, material, group);
  };
  void renderer;

  if (ground) {
    // ground mode: the Reflector is never drawn itself; the mirror renders right before the terrain (drawn first,
    // opaque), and its projective matrix goes straight into the terrain uniform every frame (no requestRender loop)
    refl.updateMatrixWorld(true);
    const invModel = refl.matrixWorld.clone().invert();
    const texMat = (refl.material as THREE.ShaderMaterial).uniforms.textureMatrix.value as THREE.Matrix4;
    const tu = (ground.terrain.material as THREE.ShaderMaterial).uniforms;
    const worldMat = new THREE.Matrix4();
    let on = false;
    const prevBefore = ground.terrain.onBeforeRender;
    ground.terrain.onBeforeRender = function (r, scene, camera, geometry, material, group) {
      prevBefore.call(this, r, scene, camera, geometry, material, group);
      if (!on) return;
      refl.onBeforeRender(r, scene, camera, geometry, material, group);
      worldMat.multiplyMatrices(texMat, invModel);
      if (tu.uReflectMatrix) (tu.uReflectMatrix.value as THREE.Matrix4).copy(worldMat);
    };
    return {
      mesh: new THREE.Object3D(),
      setEnabled: (v, s) => {
        on = v;
        scale = s;
        if (v) tagN = 0;
        ground.setGroundReflection(v ? rt.texture : null, worldMat, v ? 1.0 : 0);
      },
      dispose: () => {
        ground.terrain.onBeforeRender = prevBefore;
        ground.setGroundReflection(null, null, 0);
        refl.dispose();
        geo.dispose();
      },
    };
  }

  return {
    mesh: refl,
    setEnabled: (on, s) => {
      refl.visible = on;
      scale = s;
      if (on) tagN = 0;
    },
    dispose: () => {
      refl.dispose();
      geo.dispose();
    },
  };
}
