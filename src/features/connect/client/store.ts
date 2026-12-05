"use client";
import { useSyncExternalStore } from "react";
import type { Ping, Summary } from "../shared";

/* ------------------------------------ api ------------------------------------ */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body !== undefined ? "POST" : "GET",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: { message?: string }[] };
  if (!res.ok) throw new ApiError(res.status, data.issues?.[0]?.message ?? data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export function loginHref(): string {
  if (typeof window === "undefined") return "/login";
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/* ----------------------------------- store ----------------------------------- */

export type Target =
  | { kind: "list"; tab?: "messages" | "requests" | "groups" | "team" }
  | { kind: "dm"; id: string }
  | { kind: "group"; id: string }
  | { kind: "compose"; to?: string; toName?: string; roomSlug?: string; roomName?: string }
  | { kind: "settings" };

type State = {
  summary: Summary | null;
  panel: null | "inbox" | "people";
  /** where the inbox should open (set by profile actions / people list) */
  target: Target | null;
  targetNonce: number;
  /** anonymous clients seen on the map (host presence pings) — guests are counted, never listed */
  clients: number;
};

let state: State = { summary: null, panel: null, target: null, targetNonce: 0, clients: 1 };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const s of subs) s();
};
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => subs.delete(cb);
};
const SERVER: State = state;

export function useConnect(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
export const getConnect = () => state;

let loading: Promise<void> | null = null;
export function loadSummary(): Promise<void> {
  loading ??= api<Summary>("/api/connect/summary")
    .then((s) => set({ summary: s }))
    .catch(() => {})
    .finally(() => {
      loading = null;
    });
  return loading;
}
export function setSummary(s: Summary) {
  set({ summary: s });
}

export function openPanel(panel: "inbox" | "people", target?: Target) {
  set({ panel, target: target ?? (panel === "inbox" ? state.target : null), targetNonce: state.targetNonce + 1 });
}
export function closePanel() {
  set({ panel: null, target: null });
}
export function togglePanel(panel: "inbox" | "people") {
  if (state.panel === panel) closePanel();
  else openPanel(panel, panel === "inbox" ? { kind: "list" } : undefined);
}
export function setClients(n: number) {
  if (n !== state.clients) set({ clients: n });
}

/* ------------------------------ private ping bus ------------------------------ */

const pingSubs = new Set<(p: Ping) => void>();
export function onPing(cb: (p: Ping) => void): () => void {
  pingSubs.add(cb);
  return () => pingSubs.delete(cb);
}
/** Called by whoever owns the event stream (world Hud or the /me/inbox page) for pings addressed to me. */
export function emitPing(p: Ping) {
  for (const cb of pingSubs) {
    try {
      cb(p);
    } catch {}
  }
}

/* ----------------------------------- utils ----------------------------------- */

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 864e5);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
