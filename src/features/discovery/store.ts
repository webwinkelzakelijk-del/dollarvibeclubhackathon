"use client";
import { useSyncExternalStore } from "react";
import type { Match, TourScript } from "./match";

/**
 * Tiny client stores shared by every Lane H slot (GroundLayer, SkyLayer, Hud, ScreenOverlay, profile tab...).
 * Slots are rendered in different places by the host, so they talk through these instead of props.
 * Nothing here matters for correctness on the server; persistence is Postgres (bookmarks/collections)
 * or localStorage (recently visited, mute) only.
 */

type Listener = () => void;
export type Store<T> = { get: () => T; set: (next: T | ((prev: T) => T)) => void; subscribe: (l: Listener) => () => void };

export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const ls = new Set<Listener>();
  return {
    get: () => state,
    set: (next) => {
      const v = typeof next === "function" ? (next as (p: T) => T)(state) : next;
      if (Object.is(v, state)) return;
      state = v;
      for (const l of [...ls]) l();
    },
    subscribe: (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
  };
}

export function useStore<T>(s: Store<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(body.error ?? `HTTP ${res.status}`), { status: res.status });
  return body;
}

/* ----------------------------------- matches ---------------------------------- */

export type MatchesState = { sig: string; source: string; pending: boolean; matches: Record<string, Match[]> } | null;
export const matchesStore = createStore<MatchesState>(null);
let matchesKey = "";
let matchesPoll: ReturnType<typeof setTimeout> | undefined;
let polls = 0;

/** (Re)load matches when the set of live room versions changes. Polls a few times while Claude is still writing intros. */
export function ensureMatches(worldKey: string) {
  if (worldKey === matchesKey) return;
  matchesKey = worldKey;
  polls = 0;
  void loadMatches();
}

async function loadMatches() {
  clearTimeout(matchesPoll);
  try {
    const data = await json<NonNullable<MatchesState>>("/api/discovery/matches");
    matchesStore.set(data);
    if (data.pending && polls++ < 6) matchesPoll = setTimeout(loadMatches, 5000 + polls * 3000);
  } catch {
    matchesPoll = setTimeout(loadMatches, 8000);
  }
}

/* ------------------------------------ hover ----------------------------------- */

/** Room under the pointer (from the walkways layer's pointer tracking). */
export const hoverStore = createStore<string | null>(null);

/** True while the tab is hidden or the map is zoomed far out: animations pause. */
export const pausedStore = createStore(false);

/* ------------------------------------ panels ---------------------------------- */

export type Panel = "search" | "new" | "saved" | null;
export const panelStore = createStore<Panel>(null);

/* ------------------------------------- tour ----------------------------------- */

export type TourState = {
  status: "idle" | "loading" | "playing" | "paused";
  script: TourScript | null;
  index: number;
  muted: boolean;
  speaking: boolean;
};
export const tourStore = createStore<TourState>({ status: "idle", script: null, index: 0, muted: readLocal("vt.discovery.muted") === "1", speaking: false });

let tourPrefetch: Promise<TourScript> | null = null;
export function prefetchTour(): Promise<TourScript> {
  tourPrefetch ??= json<TourScript & { pending?: boolean }>("/api/discovery/tour").then((t) => {
    // A Claude-written script may land a few seconds later: allow one refetch next time.
    if (t.pending) setTimeout(() => (tourPrefetch = null), 6000);
    return t;
  });
  tourPrefetch.catch(() => (tourPrefetch = null));
  return tourPrefetch;
}

/* --------------------------------- bookmarks ---------------------------------- */

export type SavedState = { loaded: boolean; signedIn: boolean; bookmarks: string[]; collections: CollectionLite[] };
export type CollectionLite = { id: string; name: string; description: string; slugs: string[]; updatedAt: string };
export const savedStore = createStore<SavedState>({ loaded: false, signedIn: false, bookmarks: [], collections: [] });
/* ------------------------------ recently visited ------------------------------ */

export function readLocal(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writeLocal(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

const VISITED = "vt.discovery.visited";
export function recentlyVisited(): string[] {
  try {
    const v = JSON.parse(readLocal(VISITED) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function markVisited(slug: string) {
  const list = [slug, ...recentlyVisited().filter((s) => s !== slug)].slice(0, 12);
  writeLocal(VISITED, JSON.stringify(list));
}

export function loginHref(): string {
  if (typeof window === "undefined") return "/login";
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/* --------------------------------- clock / media -------------------------------- */

let nowValue: number | null = null;
const nowSubs = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | undefined;
function subscribeNow(cb: () => void) {
  nowSubs.add(cb);
  if (nowValue === null) nowValue = Date.now();
  nowTimer ??= setInterval(() => {
    nowValue = Date.now();
    for (const l of nowSubs) l();
  }, 60_000);
  queueMicrotask(cb);
  return () => {
    nowSubs.delete(cb);
    if (!nowSubs.size) {
      clearInterval(nowTimer);
      nowTimer = undefined;
    }
  };
}
/** Minute-resolution clock; null during SSR / first paint (time-based UI is computed on the client). */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeNow,
    () => nowValue,
    () => null,
  );
}

function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
}
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    () => false,
  );
}
