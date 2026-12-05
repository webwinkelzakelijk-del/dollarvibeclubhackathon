/**
 * "HI-BIT 640" — the mall's pixel-art pipeline (all code, no assets).
 *
 *   scene -> low-res render target (~640 px on the long side / ~360 on the short side, depth texture)
 *         -> post shader: tone map + sRGB, light ordered dither (4x4 Bayer, gradients only),
 *            palette quantisation to a curated WIDE-GAMUT palette (+ the brands' own colours),
 *            crisp 1-px dark outlines from depth edges
 *         -> canvas at the low resolution, upscaled by CSS with NEAREST filtering at an integer scale.
 */
import * as THREE from "three";

/**
 * Fallback palette built on the brief's five anchors (room-template PALETTE): navy #10151D, off-white #F4F1E9,
 * gold #F2C06B, teal #72C6BD, slate #566675 — ramps between them + a few vivid accents for courts/signage.
 * MALL-1's src/features/mall/pixel/palette.ts is the single source of truth; the mall handle passes it in.
 */
export const HIBIT_PALETTE = [
  // navy -> slate -> off-white (architecture, light)
  "#0a0e14", "#10151d", "#18202b", "#222c3a", "#2f3b4b", "#3f4c5e", "#566675", "#71808e", "#929eaa", "#b6bec6", "#d8dcdc", "#f4f1e9",
  // gold ramp
  "#5c4320", "#8f6a30", "#c2913f", "#f2c06b", "#f7d898", "#fbeccb",
  // teal ramp
  "#1c3d3d", "#2f6764", "#4c9690", "#72c6bd", "#a6e0d8",
  // vivid accents (tuned for #10151D)
  "#e0483a", "#f2793a", "#3fae5a", "#7fd36b", "#3a7fe0", "#6aa8ff", "#7a54d9", "#e05a9c",
];
const MAX_COLOURS = 64;

const vert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const frag = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 res;
uniform vec3 pal[${MAX_COLOURS}];
uniform int palCount;
uniform float near;
uniform float far;
uniform vec3 outlineColor;
uniform vec3 rimColor;
uniform float outlineOn;
uniform float ditherAmt;
varying vec2 vUv;

float lin(vec2 uv) { return near + texture2D(tDepth, uv).x * (far - near); } // orthographic depth is linear

float bayer(vec2 p) {
  int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16];
  m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
  m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0 - 0.5;
  return 0.0;
}

void main() {
  vec2 px = 1.0 / res;
  vec3 hdr = texture2D(tColor, vUv).rgb;
  vec3 c = toneMapping(hdr);
  c = linearToOutputTexel(vec4(c, 1.0)).rgb; // -> sRGB, palette space

  // light dither on smooth gradients only (where neighbours differ a little but not across edges)
  vec3 cr = linearToOutputTexel(vec4(toneMapping(texture2D(tColor, vUv + vec2(px.x, 0.0)).rgb), 1.0)).rgb;
  vec3 cu = linearToOutputTexel(vec4(toneMapping(texture2D(tColor, vUv + vec2(0.0, px.y)).rgb), 1.0)).rgb;
  float grad = length(cr - c) + length(cu - c);
  float g = grad > 0.004 && grad < 0.12 ? 1.0 : 0.0;
  c += bayer(gl_FragCoord.xy) * ditherAmt * g;

  // nearest palette colour (perceptual-ish weights)
  vec3 best = c; float bd = 1e9;
  for (int i = 0; i < ${MAX_COLOURS}; i++) {
    if (i >= palCount) break;
    vec3 d = (pal[i] - c) * vec3(0.30, 0.59, 0.11);
    float e = dot(d, d);
    if (e < bd) { bd = e; best = pal[i]; }
  }

  // 1-px outlines where depth jumps (silhouettes, floor edges, sign borders)
  float d0 = lin(vUv);
  float dl = lin(vUv - vec2(px.x, 0.0));
  float dr = lin(vUv + vec2(px.x, 0.0));
  float dd = lin(vUv - vec2(0.0, px.y));
  float du = lin(vUv + vec2(0.0, px.y));
  float edge = max(max(dl - d0, dr - d0), max(dd - d0, du - d0)); // this pixel is in FRONT of a neighbour
  float thr = 0.12;
  if (outlineOn > 0.5 && edge > thr && d0 < far * 0.98) best = mix(best, outlineColor, 0.85);
  // light rim on edges facing the key light (upper left): this pixel is in front of its upper-left neighbour
  else if (outlineOn > 0.5 && lin(vUv + vec2(-px.x, px.y)) - d0 > thr && d0 < far * 0.98) best = mix(best, rimColor, 0.55);

  gl_FragColor = vec4(best, 1.0);
}
`;

export type HiBit = {
  /** render the scene through the pixel pipeline */
  render: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera) => void;
  setSize: (w: number, h: number) => void;
  /** palette (default: the fallback) + extra colours (e.g. brand primaries), <= 64 total */
  setPalette: (extra: string[], base?: string[]) => void;
  setOutline: (on: boolean) => void;
  dispose: () => void;
};

export function createHiBit(w: number, h: number): HiBit {
  const depth = new THREE.DepthTexture(w, h);
  depth.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: depth, samples: 0 });
  rt.texture.minFilter = rt.texture.magFilter = THREE.NearestFilter;
  const pal = Array.from({ length: MAX_COLOURS }, () => new THREE.Vector3());
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      tColor: { value: rt.texture },
      tDepth: { value: depth },
      res: { value: new THREE.Vector2(w, h) },
      pal: { value: pal },
      palCount: { value: 0 },
      near: { value: 0.1 },
      far: { value: 200 },
      outlineColor: { value: new THREE.Color("#10151d").convertLinearToSRGB() },
      rimColor: { value: new THREE.Color("#f4f1e9").convertLinearToSRGB() },
      outlineOn: { value: 1 },
      ditherAmt: { value: 0.045 },
    },
    depthTest: false,
    depthWrite: false,
  });
  mat.toneMapped = true; // gives the shader three's toneMapping() for the renderer's tone mapping
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const setPalette = (extra: string[], base: string[] = HIBIT_PALETTE) => {
    const all = [...new Set([...base, ...extra].map((h) => h.toLowerCase()))].slice(0, MAX_COLOURS);
    const c = new THREE.Color();
    all.forEach((hex, i) => {
      c.set(hex); // THREE.Color.set parses sRGB hex into linear working space
      const s = c.clone().convertLinearToSRGB();
      pal[i].set(s.r, s.g, s.b);
    });
    mat.uniforms.palCount.value = all.length;
  };
  setPalette([]);

  return {
    render(renderer, scene, camera) {
      mat.uniforms.near.value = camera.near;
      mat.uniforms.far.value = camera.far;
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
    setSize(nw, nh) {
      rt.setSize(nw, nh);
      depth.image.width = nw;
      depth.image.height = nh;
      mat.uniforms.res.value.set(nw, nh);
    },
    setPalette,
    setOutline(on) {
      mat.uniforms.outlineOn.value = on ? 1 : 0;
    },
    dispose() {
      rt.dispose();
      depth.dispose();
      mat.dispose();
      quad.geometry.dispose();
    },
  };
}

/** Integer pixel scale so the short side renders at ~360 px (640x360 at 16:9, ~360x640 on phones). */
export function hibitScale(cssW: number, cssH: number): number {
  return Math.max(1, Math.floor(Math.min(cssW, cssH) / 360));
}
