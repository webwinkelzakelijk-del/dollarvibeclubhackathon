/**
 * CRT monitor pass: one full-screen quad (three.js) that turns the low-res boot content canvas
 * into a curved, glowing tube: barrel distortion, rounded glass + dark bezel, scanlines,
 * aperture grille, phosphor bloom (mip-blurred copy), RGB fringe, vignette, grain, flicker,
 * a rolling brightness band, and the power-on / power-off line animations.
 * Everything is driven by uniforms; nothing allocates per frame.
 */
import * as THREE from "three";

const VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform sampler2D uGlow;
uniform vec4 uRect;      // screen rect in device px: x, y (from bottom), w, h
uniform vec2 uTexSize;   // content px
uniform float uTime;
uniform float uMotion;   // 0 = reduced motion (no flicker/roll/grain animation)
uniform float uOn;       // power-on 0..1
uniform float uOff;      // power-off 0..1
uniform float uCurve;
uniform float uDpr;
uniform float uZoom;     // exit: camera pushes into the glass (1 = at rest)
uniform float uFlat;     // exit: curvature, scanlines, mask, fringe and grain fade out
uniform float uTint;     // exit: royal blue -> HOLO navy
uniform float uGrid;     // exit: faint holo grid fades in

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float sdRound(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag - uRect.xy) / uRect.zw;
  vec2 rc = (frag - (uRect.xy + 0.5 * uRect.zw)) / uZoom; // zoom about the screen centre
  uv = rc / uRect.zw + 0.5;
  vec2 cc = uv - 0.5;
  // barrel distortion (aspect-aware so the bulge is round)
  vec2 asp = vec2(uRect.z / uRect.w, 1.0);
  float r2 = dot(cc * asp, cc * asp) / dot(asp, asp) * 4.0;
  vec2 d = cc * (1.0 + uCurve * (1.0 - uFlat) * r2);

  // power on: horizontal line grows, then opens vertically; power off reverses into a dot
  float sx = max(0.002, smoothstep(0.0, 0.28, uOn) * (1.0 - smoothstep(0.5, 0.85, uOff)));
  float sy = max(0.004, smoothstep(0.28, 0.8, uOn) * (1.0 - smoothstep(0.0, 0.5, uOff)));
  float white = max(1.0 - smoothstep(0.3, 1.0, uOn), smoothstep(0.0, 0.45, uOff));
  float alive = (1.0 - smoothstep(0.85, 1.0, uOff)) * step(0.001, uOn);

  vec2 half_ = 0.5 * uRect.zw;
  float rad = min(uRect.z, uRect.w) * 0.055;
  float sdGlass = sdRound(d * uRect.zw, half_, rad);
  float glass = 1.0 - smoothstep(-1.0, 1.0, sdGlass);

  vec2 p = d / vec2(sx, sy);
  vec2 suv = p + 0.5;
  float sdImg = sdRound(p * uRect.zw, half_, rad);
  float img = (1.0 - smoothstep(-1.5, 1.5, sdImg)) * alive;

  // content with radial RGB fringe
  vec2 fr = cc * (0.0016 + 0.0045 * r2) * (1.0 - uFlat);
  vec3 col;
  col.r = texture(uTex, suv + fr).r;
  col.g = texture(uTex, suv).g;
  col.b = texture(uTex, suv - fr).b;
  // phosphor bloom from the mipmapped copy
  vec3 bloom = textureLod(uGlow, suv, 2.0).rgb * 0.55 + textureLod(uGlow, suv, 3.5).rgb * 0.45;
  col += bloom * 0.28 + max(bloom - 0.55, 0.0) * 0.6;

  // scanlines per content row + aperture grille per device column triad
  float row = fract(suv.y * uTexSize.y);
  col *= mix(0.74 + 0.34 * sin(row * 3.14159265), 1.0, uFlat);
  float m = mod(floor(frag.x / max(1.0, uDpr)), 3.0);
  vec3 grille = m < 1.0 ? vec3(1.07, 0.95, 0.95) : (m < 2.0 ? vec3(0.95, 1.07, 0.95) : vec3(0.95, 0.95, 1.07));
  col *= mix(grille, vec3(1.0), uFlat);

  // vignette, flicker, rolling band, grain
  float vig = mix(1.0 - 0.6 * pow(clamp(length(cc * vec2(1.0, 1.1)) * 1.3, 0.0, 1.0), 2.6), 1.0, uFlat);
  float flick = 1.0 + uMotion * (0.012 * sin(uTime * 59.0) + 0.009 * sin(uTime * 7.3));
  float bandY = fract(uTime * 0.075) * 1.6 - 0.3;
  float band = uMotion * 0.06 * exp(-pow((1.0 - suv.y) - bandY, 2.0) * 60.0);
  float grain = (hash(floor(frag / max(1.0, uDpr)) + fract(uTime * 7.0) * 91.0 * uMotion) - 0.5) * 0.05 * (1.0 - uFlat);
  col = col * vig * flick + band + grain;
  col = mix(col, vec3(1.0, 1.0, 1.05) * 1.25, white);

  // glass when the tube is dark, and the bezel around it
  vec3 off = vec3(0.028, 0.03, 0.036) + 0.012 * (1.0 - length(cc));
  vec3 screen = mix(off, col, img);
  float edge = exp(-max(sdGlass, 0.0) / (14.0 * uDpr));
  vec3 bezel = vec3(0.018, 0.018, 0.024) + vec3(0.16, 0.16, 0.42) * edge * 0.35 * alive * (1.0 - white);
  // a faint highlight on the bezel lip
  bezel += vec3(0.05) * smoothstep(3.0 * uDpr, 0.0, abs(sdGlass - 3.0 * uDpr));
  vec3 outc = mix(bezel, screen, glass);
  // exit: the HOLO navy with a radial pool of light and a faint grid (what the how-to sits on)
  if (uTint > 0.0) {
    vec2 vp = gl_FragCoord.xy / uDpr;
    vec2 sc = (gl_FragCoord.xy - (uRect.xy + 0.5 * uRect.zw)) / max(uRect.z, uRect.w);
    vec3 navy = mix(vec3(0.028, 0.10, 0.25), vec3(0.008, 0.031, 0.078), smoothstep(0.0, 0.62, length(sc)));
    vec2 gp = vp / 48.0;
    vec2 gl = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
    float line = 1.0 - min(min(gl.x, gl.y), 1.0);
    navy += vec3(0.18, 0.55, 1.0) * line * 0.09 * uGrid * (1.0 - smoothstep(0.2, 0.75, length(sc)));
    outc = mix(outc, navy, uTint);
  }
  fragColor = vec4(outc, 1.0);
}
`;

export type Crt = {
  /** screen rect in CSS px (x, y from top-left) inside the canvas */
  layout: (cssW: number, cssH: number, rect: { x: number; y: number; w: number; h: number }) => void;
  contentChanged: () => void;
  render: (tSeconds: number) => void;
  set: (u: Partial<{ on: number; off: number; motion: number; zoom: number; flat: number; tint: number; grid: number }>) => void;
  /** FPS governor hook: drop the render resolution one step; false when already at the floor. */
  lowerResolution: () => boolean;
  dispose: () => void;
};

export function createCrt(canvas: HTMLCanvasElement, content: HTMLCanvasElement, opts: { dprCap?: number } = {}): Crt | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  let dpr = Math.min(window.devicePixelRatio || 1, opts.dprCap ?? 1.5);
  renderer.setPixelRatio(dpr);
  let last = { w: 1, h: 1, rect: { x: 0, y: 0, w: 1, h: 1 } };
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const tex = new THREE.CanvasTexture(content);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  const glow = new THREE.CanvasTexture(content);
  glow.magFilter = THREE.LinearFilter;
  glow.minFilter = THREE.LinearMipmapLinearFilter;
  glow.generateMipmaps = true;
  glow.colorSpace = THREE.NoColorSpace;

  const uniforms = {
    uTex: { value: tex },
    uGlow: { value: glow },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uTexSize: { value: new THREE.Vector2(content.width, content.height) },
    uTime: { value: 0 },
    uMotion: { value: 1 },
    uOn: { value: 0 },
    uOff: { value: 0 },
    uCurve: { value: 0.045 },
    uDpr: { value: dpr },
    uZoom: { value: 1 },
    uFlat: { value: 0 },
    uTint: { value: 0 },
    uGrid: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false });
  const geo = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    layout(cssW, cssH, rect) {
      last = { w: cssW, h: cssH, rect };
      renderer.setPixelRatio(dpr);
      renderer.setSize(cssW, cssH, false);
      uniforms.uDpr.value = dpr;
      uniforms.uRect.value.set(rect.x * dpr, (cssH - rect.y - rect.h) * dpr, rect.w * dpr, rect.h * dpr);
    },
    lowerResolution() {
      if (dpr <= 0.75) return false;
      dpr = Math.max(0.75, dpr * 0.75);
      this.layout(last.w, last.h, last.rect);
      return true;
    },
    contentChanged() {
      tex.needsUpdate = true;
      glow.needsUpdate = true;
    },
    render(t) {
      uniforms.uTime.value = t;
      renderer.render(scene, cam);
    },
    set(u) {
      if (u.on != null) uniforms.uOn.value = u.on;
      if (u.off != null) uniforms.uOff.value = u.off;
      if (u.motion != null) uniforms.uMotion.value = u.motion;
      if (u.zoom != null) uniforms.uZoom.value = u.zoom;
      if (u.flat != null) uniforms.uFlat.value = u.flat;
      if (u.tint != null) uniforms.uTint.value = u.tint;
      if (u.grid != null) uniforms.uGrid.value = u.grid;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
      glow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
