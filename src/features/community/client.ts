"use client";
import type { WorldEvent } from "@/lib/events";

/** Same client-id scheme as Lane F (avatars / speech bubbles): localStorage["vt_client_id"]. */
export function getClientId(): string {
  if (typeof window === "undefined") return "";
  const KEY = "vt_client_id";
  try {
    let id = localStorage.getItem(KEY);
    if (!id || !/^[A-Za-z0-9_-]{6,64}$/.test(id)) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, "");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    const w = window as unknown as { __vtClientId?: string };
    return (w.__vtClientId ??= `tmp-${Math.random().toString(36).slice(2, 14)}`);
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown; keepalive?: boolean }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    credentials: "same-origin",
    keepalive: init?.keepalive,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: { message?: string }[] };
  if (!res.ok) throw new ApiError(res.status, data.issues?.[0]?.message ?? data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export function loginHref(): string {
  if (typeof window === "undefined") return "/login";
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`;
}

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Persisted events are replayed after reconnects — only animate the ones that just happened. */
export function isFresh(e: WorldEvent, ms = 20_000): boolean {
  if (!e.id) return true;
  const t = Date.parse(e.createdAt);
  return Number.isFinite(t) && Math.abs(Date.now() - t) < ms;
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export const fmt = (n: number) => n.toLocaleString("en-US");
