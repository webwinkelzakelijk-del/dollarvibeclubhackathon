/**
 * T-8 — DEVICE TIERS. Five frozen settings objects chosen at startup from the GPU name
 * (WEBGL_debug_renderer_info), CPU cores, device memory, screen size and Data Saver. The engine still speaks
 * low / medium / high (`quality`): potato and ultra are aliases with their own extras (DPR, particles, ...).
 * No three.js import: safe for the first-paint bundle.
 */
export type Tier = "potato" | "low" | "medium" | "high" | "ultra";
export type Quality = "low" | "medium" | "high";
export const TIER_ORDER: readonly Tier[] = ["potato", "low", "medium", "high", "ultra"];

export type TierSettings = Readonly<{
  tier: Tier;
  /** what the existing engine code understands */
  quality: Quality;
  /** devicePixelRatio cap */
  dpr: number;
  /** MSAA on the default framebuffer (post-chain SMAA is decided by quality) */
  msaa: boolean;
  bloom: boolean;
  shadows: boolean;
  /** particle multiplier for rain / snow / motes / sparkles (0..1) */
  particles: number;
  /** sign / ad-board animation */
  signAnim: boolean;
  /** frame-rate cap for ambient-only animation (0 = static ambient) */
  ambientFps: number;
  /** city rings around the dome (0 = none) */
  cityRings: number;
  /** label density (0..1) */
  labels: number;
  /** planar reflector resolution scale (0 = off) */
  reflector: number;
}>;

export const TIERS: Readonly<Record<Tier, TierSettings>> = Object.freeze({
  potato: Object.freeze({ tier: "potato", quality: "low", dpr: 0.75, msaa: false, bloom: false, shadows: false, particles: 0, signAnim: false, ambientFps: 0, cityRings: 0, labels: 0.4, reflector: 0 }),
  low: Object.freeze({ tier: "low", quality: "low", dpr: 1, msaa: false, bloom: false, shadows: false, particles: 0.3, signAnim: false, ambientFps: 0, cityRings: 1, labels: 0.6, reflector: 0 }),
  medium: Object.freeze({ tier: "medium", quality: "medium", dpr: 1.25, msaa: true, bloom: false, shadows: true, particles: 0.6, signAnim: true, ambientFps: 30, cityRings: 2, labels: 0.8, reflector: 0.25 }),
  high: Object.freeze({ tier: "high", quality: "high", dpr: 1.5, msaa: true, bloom: true, shadows: true, particles: 1, signAnim: true, ambientFps: 30, cityRings: 3, labels: 1, reflector: 0.5 }),
  ultra: Object.freeze({ tier: "ultra", quality: "high", dpr: 2, msaa: true, bloom: true, shadows: true, particles: 1, signAnim: true, ambientFps: 60, cityRings: 3, labels: 1, reflector: 1 }),
} as const);

export const tierFromQuality = (q: Quality): Tier => q;
export const qualityOf = (t: Tier): Quality => TIERS[t].quality;

export type TierGuess = { tier: Tier; gpu: string; why: string };
let active: Tier | null = null;
/** the tier the fps governor settled on (null = the device's startup tier) */
export const activeTier = () => active;
export const setActiveTier = (t: Tier | null) => void (active = t);
let cached: TierGuess | null = null;

/** The GPU's renderer string ("" when hidden), probed once with a throwaway context. */
export function gpuName(): { name: string; caveat: boolean } {
  if (typeof document === "undefined") return { name: "", caveat: false };
  try {
    const c = document.createElement("canvas");
    // failIfMajorPerformanceCaveat: null = the browser would run WebGL in software
    const strict = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
    const gl = strict ?? (document.createElement("canvas").getContext("webgl2") as WebGL2RenderingContext | null);
    if (!gl) return { name: "", caveat: true };
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { name, caveat: !strict };
  } catch {
    return { name: "", caveat: false };
  }
}

/** Startup tier for this device (cached). `?tier=` overrides (testing). */
export function detectTier(): TierGuess {
  if (cached) return cached;
  if (typeof window === "undefined") return { tier: "medium", gpu: "", why: "server" };
  const q = new URLSearchParams(window.location.search).get("tier") as Tier | null;
  if (q && q in TIERS) return (cached = { tier: q, gpu: "", why: "?tier" });
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = n.deviceMemory ?? 8;
  const cores = n.hardwareConcurrency ?? 8;
  const px = window.screen.width * window.screen.height * Math.min(3, window.devicePixelRatio || 1) ** 2;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900);
  const { name, caveat } = gpuName();
  const g = name.toLowerCase();
  const pick = (tier: Tier, why: string) => (cached = { tier, gpu: name, why });

  if (caveat || /swiftshader|llvmpipe|softpipe|software|microsoft basic render/.test(g)) return pick("potato", "software renderer");
  if (n.connection?.saveData) return pick("low", "Data Saver");
  if (mem <= 2 || cores <= 2) return pick("potato", "≤ 2 GB / ≤ 2 cores");
  // weak mobile GPUs: old Mali (T-series, G31-G57), Adreno 3xx-5xx, PowerVR, Intel HD (pre-Iris)
  if (/mali-(t|g[1-5]\d\b)|adreno \(tm\) [345]\d\d|adreno [345]\d\d|powervr|sgx|videocore/.test(g)) return pick(mem <= 3 ? "potato" : "low", "weak mobile GPU");
  if (/intel.*(hd graphics|uhd graphics 6\d\d)|intel\(r\) hd/.test(g)) return pick("low", "older integrated GPU");
  if (/apple (m\d|gpu)/.test(g) && !mobile) return pick(cores >= 8 ? "high" : "medium", "Apple Silicon");
  if (/apple/.test(g) && mobile) return pick(mem >= 6 ? "medium" : "low", "iPhone / iPad GPU");
  if (/nvidia|geforce|rtx|quadro|radeon rx|radeon pro|arc a\d/.test(g)) return pick(cores >= 8 && mem >= 8 ? "ultra" : "high", "discrete GPU");
  if (mobile) return pick(mem >= 6 && cores >= 8 ? "medium" : "low", "phone / tablet");
  if (mem <= 4 || cores <= 4) return pick("medium", "≤ 4 GB / ≤ 4 cores");
  // Iris Xe / Radeon integrated / unknown desktop: big screens push pixels
  return pick(px > 3840 * 2160 ? "medium" : "high", "desktop");
}
