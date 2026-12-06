"use client";
import { useEffect, useRef } from "react";

/**
 * C-9 — "return to see who's moved in" (brief p.1): a returning visitor whose last visit is older than the
 * newest member room gets ONE toast "N new neighbours since your last visit" with a Visit action (newest
 * first). First visit: nothing, the timestamp is just stored. Demo/seed rooms
 * never count. localStorage only (per browser), every access wrapped (private mode).
 */
const KEY = "vt-last-visit";

type RoomLike = { slug: string; placedAt: string | null; isSeed: boolean; profile: { name: string } };

export function useWelcomeBack(
  rooms: RoomLike[],
  ready: boolean,
  toast: (text: string, o?: { tone?: "gold" | "teal" | "plain"; durationMs?: number; action?: { label: string; slug?: string } }) => void,
): void {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    const stamp = () => {
      done.current = true;
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {}
    };
    let last = 0;
    try {
      last = Number(localStorage.getItem(KEY)) || 0;
    } catch {
      done.current = true;
      return;
    }
    const fresh = last
      ? rooms.filter((r) => !r.isSeed && r.placedAt && Date.parse(r.placedAt) > last).sort((a, b) => Date.parse(b.placedAt!) - Date.parse(a.placedAt!))
      : [];
    if (!fresh.length) return stamp();
    const t = window.setTimeout(() => {
      stamp();
      const n = fresh.length;
      toast(n === 1 ? `Welcome back: ${fresh[0].profile.name} moved in since your last visit` : `Welcome back: ${n} new neighbours moved in since your last visit`, {
        tone: "teal",
        durationMs: 10000,
        action: { label: n === 1 ? "Visit" : `Visit ${fresh[0].profile.name}`, slug: fresh[0].slug },
      });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [ready, rooms, toast]);
}
