/**
 * ENGINE POLICY — the one place that decides 2D (DOM map) vs 3D (three.js city). No three.js import here.
 *
 * To make 3D the default: set DEFAULT_ENGINE = "3d" below, or NEXT_PUBLIC_DEFAULT_ENGINE=3d at build time.
 *
 * Order of precedence:
 *   1. `?engine=2d|3d` in the URL (explicit; persisted)
 *   2. an explicit choice from the tools-rail toggle (localStorage.vt_engine; persisted)
 *   3. DEFAULT_ENGINE — and when that is 3d, devices that should not run it get 2D automatically:
 *      no WebGL2, Data Saver, deviceMemory <= 2 GB, a failed start / fps probe / context loss this session.
 * The server reads the `vt_engine` cookie (effective mode) to start the 3D download early.
 */
export type EngineMode = "2d" | "3d" | "mall";
/** Engines drawn by WebGL (everything except the DOM map). */
export const isWebGLEngine = (m: EngineMode) => m !== "2d";
const isMode = (v: unknown): v is EngineMode => v === "2d" || v === "3d" || v === "mall";

const ENV = process.env.NEXT_PUBLIC_DEFAULT_ENGINE;
export const DEFAULT_ENGINE: EngineMode = isMode(ENV) ? ENV : "3d";

/** fps probe: the 3D engine is dropped if it renders slower than this for 2 s at the low tier. */
export const MIN_FPS = 20;

export type EngineChoice = { mode: EngineMode; explicit: boolean; reason?: string };

function explicitChoice(): EngineMode | null {
  try {
    const q = new URLSearchParams(window.location.search).get("engine");
    if (isMode(q)) {
      localStorage.setItem("vt_engine", q);
      return q;
    }
    const s = localStorage.getItem("vt_engine");
    return isMode(s) ? s : null;
  } catch {
    return null;
  }
}

/** Why this device should not run 3D by default (null = fine). */
export function weakDeviceReason(): string | null {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (!hasWebGL2()) return "no WebGL2";
  if (n.connection?.saveData) return "Data Saver is on";
  if (n.deviceMemory != null && n.deviceMemory <= 2) return "low memory";
  if (engineFailedThisSession()) return "3D was slow earlier";
  return null;
}

/** The engine to start with on this device. */
export function chooseEngine(): EngineChoice {
  let choice: EngineChoice;
  const ex = explicitChoice();
  if (ex === "2d") choice = { mode: "2d", explicit: true };
  else if (ex) choice = hasWebGL2() ? { mode: ex, explicit: true } : { mode: "2d", explicit: true, reason: "3D view needs WebGL2" };
  else if (DEFAULT_ENGINE !== "2d") {
    const why = weakDeviceReason();
    choice = why ? { mode: "2d", explicit: false, reason: why } : { mode: DEFAULT_ENGINE, explicit: false };
  } else choice = { mode: "2d", explicit: false };
  setEngineCookie(choice.mode);
  return choice;
}

/** Tools-rail toggle: an explicit, persisted choice. */
export function setExplicitEngine(m: EngineMode) {
  try {
    localStorage.setItem("vt_engine", m);
    if (m !== "2d") sessionStorage.removeItem("vt_engine_failed");
  } catch {}
  setEngineCookie(m);
}

/** @deprecated use chooseEngine() */
export function wantedEngine(): EngineMode {
  return chooseEngine().mode;
}

export function hasWebGL2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    const ok = !!gl;
    (gl as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/** The server reads this cookie to start in the right engine (and stream the 3D code early). */
export function setEngineCookie(m: EngineMode) {
  try {
    if (!document.cookie.includes(`vt_engine=${m}`)) document.cookie = `vt_engine=${m}; path=/; max-age=31536000; samesite=lax`;
  } catch {}
}

/** Remember a 3D failure for this session so we don't retry a broken / slow GPU on every page view. */
export function markEngineFailed(reason: string) {
  try {
    sessionStorage.setItem("vt_engine_failed", reason.slice(0, 200));
  } catch {}
  setEngineCookie("2d");
}
export function engineFailedThisSession(): boolean {
  try {
    return !!sessionStorage.getItem("vt_engine_failed");
  } catch {
    return false;
  }
}
