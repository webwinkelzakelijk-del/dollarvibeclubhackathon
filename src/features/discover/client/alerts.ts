"use client";
/**
 * #9 personal alerts: a tiny external store (localStorage-backed, try/catch everywhere: private mode works, it just
 * forgets), the dedupe set, the optional browser notification, and the "ping" signal the follow markers blink on.
 */
import type { AlertItem } from "../types";

const KEY = "vt_alerts_v1";
const SEEN_KEY = "vt_alerts_seen";
const NOTIFY_KEY = "vt_alerts_notify";
const MAX = 40;

type State = { items: AlertItem[]; notify: boolean };
let state: State = { items: [], notify: false };
let loaded = false;
/** every key ever alerted (survives Clear and the MAX cap, so a launch never alerts twice) */
let seen = new Set<string>();
const listeners = new Set<() => void>();
const pingListeners = new Set<(slug: string, kind: AlertItem["kind"]) => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    const items = raw ? (JSON.parse(raw) as AlertItem[]) : [];
    state = { items: Array.isArray(items) ? items.slice(0, MAX) : [], notify: localStorage.getItem(NOTIFY_KEY) === "1" };
    seen = new Set([...(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") as string[]), ...state.items.map((i) => i.key)]);
  } catch {}
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state.items));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-300)));
  } catch {}
}
function emit() {
  listeners.forEach((l) => l());
}

export const alertsStore = {
  get: (): State => {
    load();
    return state;
  },
  server: (): State => EMPTY,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
const EMPTY: State = { items: [], notify: false };

export function hasAlert(key: string): boolean {
  load();
  return seen.has(key);
}

/** add an alert once (by key); returns false when it was already there */
export function pushAlert(a: Omit<AlertItem, "read" | "at"> & { at?: number }, o: { silent?: boolean; read?: boolean } = {}): boolean {
  load();
  if (seen.has(a.key)) return false;
  seen.add(a.key);
  const items = [{ ...a, at: a.at ?? Date.now(), read: !!o.read }, ...state.items].sort((x, y) => y.at - x.at).slice(0, MAX);
  state = { ...state, items };
  save();
  emit();
  if (!o.silent) pingListeners.forEach((l) => l(a.slug, a.kind));
  return true;
}

export function markAllRead() {
  load();
  if (!state.items.some((i) => !i.read)) return;
  state = { ...state, items: state.items.map((i) => (i.read ? i : { ...i, read: true })) };
  save();
  emit();
}

export function clearAlerts() {
  state = { ...state, items: [] };
  save();
  emit();
}

export function onPing(cb: (slug: string, kind: AlertItem["kind"]) => void): () => void {
  pingListeners.add(cb);
  return () => void pingListeners.delete(cb);
}

/* ------------------------------------------------------- browser notifications */

export function notifySupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function setNotify(on: boolean): Promise<boolean> {
  load();
  let ok = on;
  if (on && notifySupported()) {
    try {
      const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      ok = p === "granted";
    } catch {
      ok = false;
    }
  } else if (on) ok = false;
  state = { ...state, notify: ok };
  try {
    localStorage.setItem(NOTIFY_KEY, ok ? "1" : "0");
  } catch {}
  emit();
  return ok;
}

/** OS notification while the tab is in the background (never when the visitor is looking at the map) */
export function osNotify(title: string, body: string, tag: string, onClick?: () => void) {
  load();
  if (!state.notify || !notifySupported() || Notification.permission !== "granted") return;
  if (typeof document !== "undefined" && document.visibilityState === "visible") return;
  try {
    const n = new Notification(title, { body, tag, icon: "/icon.svg" });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
  } catch {}
}
