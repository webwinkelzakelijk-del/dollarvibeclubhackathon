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

/** Room under the pointer (from the GroundLayer's pointer tracking). */
export const hoverStore = createStore<string | null>(null);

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
let savedLoading: Promise<void> | null = null;

export function loadSaved(force = false): Promise<void> {
  if (savedLoading && !force) return savedLoading;
  savedLoading = (async () => {
    try {
      const [b, c] = await Promise.all([
        json<{ signedIn: boolean; slugs: string[] }>("/api/discovery/bookmarks"),
        json<{ signedIn: boolean; collections: CollectionLite[] }>("/api/discovery/collections"),
      ]);
      savedStore.set({ loaded: true, signedIn: b.signedIn, bookmarks: b.slugs, collections: c.collections });
    } catch {
      savedStore.set((s) => ({ ...s, loaded: true }));
    }
  })();
  return savedLoading;
}

export async function toggleBookmark(slug: string): Promise<boolean> {
  const on = !savedStore.get().bookmarks.includes(slug);
  savedStore.set((s) => ({ ...s, bookmarks: on ? [slug, ...s.bookmarks] : s.bookmarks.filter((x) => x !== slug) }));
  try {
    const r = on
      ? await json<{ slugs: string[] }>("/api/discovery/bookmarks", { method: "POST", body: JSON.stringify({ slug }) })
      : await json<{ slugs: string[] }>(`/api/discovery/bookmarks?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
    savedStore.set((s) => ({ ...s, bookmarks: r.slugs }));
    return on;
  } catch (e) {
    savedStore.set((s) => ({ ...s, bookmarks: on ? s.bookmarks.filter((x) => x !== slug) : [slug, ...s.bookmarks] }));
    throw e;
  }
}

export async function createCollection(name: string, slugs: string[], description = ""): Promise<CollectionLite> {
  const r = await json<{ collection: CollectionLite }>("/api/discovery/collections", { method: "POST", body: JSON.stringify({ name, description, slugs }) });
  savedStore.set((s) => ({ ...s, collections: [r.collection, ...s.collections] }));
  return r.collection;
}

export async function setInCollection(id: string, slug: string, on: boolean): Promise<void> {
  const r = on
    ? await json<{ slugs: string[] }>(`/api/discovery/collections/${id}/items`, { method: "POST", body: JSON.stringify({ slug }) })
    : await json<{ slugs: string[] }>(`/api/discovery/collections/${id}/items?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
  savedStore.set((s) => ({ ...s, collections: s.collections.map((c) => (c.id === id ? { ...c, slugs: r.slugs } : c)) }));
}

export async function deleteCollection(id: string): Promise<void> {
  await json(`/api/discovery/collections/${id}`, { method: "DELETE" });
  savedStore.set((s) => ({ ...s, collections: s.collections.filter((c) => c.id !== id) }));
}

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
