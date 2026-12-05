/**
 * Engine switch (no three.js import here). Default = the 2D map.
 * `?engine=3d` / `?engine=2d` sets and persists localStorage.vt_engine; 3D also needs WebGL2.
 */
export type EngineMode = "2d" | "3d";

export function wantedEngine(): EngineMode {
  try {
    const q = new URLSearchParams(window.location.search).get("engine");
    if (q === "3d" || q === "2d") {
      localStorage.setItem("vt_engine", q);
      setEngineCookie(q);
      return q;
    }
    const m = localStorage.getItem("vt_engine") === "3d" ? "3d" : "2d";
    setEngineCookie(m);
    return m;
  } catch {
    return "2d";
  }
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

/** The server reads this cookie to skip 2D art downloads when the 3D engine will draw the city. */
export function setEngineCookie(m: EngineMode) {
  try {
    if (!document.cookie.includes(`vt_engine=${m}`)) document.cookie = `vt_engine=${m}; path=/; max-age=31536000; samesite=lax`;
  } catch {}
}

/** Remember a 3D failure for this session so we don't retry a broken GPU on every page view. */
export function markEngineFailed(reason: string) {
  try {
    sessionStorage.setItem("vt_engine_failed", reason.slice(0, 200));
    setEngineCookie("2d");
  } catch {}
}
export function engineFailedThisSession(): boolean {
  try {
    return !!sessionStorage.getItem("vt_engine_failed");
  } catch {
    return false;
  }
}
