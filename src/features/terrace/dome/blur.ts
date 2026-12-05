import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

/**
 * T-6 — "blur the mall while you're at the entrance" (Kevin). Depth-of-field look for the arrival view:
 *   1. render the scene WITHOUT the entrance into a linear HDR target,
 *   2. blur it (separable gaussian at half resolution, radius = amount),
 *   3. use it as the scene background and draw ONLY the entrance (layer 1) sharp on top through the normal
 *      pipeline (the host's composer: tone mapping, grade, bloom) - the mall behind the glass and around the
 *      gate stays softly out of focus. amount 0 = normal rendering (no extra cost).
 * Medium / high only (low uses frosted glass in the entrance instead).
 */
export const ENTRANCE_LAYER = 1;

const BlurShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uDir: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv) * 0.2270270270;
      c += texture2D(tDiffuse, vUv + uDir * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, vUv - uDir * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, vUv + uDir * 3.2307692308) * 0.0702702703;
      c += texture2D(tDiffuse, vUv - uDir * 3.2307692308) * 0.0702702703;
      gl_FragColor = c;
    }`,
};

export type ArrivalBlur = {
  /** draw one frame with the mall blurred behind `entrance`, then the final pass (composer, else the renderer) */
  render(scene: THREE.Scene, camera: THREE.Camera, entrance: THREE.Object3D, amount: number, composer: { render: (dt?: number) => void } | null, dt: number): void;
  dispose(): void;
};

export function createArrivalBlur(renderer: THREE.WebGLRenderer): ArrivalBlur {
  const opts = { type: THREE.HalfFloatType, depthBuffer: true } as const;
  let full: THREE.WebGLRenderTarget | null = null;
  let a: THREE.WebGLRenderTarget | null = null;
  let b: THREE.WebGLRenderTarget | null = null;
  const size = new THREE.Vector2();
  const mat = new THREE.ShaderMaterial({ ...BlurShader, uniforms: THREE.UniformsUtils.clone(BlurShader.uniforms), depthTest: false, depthWrite: false });
  const quad = new FullScreenQuad(mat);
  const ensure = (w: number, h: number) => {
    if (full && full.width === w && full.height === h) return;
    full?.dispose();
    a?.dispose();
    b?.dispose();
    full = new THREE.WebGLRenderTarget(w, h, opts);
    const hw = Math.max(1, Math.round(w / 2)),
      hh = Math.max(1, Math.round(h / 2));
    a = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, depthBuffer: false });
    b = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, depthBuffer: false });
  };
  const pass = (src: THREE.Texture, dst: THREE.WebGLRenderTarget, dx: number, dy: number) => {
    mat.uniforms.tDiffuse.value = src;
    (mat.uniforms.uDir.value as THREE.Vector2).set(dx / dst.width, dy / dst.height);
    renderer.setRenderTarget(dst);
    quad.render(renderer);
  };
  // layer set-up runs only when the scene graph changed (no per-frame traversal / closures)
  let layeredEntrance: THREE.Object3D | null = null;
  let layeredCount = -1;
  let lightsCount = -1;

  return {
    render(scene, camera, entrance, amount, composer, dt) {
      renderer.getDrawingBufferSize(size);
      ensure(size.x, size.y);
      const prevTarget = renderer.getRenderTarget();
      const prevBg = scene.background;
      const prevMask = camera.layers.mask;
      // 1. the mall without the entrance
      const vis = entrance.visible;
      entrance.visible = false;
      renderer.setRenderTarget(full!);
      renderer.clear();
      renderer.render(scene, camera);
      entrance.visible = vis;
      // 2. blur (soft: radius grows with amount; 2 iterations at full amount)
      const r = Math.max(0.01, amount) * 1.35;
      const it = amount > 0.5 ? 2 : 1;
      let src: THREE.Texture = full!.texture;
      for (let i = 0; i < it; i++) {
        pass(src, a!, r * (i + 1), 0);
        pass(a!.texture, b!, 0, r * (i + 1));
        src = b!.texture;
      }
      renderer.setRenderTarget(prevTarget);
      // 3. the entrance alone, sharp, over the blurred mall
      if (layeredEntrance !== entrance || layeredCount !== entrance.children.length) {
        entrance.traverse(enableLayer);
        layeredEntrance = entrance;
        layeredCount = entrance.children.length;
      }
      if (lightsCount !== scene.children.length) {
        scene.traverse(enableLight);
        lightsCount = scene.children.length;
      }
      scene.background = b!.texture;
      camera.layers.set(ENTRANCE_LAYER);
      try {
        if (composer) composer.render(dt);
        else renderer.render(scene, camera);
      } finally {
        camera.layers.mask = prevMask;
        scene.background = prevBg;
      }
    },
    dispose() {
      full?.dispose();
      a?.dispose();
      b?.dispose();
      mat.dispose();
      quad.dispose();
    },
  };
}

function enableLayer(o: THREE.Object3D) {
  o.layers.enable(ENTRANCE_LAYER);
}
function enableLight(o: THREE.Object3D) {
  if ((o as THREE.Light).isLight) o.layers.enable(ENTRANCE_LAYER);
}
