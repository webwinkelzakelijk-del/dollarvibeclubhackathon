"use client";
/**
 * #10 TRIBE CHARTS client: one shared fetch of /api/discover/charts, refreshed at most once a minute while someone
 * listens. Non-React subscription for the big screens (C-5 billboards / Tribe Center screens):
 *
 *   import { subscribeCharts } from "@/features/discover/client/charts-data";
 *   const off = subscribeCharts((c) => c && redrawChartCards(c.boards));   // now (when cached) + after every refresh
 *
 * React: `useCharts()`.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { ChartsDTO } from "../types";

const REFRESH_MS = 60_000;
let data: ChartsDTO | null = null;
let inflight: Promise<void> | null = null;
let at = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const subs = new Set<(c: ChartsDTO | null) => void>();
const reactSubs = new Set<() => void>();

function demoParam(): string {
  try {
    const q = new URLSearchParams(window.location.search).get("demo");
    return q === "0" || q === "1" ? `?demo=${q}` : "";
  } catch {
    return "";
  }
}

export function refreshCharts(force = false): Promise<void> {
  if (!force && Date.now() - at < REFRESH_MS / 2 && data) return Promise.resolve();
  inflight ??= fetch(`/api/discover/charts${demoParam()}`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<ChartsDTO>) : null))
    .then((d) => {
      at = Date.now();
      if (d && Array.isArray(d.boards)) {
        data = d;
        subs.forEach((cb) => cb(data));
        reactSubs.forEach((l) => l());
      }
    })
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function ensureTimer() {
  if (timer || (!subs.size && !reactSubs.size)) return;
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void refreshCharts();
  }, REFRESH_MS);
}
function maybeStop() {
  if (timer && !subs.size && !reactSubs.size) {
    clearInterval(timer);
    timer = null;
  }
}

export function subscribeCharts(cb: (c: ChartsDTO | null) => void): () => void {
  subs.add(cb);
  if (data) cb(data);
  void refreshCharts();
  ensureTimer();
  return () => {
    subs.delete(cb);
    maybeStop();
  };
}

export function getCharts(): ChartsDTO | null {
  return data;
}

const sub = (l: () => void) => {
  reactSubs.add(l);
  ensureTimer();
  return () => {
    reactSubs.delete(l);
    maybeStop();
  };
};

/** `enabled` false = don't fetch yet (the panel is closed and nothing else asked) */
export function useCharts(enabled = true): ChartsDTO | null {
  const d = useSyncExternalStore(
    sub,
    () => data,
    () => null,
  );
  useEffect(() => {
    if (enabled) void refreshCharts();
  }, [enabled]);
  return d;
}
