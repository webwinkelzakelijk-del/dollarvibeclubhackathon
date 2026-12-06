"use client";
import { useEffect } from "react";
import { applySeason } from "./state";

/**
 * F-2: mounted once by the root layout. Pages rendered per request already carry the season on <html>
 * (data-season-src="ssr"); prerendered pages ask /api/season once. The world switches live over SSE (HoloWorld).
 */
export function SeasonSync() {
  useEffect(() => {
    const el = document.documentElement;
    if (el.dataset.seasonSrc) return;
    const ctl = new AbortController();
    fetch("/api/season", { cache: "no-store", signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { season?: unknown } | null) => {
        if (d && !el.dataset.seasonSrc) applySeason(d.season);
      })
      .catch(() => {});
    return () => ctl.abort();
  }, []);
  return null;
}
