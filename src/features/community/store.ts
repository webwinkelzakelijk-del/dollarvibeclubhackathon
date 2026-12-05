"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { WorldEvent } from "@/lib/events";
import type { Goal, Summary, Wallet } from "./shared";
import { api } from "./client";

/**
 * One tiny shared store for every community slot (tile overlays, HUD, tabs):
 * the summary (/api/community/summary) and the viewer's wallet. Updated from world events.
 */
type State = { summary: Summary | null; wallet: Wallet | null; unreadThanks: number };
let state: State = { summary: null, wallet: null, unreadThanks: 0 };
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
  return () => listeners.delete(l);
}

export function loadSummary(force = false): Promise<void> {
  if (summaryLoading && !force) return summaryLoading;
  summaryLoading = api<Summary>("/api/community/summary")
    .then((summary) => set({ summary }))
    .catch(() => {});
  return summaryLoading;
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

export function useCommunity(): State {
  useEffect(() => {
    if (!state.summary) void loadSummary();
  }, []);
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** Idempotent (dedupes persisted ids) — any slot may feed it. */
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
