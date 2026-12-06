/**
 * H-TV FILM GRAIN (our own GLSL + CSS; nothing taken from any site bundle).
 *
 * Two carriers, one look:
 *  - GL: the map composer's OUTPUT pass with grain merged in (the last pass, so no extra fullscreen draw or target).
 *    Grain is applied in display space, luminance-weighted (most in the midtones, less in the blacks / whites),
 *    two cell sizes mixed per refresh (slight size variation), refreshed at 24 fps from the engine clock.
 *    Reduced motion: one frozen pattern. Tiers 0-1 have no composer: the CSS layer covers tier 1, tier 0 has none.
 *  - CSS (`.vt-grain`, ./grain.css): one tiny SVG-turbulence tile, mix-blend overlay (luminance weighting for free),
 *    moved in 24 fps steps by a compositor-only transform animation. Pointer-events none, zero layout cost.
 *    It hides itself while the GL pass carries the grain (`html[data-grain="gl"]`), on tier 0, and freezes with
 *    prefers-reduced-motion.
 */
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/** grain strength in display space (peak deviation ~ 2 x this in the midtones) */
export const GRAIN_AMOUNT = 0.03;
export const GRAIN_FPS = 24;

const GRAIN_PARS = /* glsl */ `
uniform float uGrain;
uniform float uGrainSeed;
float vtGrainHash(vec2 p) {
  p = fract(p * vec2(0.3183099, 0.3678794)) + vec2(0.71, 0.113);
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
`;

// applied after the sRGB transfer, so the weights act on what the eye sees
const GRAIN_APPLY = /* glsl */ `
  if (uGrain > 0.0) {
    vec2 px = gl_FragCoord.xy;
    float s = uGrainSeed;
    vec2 o = vec2(fract(s * 0.6180339) * 917.0, fract(s * 0.7548776) * 613.0);
    // fine grain (1 px) + a coarser cell (~1.8 px) whose mix changes per refresh: slight size variation
    float fine = vtGrainHash(px + o) + vtGrainHash(px + o.yx + 37.0) - 1.0;
    float coarse = vtGrainHash(floor((px + o) / 1.8)) * 2.0 - 1.0;
    float n = mix(fine, coarse, 0.25 + 0.2 * fract(s * 0.37));
    float L = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float w = 0.5 + 0.5 * clamp(4.0 * L * (1.0 - L), 0.0, 1.0);
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + n * uGrain * w, 0.0, 1.0);
  }
`;

export type GrainOutputPass = OutputPass & {
  /** amplitude (0 = off); the engine also mirrors it to <html data-grain> */
  setAmount: (a: number) => void;
  /** seconds on the engine clock; the pattern refreshes at 24 fps (frozen when `frozen`) */
  tick: (t: number) => void;
  amount: () => number;
};

/** an OutputPass (tone mapping + sRGB, exactly three's) with the grain merged in after the transfer */
export function createGrainOutputPass(opts: { frozen?: boolean } = {}): GrainOutputPass {
  const pass = new OutputPass() as GrainOutputPass;
  const m = pass.material;
  m.uniforms.uGrain = { value: GRAIN_AMOUNT };
  m.uniforms.uGrainSeed = { value: 1 };
  m.fragmentShader = m.fragmentShader
    .replace("varying vec2 vUv;", `varying vec2 vUv;\n${GRAIN_PARS}`)
    .replace(/(#ifdef SRGB_TRANSFER[\s\S]*?#endif)/, `$1\n${GRAIN_APPLY}`);
  m.needsUpdate = true;
  let amount = GRAIN_AMOUNT;
  pass.setAmount = (a) => {
    amount = Math.max(0, a);
    m.uniforms.uGrain.value = amount;
  };
  pass.amount = () => amount;
  pass.tick = (t) => {
    if (!opts.frozen) m.uniforms.uGrainSeed.value = 1 + Math.floor(t * GRAIN_FPS);
  };
  return pass;
}

/** tell the CSS layer whether the GL pass carries the grain right now */
export function markGlGrain(on: boolean) {
  try {
    const el = document.documentElement;
    if (on) el.setAttribute("data-grain", "gl");
    else if (el.getAttribute("data-grain") === "gl") el.removeAttribute("data-grain");
  } catch {}
}
