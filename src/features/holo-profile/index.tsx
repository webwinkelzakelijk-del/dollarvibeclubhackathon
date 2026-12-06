"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CameraState, Viewer, WorldApi, WorldExtension } from "@/extensions/types";
import { WorldContext } from "@/extensions/world-context";
import type { WorldEvent } from "@/lib/events";
import type { LiveRoom } from "@/lib/rooms";

/**
 * C-9 — HOLO PROFILE BRIDGE. The holo/flat hosts are not the classic World, so the feature plugins' profile tabs
 * (Launch + RSVP, Updates, Guestbook, Poll, Supporters, Team, Work, Neighbours) and actions (Follow, Share/QR/embed,
 * Message the owner, Hire, Bookmark) had no `useWorld()` and were not mounted. This gives them a WorldApi built
 * from the host's own callbacks, and loads the plugin code only when a profile is first opened.
 *
 * Host wiring (3 steps):
 *   const hub = useWorldEventHub();                    // in the ONE EventSource listener: hub.emit(evt)
 *   const api = useHoloWorldApi({ rooms, viewer, ... });
 *   const exts = useProfileExtensions(!!profileRoom);
 *   <HoloWorldProvider api={api}><ProfilePanel ... extensions={exts} /></HoloWorldProvider>
 */

export type WorldEventHub = { emit: (e: WorldEvent) => void; subscribe: (cb: (e: WorldEvent) => void) => () => void };

/** Fan-out for the host's single SSE connection (plugins never open a second EventSource). */
export function useWorldEventHub(): WorldEventHub {
  const [hub] = useState<WorldEventHub>(() => {
    const subs = new Set<(e: WorldEvent) => void>();
    return {
      emit: (e) => {
        for (const cb of subs) {
          try {
            cb(e);
          } catch {}
        }
      },
      subscribe: (cb) => {
        subs.add(cb);
        return () => void subs.delete(cb);
      },
    };
  });
  return hub;
}

type HostToastTone = "gold" | "teal" | "plain";
export type HoloWorldDeps = {
  rooms: LiveRoom[];
  /** undefined while /api/auth/me is loading */
  viewer: Viewer | undefined;
  enteredSlug: string | null;
  profileSlug: string | null;
  hub: WorldEventHub;
  enterRoom: (slug: string) => void;
  exitRoom: () => void;
  openProfile: (slug: string, tab?: string | null) => void;
  closeProfile: () => void;
  toast: (text: string, o?: { tone?: HostToastTone; durationMs?: number; action?: { label: string; slug?: string } }) => void;
  highlight?: (slugs: string[] | null) => void;
  refresh?: () => Promise<void>;
  /** fly the camera to a grid cell (optional) */
  flyToCell?: (x: number, y: number) => void;
  quality?: "low" | "medium" | "high";
};

const TONE: Record<string, HostToastTone> = { info: "plain", success: "teal", celebrate: "gold" };

/** A stable WorldApi object whose getters always read the host's latest state (no re-render storms). */
export function useHoloWorldApi(deps: HoloWorldDeps): WorldApi {
  const ref = useRef(deps);
  useEffect(() => {
    ref.current = deps;
  });
  // rebuild only when the values plugins render from change (rooms, viewer, entered/profile slug)
  const { rooms, viewer, enteredSlug, profileSlug, quality } = deps;
  return useMemo<WorldApi>(() => {
    const cam: CameraState = { x: 0, y: 0, zoom: 1 };
    const bySlug = new Map(rooms.map((r) => [r.slug, r]));
    return {
      rooms,
      roomBySlug: (slug) => bySlug.get(slug),
      viewer: viewer ?? null,
      refresh: () => ref.current.refresh?.() ?? Promise.resolve(),
      camera: {
        get: () => cam,
        panTo: () => {},
        focusCell: (x, y) => ref.current.flyToCell?.(x, y),
        zoomTo: () => {},
        onChange: () => () => {},
        screenToWorld: (clientX, clientY) => ({ x: clientX, y: clientY }),
      },
      enteredSlug,
      profileSlug,
      enterRoom: (slug) => ref.current.enterRoom(slug),
      exitRoom: () => ref.current.exitRoom(),
      openProfile: (slug, tab) => ref.current.openProfile(slug, tab ?? null),
      closeProfile: () => ref.current.closeProfile(),
      onWorldEvent: (cb) => ref.current.hub.subscribe(cb),
      toast: (message, o) => ref.current.toast(message, { tone: TONE[o?.tone ?? "info"] ?? "plain", durationMs: o?.durationMs }),
      highlight: (slugs) => ref.current.highlight?.(slugs),
      quality,
      engine: "3d",
    };
  }, [rooms, viewer, enteredSlug, profileSlug, quality]);
}

/** The plugin tabs/actions, loaded on first use (keeps them out of the map's first-load JS). */
export function useProfileExtensions(active: boolean): WorldExtension[] {
  const [exts, setExts] = useState<WorldExtension[]>([]);
  const want = active || exts.length > 0;
  useEffect(() => {
    if (!want || exts.length) return;
    let live = true;
    import("./extensions")
      .then((m) => live && setExts(m.PROFILE_EXTENSIONS))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [want, exts.length]);
  return exts;
}

export function HoloWorldProvider({ api, children }: { api: WorldApi; children: ReactNode }) {
  return <WorldContext.Provider value={api}>{children}</WorldContext.Provider>;
}
