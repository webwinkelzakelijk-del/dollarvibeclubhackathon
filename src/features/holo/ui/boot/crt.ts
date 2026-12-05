/**
 * CRT monitor pass: one full-screen quad (three.js) that turns the low-res boot content canvas
 * into a curved, glowing tube in the brief palette: barrel distortion, rounded glass + dark bezel,
 * scanlines, aperture grille, teal phosphor bloom (mip-blurred copy), RGB fringe, vignette, grain,
 * flicker, a sweeping signal line, the plotted district map (plot.ts) under the text layer, the
 * pulsing ON AIR tag, and the power-on / power-off line animations.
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
uniform sampler2D uTex;    // text layer (alpha = opaque text / panels, transparent over the map)
uniform sampler2D uGlow;   // same, mipmapped, for phosphor bloom
uniform sampler2D uPlot;   // encoded district plot (see plot.ts): R coverage, G road time*R, B block time*R
uniform float uHasPlot;
uniform float uPlotT;      // roads traced up to this time
uniform float uBlockT;     // blocks shown up to this time
uniform vec4 uAir;         // ON AIR tag in content px (x, y from top, w, h): pulses here
uniform vec4 uRect;        // screen rect in device px: x, y (from bottom), w, h
uniform vec2 uTexSize;     // content px
uniform float uTime;
uniform float uMotion;     // 0 = reduced motion (no flicker/roll/grain/sweep animation)
uniform float uOn;         // power-on 0..1
uniform float uOff;        // power-off 0..1
uniform float uCurve;
uniform float uDpr;
uniform float uZoom;       // exit: camera pushes into the glass (1 = at rest)
uniform float uFlat;       // exit: curvature, scanlines, mask, fringe and grain fade out

// the brief palette (sRGB values; the canvases are uploaded untouched)
const vec3 CANVAS = vec3(0.0627, 0.0824, 0.1137);
const vec3 CREAM = vec3(0.957, 0.945, 0.914);
const vec3 TEAL = vec3(0.447, 0.776, 0.741);
const vec3 GOLD = vec3(0.949, 0.753, 0.420);
const vec3 SHADOW = vec3(0.337, 0.400, 0.459);

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float sdRound(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 rc = (frag - (uRect.xy + 0.5 * uRect.zw)) / uZoom; // zoom about the screen centre
  vec2 uv = rc / uRect.zw + 0.5;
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
  float rad = min(uRect.z, uRect.w) * 0.055 * (1.0 - uFlat);
  float sdGlass = sdRound(d * uRect.zw, half_, rad);
  float glass = 1.0 - smoothstep(-1.0, 1.0, sdGlass);

  vec2 p = d / vec2(sx, sy);
  vec2 suv = p + 0.5;
  float sdImg = sdRound(p * uRect.zw, half_, rad);
  float img = (1.0 - smoothstep(-1.5, 1.5, sdImg)) * alive;

  // the signal line: a thin teal line sweeping down the tube, a short trail above it, and a little
  // horizontal tearing where it passes (motion only; gone once the glass flattens)
  float sweep = uMotion * (1.0 - uFlat);
  float ly = 1.2 - fract(uTime / 3.6) * 1.45;
  float dy = suv.y - ly;
  float tear = exp(-dy * dy * 3000.0) * sweep;
  suv.x += tear * 0.0035 * sin(suv.y * 700.0 + uTime * 37.0);
  float sline = exp(-dy * dy * 160000.0) * sweep;
  float trail = step(0.0, dy) * exp(-dy * 16.0) * 0.06 * sweep;

  // text layer with radial RGB fringe
  vec2 fr = cc * (0.0016 + 0.0045 * r2) * (1.0 - uFlat);
  vec4 tc = texture(uTex, suv);
  vec3 txt = vec3(texture(uTex, suv + fr).r, tc.g, texture(uTex, suv - fr).b);
  float ta = tc.a;
  // ON AIR pulse (content px, y from the top)
  vec2 cpx = vec2(suv.x, 1.0 - suv.y) * uTexSize;
  float inAir = step(uAir.x, cpx.x) * step(cpx.x, uAir.x + uAir.z) * step(uAir.y, cpx.y) * step(cpx.y, uAir.y + uAir.w);
  float pulse = 0.5 + 0.5 * sin(uTime * 4.2);
  txt *= mix(1.0, mix(0.45, 1.12, mix(1.0, pulse, uMotion)), inAir);

  // field: Canvas with a faint Shadows grid (in content px) under the map
  vec2 gp = cpx / 12.0;
  vec2 gl = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
  float gridL = 1.0 - min(min(gl.x, gl.y), 1.0);
  vec3 field = CANVAS + SHADOW * gridL * 0.07 * (1.0 - uFlat);

  // the plotted district: teal roads tracing in behind a bright pen head, cream wire blocks popping in
  if (uHasPlot > 0.5) {
    vec3 pd = texture(uPlot, suv).rgb;
    float cov = pd.r;
    if (cov > 0.004) {
      float isRoad = step(pd.b, pd.g);
      float ro = pd.g / cov;
      float bo = pd.b / cov;
      float road = cov * isRoad * step(ro, uPlotT);
      float head = road * smoothstep(uPlotT - 0.03, uPlotT, ro);
      float blk = cov * (1.0 - isRoad) * step(bo, uBlockT);
      float flash = blk * exp(-max(uBlockT - bo, 0.0) * 40.0);
      field += TEAL * road * 0.78 + CREAM * head * 0.45 + CREAM * blk * 0.6 + GOLD * flash * 0.35;
    }
  }
  vec3 col = mix(field, txt, ta);
  // phosphor bloom from the mipmapped text copy (teal-tinted, gentle: no white blow-out)
  vec4 g1 = textureLod(uGlow, suv, 2.0);
  vec4 g2 = textureLod(uGlow, suv, 3.5);
  vec3 bloom = g1.rgb * g1.a * 0.55 + g2.rgb * g2.a * 0.45;
  col += mix(bloom, TEAL * dot(bloom, vec3(0.33)), 0.5) * 0.22;
  col += TEAL * (sline * 0.32 + trail);

  // scanlines per content row + aperture grille per device column triad
  float row = fract(suv.y * uTexSize.y);
  col *= mix(0.76 + 0.32 * sin(row * 3.14159265), 1.0, uFlat);
  float m = mod(floor(frag.x / max(1.0, uDpr)), 3.0);
  vec3 grille = m < 1.0 ? vec3(1.07, 0.95, 0.95) : (m < 2.0 ? vec3(0.95, 1.07, 0.95) : vec3(0.95, 0.95, 1.07));
  col *= mix(grille, vec3(1.0), uFlat);

  // vignette, flicker, grain
  float vig = mix(1.0 - 0.55 * pow(clamp(length(cc * vec2(1.0, 1.1)) * 1.3, 0.0, 1.0), 2.6), 1.0, uFlat);
  float flick = 1.0 + uMotion * (1.0 - uFlat) * (0.012 * sin(uTime * 59.0) + 0.009 * sin(uTime * 7.3));
  float grain = (hash(floor(frag / max(1.0, uDpr)) + fract(uTime * 7.0) * 91.0 * uMotion) - 0.5) * 0.04 * (1.0 - uFlat);
  col = col * vig * flick + grain;
  // power-on / off flash: cream phosphor, never pure white
  col = mix(col, mix(CREAM, TEAL, 0.25) * 1.08, white);

  // glass when the tube is dark, and the bezel around it (teal edge light)
  vec3 off = CANVAS * 0.45 + 0.01 * (1.0 - length(cc));
  vec3 screen = mix(off, col, img);
  float edge = exp(-max(sdGlass, 0.0) / (14.0 * uDpr));
  vec3 bezel = vec3(0.022, 0.026, 0.032) + TEAL * edge * 0.10 * alive * (1.0 - white);
  bezel += vec3(0.045) * smoothstep(3.0 * uDpr, 0.0, abs(sdGlass - 3.0 * uDpr));
  fragColor = vec4(mix(bezel, screen, glass), 1.0);
}
`;

export type Crt = {
  /** screen rect in CSS px (x, y from top-left) inside the canvas */
  layout: (cssW: number, cssH: number, rect: { x: number; y: number; w: number; h: number }) => void;
  contentChanged: () => void;
  render: (tSeconds: number) => void;
  set: (u: Partial<{ on: number; off: number; motion: number; zoom: number; flat: number; plotT: number; blockT: number }>) => void;
  /** the encoded district plot (plot.ts), uploaded once */
  setPlot: (plot: HTMLCanvasElement) => void;
  /** ON AIR tag rect in content px (x, y from the top) */
  setAir: (r: { x: number; y: number; w: number; h: number }) => void;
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

  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  let plotTex: THREE.CanvasTexture | null = null;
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
    uPlot: { value: blank as THREE.Texture },
    uHasPlot: { value: 0 },
    uPlotT: { value: 0 },
    uBlockT: { value: 0 },
    uAir: { value: new THREE.Vector4(-1, -1, 0, 0) },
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
      if (u.plotT != null) uniforms.uPlotT.value = u.plotT;
      if (u.blockT != null) uniforms.uBlockT.value = u.blockT;
    },
    setPlot(plot) {
      plotTex?.dispose();
      plotTex = new THREE.CanvasTexture(plot);
      plotTex.magFilter = THREE.LinearFilter;
      plotTex.minFilter = THREE.LinearFilter;
      plotTex.generateMipmaps = false;
      plotTex.colorSpace = THREE.NoColorSpace;
      uniforms.uPlot.value = plotTex;
      uniforms.uHasPlot.value = 1;
    },
    setAir(r) {
      uniforms.uAir.value.set(r.x, r.y, r.w, r.h);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
      glow.dispose();
      blank.dispose();
      plotTex?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
