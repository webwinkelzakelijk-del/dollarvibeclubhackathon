import * as THREE from "three";
import { MAX_PALETTE, NIGHT_PALETTE, PALETTE } from "./palette";

/**
 * HI-BIT 640 — the mall's pixel-art pipeline (owner: MALL-1).
 *
 *  1. The 3D scene renders into a LOW-RES target: long side ≈ 640 px (640x360 at 16:9, phone
 *     ≈ 360x640), with a depth texture. Integer scale factor k so every art pixel is k×k device px.
 *  2. One post pass (full-screen triangle, straight to the canvas at low res):
 *       exposure + ACES tone map -> sRGB -> contrast/saturation lift ("colour bandwidth")
 *       -> 1-px outlines from depth: dark #10151D on silhouettes/creases, light #F4F1E9 rim on
 *          edges facing the key light (upper-left)
 *       -> ordered 4x4 Bayer dither ONLY between the two nearest palette entries when the colour
 *          sits between them (flat colours stay flat, gradients dither)
 *       -> quantise to the palette (brief backbone + ramps + accents + runtime brand colours).
 *  3. The canvas is sized lowW×lowH and CSS-scaled ×k with image-rendering: pixelated (nearest).
 *
 * The canvas stays one element; DOM overlays sit on top, crisp.
 */
export type HiBitOptions = { long?: number; short?: number; outlines?: boolean; dither?: number };

const MAX = MAX_PALETTE;

export class HiBit {
  readonly target: THREE.WebGLRenderTarget;
  lowW = 640;
  lowH = 360;
  scale = 1;
  private quad: THREE.Mesh;
  private postScene = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private palTex: THREE.DataTexture;
  private brand: string[] = [];
  private night = false;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private opts: HiBitOptions = {},
  ) {
    this.target = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true });
    this.target.depthTexture = new THREE.DepthTexture(640, 360);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    this.palTex = new THREE.DataTexture(new Uint8Array(MAX * 4), MAX, 1, THREE.RGBAFormat);
    this.palTex.magFilter = this.palTex.minFilter = THREE.NearestFilter;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uPalette: { value: this.palTex },
        uCount: { value: 0 },
        uTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
        uExposure: { value: 1.0 },
        uSat: { value: 1.18 },
        uContrast: { value: 1.06 },
        uDither: { value: opts.dither ?? 0.85 },
        uOutline: { value: opts.outlines === false ? 0 : 1 },
        uDepthRange: { value: 240 },
        uEdge: { value: 0.12 },
        uNight: { value: 0 },
        uBloom: { value: 0.0 },
        uGrade: { value: 1.0 },
        uHaze: { value: 0.0 },
        uVignette: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    // full-screen triangle
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.mat);
    this.quad.frustumCulled = false;
    this.postScene.add(this.quad);
    this.uploadPalette();
  }

  /** Runtime brand colours join the palette (≤ 64 total), so brands quantise to themselves. */
  setBrandColours(hexes: string[]) {
    const base = this.night ? NIGHT_PALETTE : PALETTE;
    const room = MAX - base.length;
    const uniq = [...new Set(hexes.map((h) => h.toUpperCase()))].filter((h) => /^#[0-9A-F]{6}$/.test(h) && !base.includes(h));
    this.brand = uniq.slice(0, room);
    this.uploadPalette();
  }

  /** Post passes per quality tier: low = shading + outlines + quantise; medium = + bloom/grade/vignette; high = + haze. */
  setQuality(q: "low" | "medium" | "high") {
    const u = this.mat.uniforms;
    u.uBloom.value = q === "low" ? 0 : q === "medium" ? 0.55 : 0.75;
    u.uGrade.value = q === "low" ? 0 : 1;
    u.uVignette.value = q === "low" ? 0 : 0.22;
    u.uHaze.value = q === "high" ? 1 : 0;
  }

  setDaylight(d: number) {
    const night = d < 0.5;
    this.mat.uniforms.uNight.value = 1 - d;
    this.mat.uniforms.uExposure.value = 0.92 + 0.22 * d;
    if (night !== this.night) {
      this.night = night;
      this.uploadPalette();
    }
  }

  private uploadPalette() {
    const list = [...(this.night ? NIGHT_PALETTE : PALETTE), ...this.brand].slice(0, MAX);
    const data = this.palTex.image.data as Uint8Array;
    data.fill(0);
    list.forEach((h, i) => {
      data[i * 4] = parseInt(h.slice(1, 3), 16);
      data[i * 4 + 1] = parseInt(h.slice(3, 5), 16);
      data[i * 4 + 2] = parseInt(h.slice(5, 7), 16);
      data[i * 4 + 3] = 255;
    });
    this.palTex.needsUpdate = true;
    this.mat.uniforms.uCount.value = list.length;
  }

  /**
   * Size the pipeline for a viewport (CSS px + devicePixelRatio). Returns the canvas pixel size
   * (lowW×lowH) and the CSS size to give the canvas (lowW·k/dpr × lowH·k/dpr, crop the overflow).
   */
  resize(cssW: number, cssH: number, dpr = 1): { lowW: number; lowH: number; cssWidth: number; cssHeight: number; scale: number } {
    const W = Math.max(1, Math.round(cssW * dpr));
    const H = Math.max(1, Math.round(cssH * dpr));
    const long = this.opts.long ?? 640;
    const short = this.opts.short ?? 360;
    // integer scale so the long side lands near `long` px and the short side ≥ `short`·0.85
    const k = Math.max(1, Math.round(Math.max(W, H) / long));
    const kk = Math.max(1, Math.min(k, Math.floor(Math.min(W, H) / (short * 0.85)) || 1));
    this.scale = kk;
    this.lowW = Math.ceil(W / kk);
    this.lowH = Math.ceil(H / kk);
    this.target.setSize(this.lowW, this.lowH);
    this.mat.uniforms.uTexel.value.set(1 / this.lowW, 1 / this.lowH);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.lowW, this.lowH, false);
    return { lowW: this.lowW, lowH: this.lowH, cssWidth: (this.lowW * kk) / dpr, cssHeight: (this.lowH * kk) / dpr, scale: kk };
  }

  /** Host-owned canvas: just size the low-res target (the renderer is already lowW×lowH). */
  setTargetSize(w: number, h: number, scale = 1) {
    if (w === this.lowW && h === this.lowH) return;
    this.lowW = w;
    this.lowH = h;
    this.scale = scale;
    this.target.setSize(w, h);
    this.mat.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  /** Render the scene through the pipeline to the canvas. */
  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    const cam = camera as THREE.OrthographicCamera;
    if (cam.isOrthographicCamera) this.mat.uniforms.uDepthRange.value = cam.far - cam.near;
    const prevTM = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping; // tone mapping happens in the post shader
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
    r.toneMapping = prevTM;
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.palTex.dispose();
    this.mat.dispose();
    this.quad.geometry.dispose();
  }
}

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D uPalette;
uniform float uCount;
uniform vec2 uTexel;
uniform float uExposure, uSat, uContrast, uDither, uOutline, uDepthRange, uEdge, uNight;
uniform float uBloom, uGrade, uHaze, uVignette;
varying vec2 vUv;

vec3 aces(vec3 x) { // Narkowicz ACES fit
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float depthAt(vec2 uv) { return texture2D(tDepth, uv).r * uDepthRange; }
// perceptual-ish distance ("redmean")
float dist2(vec3 a, vec3 b) {
  vec3 d = (a - b) * 255.0;
  float rm = (a.r + b.r) * 127.5;
  return (2.0 + rm / 256.0) * d.r * d.r + 4.0 * d.g * d.g + (2.0 + (255.0 - rm) / 256.0) * d.b * d.b;
}
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16];
  m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0;
  return 0.0;
}

vec3 grade(vec3 c) {
  // lift shadows toward navy #10151D, push golds and teals, slight split-toning (warm highs, cool lows)
  vec3 navy = vec3(0.063, 0.082, 0.114);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(navy, vec3(1.0), 0.0) + c * (1.0 - navy * 0.9);
  c += (1.0 - smoothstep(0.0, 0.45, l)) * vec3(-0.01, 0.0, 0.025) + smoothstep(0.55, 1.0, l) * vec3(0.03, 0.015, -0.02);
  vec3 gold = vec3(0.949, 0.753, 0.420), teal = vec3(0.447, 0.776, 0.741);
  float wg = max(0.0, 1.0 - distance(normalize(c + 1e-3), normalize(gold)) * 3.0);
  float wt = max(0.0, 1.0 - distance(normalize(c + 1e-3), normalize(teal)) * 3.0);
  c = mix(c, c * 1.12, max(wg, wt));
  return clamp(c, 0.0, 1.0);
}
vec3 bright(vec2 uv) {
  vec3 s = texture2D(tColor, uv).rgb * uExposure;
  float l = max(s.r, max(s.g, s.b));
  return s * smoothstep(0.85, 1.6, l);
}

void main() {
  vec4 src = texture2D(tColor, vUv);
  vec3 hdr = src.rgb;
  // ---- chunky pixel bloom: 2 rings of taps around bright (emissive) pixels at low res
  if (uBloom > 0.0) {
    vec3 b = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 o = vec2(cos(a), sin(a)) * uTexel;
      b += bright(vUv + o * 2.0) * 0.6 + bright(vUv + o * 4.0) * 0.4;
    }
    hdr += b / 8.0 * uBloom * (0.6 + 0.8 * uNight);
  }
  vec3 c = toSRGB(aces(hdr * uExposure));
  if (uGrade > 0.0) c = grade(c);
  // ---- depth haze on far geometry (navy tint)
  if (uHaze > 0.0) {
    float dz = texture2D(tDepth, vUv).r;
    float hz = smoothstep(0.55, 0.62, dz) * 0.35 * uHaze;
    c = mix(c, vec3(0.063, 0.082, 0.114) + vec3(0.02, 0.03, 0.05) * (1.0 - uNight), hz);
  }
  // ---- vignette toward #10151D
  if (uVignette > 0.0) {
    vec2 q = vUv - 0.5;
    float v = smoothstep(0.35, 0.78, length(q * vec2(1.0, 1.25)));
    c = mix(c, vec3(0.063, 0.082, 0.114), v * uVignette);
  }
  // colour bandwidth: contrast around mid-grey + saturation
  c = (c - 0.5) * uContrast + 0.5;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(l), c, uSat), 0.0, 1.0);

  // ---- outlines from depth (1 px, on the NEAR side of a silhouette)
  if (uOutline > 0.5) {
    float d = depthAt(vUv);
    float dl = depthAt(vUv - vec2(uTexel.x, 0.0));
    float dr = depthAt(vUv + vec2(uTexel.x, 0.0));
    float du = depthAt(vUv + vec2(0.0, uTexel.y));
    float dd = depthAt(vUv - vec2(0.0, uTexel.y));
    float far = max(max(dl, dr), max(du, dd));
    bool sil = far - d > uEdge;
    bool crease = abs(dl + dr - 2.0 * d) > uEdge * 0.6 || abs(du + dd - 2.0 * d) > uEdge * 0.6;
    if (sil) {
      // key light from the upper-left: a farther neighbour up or left = lit rim
      bool lit = (dl - d > uEdge || du - d > uEdge) && !(dr - d > uEdge || dd - d > uEdge);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      if (lit && lum < 0.72) c = mix(c, vec3(0.957, 0.945, 0.914), 0.8 - 0.4 * uNight);
      else c = vec3(0.063, 0.082, 0.114); // #10151D
    } else if (crease) {
      c *= 0.72;
    }
  }

  // ---- quantise with ordered dither between the two nearest entries
  float b1 = 1e9, b2 = 1e9;
  vec3 c1 = c, c2 = c;
  for (int i = 0; i < 64; i++) {
    if (float(i) >= uCount) break;
    vec3 p = texture2D(uPalette, vec2((float(i) + 0.5) / 64.0, 0.5)).rgb;
    float dd2 = dist2(c, p);
    if (dd2 < b1) { b2 = b1; c2 = c1; b1 = dd2; c1 = p; }
    else if (dd2 < b2) { b2 = dd2; c2 = p; }
  }
  float t = sqrt(b1) / max(1e-4, sqrt(b1) + sqrt(b2)); // 0 = exactly c1, 0.5 = halfway
  // only dither when the two candidates are near each other (a gradient), not across hues
  float near = step(dist2(c1, c2), 9000.0);
  vec3 outc = (near > 0.5 && t > bayer4(gl_FragCoord.xy) * 0.5 * uDither + (1.0 - uDither) * 0.5) ? c2 : c1;
  gl_FragColor = vec4(outc, 1.0);
}`;
