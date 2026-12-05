"use client";
import { useEffect, useRef } from "react";
import type { WorldApi } from "@/extensions/types";
import { game, safeSet, setUi } from "./store";

/**
 * "Places you've been": every room you visit (enter, or open its profile) is added to your trail.
 * Guests keep it in localStorage; members in `game_passport_stamps` (merged on sign-in).
 */
export const LS_STAMPS = "vt_passport";

function readLocal(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(LS_STAMPS) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** One calm label, no ranks: "Explorer · 3 of 10 visited". */
export function trailLabel(count: number, total: number): string {
  if (!total) return "No places yet";
  if (count >= total) return `Every place visited · ${count} of ${total}`;
  return `Explorer · ${count} of ${total} visited`;
}

export function usePassportSync(world: WorldApi) {
  const signedIn = !!world.viewer;
  const lastSlug = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const local = readLocal();
    if (!signedIn) {
      setUi({ stamps: local });
      return;
    }
    const run = async () => {
      try {
        const pending = Object.keys(local);
        const res = await fetch("/api/game/passport", {
          method: pending.length ? "POST" : "GET",
          headers: { "content-type": "application/json" },
          body: pending.length ? JSON.stringify({ slugs: pending }) : undefined,
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { stamps: Array<{ slug: string; stampedAt: string }> };
        if (cancelled) return;
        const merged: Record<string, string> = {};
        for (const st of data.stamps) merged[st.slug] = st.stampedAt;
        setUi({ stamps: merged });
        if (pending.length) safeSet(LS_STAMPS, "{}");
      } catch {
        if (!cancelled) setUi({ stamps: local });
      }
    };
    // Lazy: members' trail is fetched once the page is idle (guests read localStorage instantly).
    setUi({ stamps: local });
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const id = w.requestIdleCallback ? w.requestIdleCallback(() => void run(), { timeout: 3000 }) : window.setTimeout(() => void run(), 1500);
    return () => {
      cancelled = true;
      if (w.cancelIdleCallback) w.cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, [signedIn]);

  const slug = world.enteredSlug ?? world.profileSlug;
  useEffect(() => {
    if (!slug || slug === lastSlug.current) return;
    lastSlug.current = slug;
    const room = world.roomBySlug(slug);
    if (!room) return;
    const { stamps } = game().ui;
    if (stamps[slug]) return;
    const live = new Set(world.rooms.map((r) => r.slug));
    const count = Object.keys(stamps).filter((k) => live.has(k)).length + 1;
    const next = { ...stamps, [slug]: new Date().toISOString() };
    setUi({ stamps: next });
    if (signedIn) {
      void fetch("/api/game/passport", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slugs: [slug] }) }).catch(() => {});
    } else safeSet(LS_STAMPS, JSON.stringify(next));
    world.toast(`Added to places you've been · ${count} of ${world.rooms.length}`, { tone: "info" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
}

