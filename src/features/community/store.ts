"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { WorldEvent } from "@/lib/events";
import type { WorldApi } from "@/extensions/types";
import type { Goal, Summary, Wallet } from "./shared";
import { api, isFresh, reducedMotion } from "./client";

/**
 * One tiny shared store for every community slot (tile overlays, HUD, tabs).
 *  - ONE fetch of /api/community/summary (deferred to idle time), then follows SSE.
 *  - ONE onWorldEvent subscription for all tiles (ref-counted bridge), not one per room.
 *  - Per-room selectors so a tip shower on one tile re-renders only that tile.
 *  - Motion pause: animations stop while the tab is hidden or the camera is zoomed far out.
 */
export type Shower = { key: number; amount: number; name: string; tips: { x0: number; x1: number; y1: number; delay: number; dur: number }[] };
export type Party = { key: number; title: string; target: number; finisher?: string };
type State = {
  summary: Summary | null;
  wallet: Wallet | null;
  unreadThanks: number;
  showers: Record<string, Shower[]>;
  party: Party | null;
};
let state: State = { summary: null, wallet: null, unreadThanks: 0, showers: {}, party: null };
const listeners = new Set<() => void>();
const seen = new Set<number>();
let summaryLoading: Promise<void> | null = null;
let walletFor: string | null = null;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const getState = () => state;

export function loadSummary(force = false): Promise<void> {
  if (summaryLoading && !force) return summaryLoading;
  summaryLoading = api<Summary>("/api/community/summary")
    .then((summary) => set({ summary }))
    .catch(() => {
      summaryLoading = null;
    });
  return summaryLoading;
}

/** Defer the first summary fetch until the browser is idle (never on the critical path). */
let idleQueued = false;
function loadSummaryWhenIdle() {
  if (idleQueued || state.summary || typeof window === "undefined") return;
  idleQueued = true;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => void loadSummary(), { timeout: 2500 });
  else window.setTimeout(() => void loadSummary(), 1200);
}

export async function loadWallet(viewerId: string | null, force = false): Promise<void> {
  if (!viewerId) {
    walletFor = null;
    if (state.wallet) set({ wallet: null, unreadThanks: 0 });
    return;
  }
  if (walletFor === viewerId && !force) return;
  walletFor = viewerId;
  try {
    const r = await api<{ wallet: Wallet; unreadThanks: number }>("/api/community/wallet");
    set({ wallet: r.wallet, unreadThanks: r.unreadThanks });
  } catch {}
}

export function setWalletBalance(balance: number) {
  set({ wallet: { balance, simulated: true, canRefill: balance < 10 } });
}

export function setGoal(goal: Goal | null) {
  if (state.summary) set({ summary: { ...state.summary, goal } });
}

export function celebrate(title: string, target: number, finisher?: string) {
  const key = Date.now();
  set({ party: { key, title, target, finisher } });
  window.setTimeout(() => {
    if (state.party?.key === key) set({ party: null });
  }, 9500);
}

/** Whole state (HUD / tabs). Triggers the deferred summary load. */
export function useCommunity(): State {
  useEffect(loadSummaryWhenIdle, []);
  return useSyncExternalStore(subscribe, getState, getState);
}

/** Cheap per-room selectors for TileOverlay (re-render only when that room's values change). */
const NO_SHOWERS: Shower[] = [];
export function useGuestbookCount(slug: string): number {
  useEffect(loadSummaryWhenIdle, []);
  return useSyncExternalStore(subscribe, () => state.summary?.guestbook[slug] ?? 0, () => 0);
}
export function useShowers(slug: string): Shower[] {
  return useSyncExternalStore(subscribe, () => state.showers[slug] ?? NO_SHOWERS, () => NO_SHOWERS);
}
export function useGoalStatus(): Goal["status"] | null {
  useEffect(loadSummaryWhenIdle, []);
  return useSyncExternalStore(subscribe, () => state.summary?.goal?.status ?? null, () => null);
}
export function useParty(): Party | null {
  return useSyncExternalStore(subscribe, () => state.party, () => null);
}

/* ------------------------------ single SSE bridge ------------------------------ */
let bridgeRefs = 0;
let bridgeOff: (() => void) | null = null;
let bridgeWorld: WorldApi | null = null;

/** Every community slot calls this; only the first one actually subscribes. */
export function useCommunityBridge(world: WorldApi) {
  useEffect(() => {
    bridgeRefs++;
    bridgeWorld = world;
    if (!bridgeOff) {
      const offEvents = world.onWorldEvent(onEvent);
      const offMotion = startMotionWatch(world);
      bridgeOff = () => {
        offEvents();
        offMotion();
      };
    }
    return () => {
      bridgeRefs--;
      if (bridgeRefs === 0 && bridgeOff) {
        bridgeOff();
        bridgeOff = null;
      }
    };
  }, [world]);
}

function onEvent(e: WorldEvent) {
  if (!e.type.startsWith("community.")) return;
  applyWorldEvent(e);
  const p = e.payload as Record<string, unknown>;
  if (e.type === "community.donation" && typeof p.roomSlug === "string" && isFresh(e)) addShower(p.roomSlug, Number(p.amount) || 1, String(p.donorName ?? "A visitor"), e.id);
  if (e.type === "community.goal_reached" && isFresh(e, 60_000)) {
    const g = p.goal as { title?: string; target?: number } | undefined;
    celebrate(g?.title ?? "Community goal", Number(g?.target) || 0, typeof p.finisher === "string" ? p.finisher : undefined);
    bridgeWorld?.toast(`Community goal reached: ${g?.title ?? "community goal"}. The Tribe Center fountain is now lit.`, { tone: "celebrate", durationMs: 7000 });
  }
}

function addShower(slug: string, amount: number, name: string, id: number) {
  const n = reducedMotion() ? 0 : Math.min(18, 5 + Math.round(Math.sqrt(amount) * 2));
  const tips = Array.from({ length: n }, () => {
    const u = Math.random() * 2 - 1;
    const v = (Math.random() * 2 - 1) * (1 - Math.abs(u));
    return { x0: u * 50, x1: u * 80, y1: 192 + v * 36, delay: Math.random() * 1.1, dur: 1.6 + Math.random() * 0.6 };
  });
  const key = id || Date.now() + Math.random();
  set({ showers: { ...state.showers, [slug]: [...(state.showers[slug] ?? []).slice(-2), { key, amount, name, tips }] } });
  // one timer per donation event (not per room / per frame)
  window.setTimeout(() => {
    const cur = state.showers[slug]?.filter((s) => s.key !== key) ?? [];
    const next = { ...state.showers };
    if (cur.length) next[slug] = cur;
    else delete next[slug];
    set({ showers: next });
  }, 3800);
}

/** Idempotent (dedupes persisted ids). */
export function applyWorldEvent(e: WorldEvent) {
  if (!e.type.startsWith("community.")) return;
  if (e.id) {
    if (seen.has(e.id)) return;
    seen.add(e.id);
  }
  const s = state.summary;
  if (!s) return;
  const p = e.payload as Record<string, unknown>;
  const slug = typeof p.roomSlug === "string" ? p.roomSlug : null;
  switch (e.type) {
    case "community.guestbook_signed":
    case "community.guestbook_moderated":
      if (slug && typeof p.count === "number") set({ summary: { ...s, guestbook: { ...s.guestbook, [slug]: p.count } } });
      break;
    case "community.donation":
      if (slug && typeof p.roomTotal === "number") set({ summary: { ...s, raised: { ...s.raised, [slug]: p.roomTotal } } });
      break;
    case "community.goal_progress":
    case "community.goal_reached":
    case "community.goal_created": {
      const g = p.goal as Goal | undefined;
      if (g && (!s.goal || g.id !== s.goal.id || g.raised >= s.goal.raised || g.status !== s.goal.status)) set({ summary: { ...s, goal: g } });
      break;
    }
    case "community.poll_created":
      if (slug) set({ summary: { ...s, polls: { ...s.polls, [slug]: true } } });
      break;
    case "community.poll_closed":
      if (slug) set({ summary: { ...s, polls: { ...s.polls, [slug]: false } } });
      break;
  }
}

/* ------------------------------- motion pausing ------------------------------- */
/** Sets <html data-vtc-paused> while the tab is hidden or zoomed far out; CSS pauses our animations. */
function startMotionWatch(world: WorldApi): () => void {
  if (typeof document === "undefined") return () => {};
  let zoom = world.camera.get().zoom;
  const apply = () => {
    const paused = document.hidden || zoom < 0.32;
    const root = document.documentElement;
    if (paused !== root.hasAttribute("data-vtc-paused")) root.toggleAttribute("data-vtc-paused", paused);
  };
  apply();
  const offCam = world.camera.onChange((c) => {
    const crossed = c.zoom < 0.32 !== zoom < 0.32;
    zoom = c.zoom;
    if (crossed) apply();
  });
  document.addEventListener("visibilitychange", apply);
  return () => {
    offCam();
    document.removeEventListener("visibilitychange", apply);
    document.documentElement.removeAttribute("data-vtc-paused");
  };
}
