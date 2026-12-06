/**
 * F-2 SEASONS — client store. The season lives on <html>: `class="season-christmas"` + `data-season="christmas"`
 * (server-rendered by the root layout on dynamic pages; SeasonSync fetches it on prerendered ones). Switching is
 * instant and fully reversible: the class goes, the CSS goes with it, and the world layer zeroes its one uniform set.
 * No three.js here.
 */
import { isSeason, seasonClass, SEASONS, type Season } from "./types";

type Listener = (s: Season, prev: Season) => void;
const listeners = new Set<Listener>();

export function currentSeason(): Season {
  if (typeof document === "undefined") return "none";
  const v = document.documentElement.dataset.season;
  return isSeason(v) ? v : "none";
}

/** apply a season to this page now (no reload). Unknown values count as "none". */
export function applySeason(next: unknown): Season {
  const s: Season = isSeason(next) ? next : "none";
  if (typeof document === "undefined") return s;
  const el = document.documentElement;
  const prev = currentSeason();
  for (const x of SEASONS) {
    const c = seasonClass(x);
    if (c) el.classList.toggle(c, x === s);
  }
  if (s === "none") delete el.dataset.season;
  else el.dataset.season = s;
  el.dataset.seasonSrc = "live";
  if (prev !== s) for (const cb of [...listeners]) cb(s, prev);
  return s;
}

/** subscribe to season switches (cb also runs once now with the current season when `now` is set) */
export function onSeason(cb: Listener, now = false): () => void {
  listeners.add(cb);
  if (now) cb(currentSeason(), "none");
  return () => listeners.delete(cb);
}

/** e2e / devtools: window.__vtSeason.set("christmas") previews a season locally (not saved) */
if (typeof window !== "undefined") {
  (window as unknown as { __vtSeason?: unknown }).__vtSeason = { get: currentSeason, set: applySeason };
}
