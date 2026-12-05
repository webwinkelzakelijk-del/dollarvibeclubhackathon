"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { WorldApi } from "@/extensions/types";
import type { MapShowcase, RoomShowcase } from "../types";

/**
 * One tiny client store shared by every Lane L slot (map pills, profile tabs, profile actions).
 *  - /api/showcase/map is fetched ONCE for the whole map (not per room).
 *  - Room bundles (/api/showcase/rooms/<slug>) load only when a profile tab or action needs them.
 *  - Live changes arrive through the host's single SSE (world.onWorldEvent): "showcase.changed".
 *  - One camera listener + one visibilitychange listener for the whole lane (no per-room timers).
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; issues?: { message?: string; path?: unknown[] }[] };
  if (!res.ok) {
    const issue = data.issues?.[0];
    throw new ApiError(res.status, issue ? `${issue.path?.length ? `${issue.path.join(".")}: ` : ""}${issue.message}` : (data.error ?? `Request failed (${res.status})`));
  }
  return data;
}

/* ------------------------------------------------------------------- map */

let mapData: MapShowcase | null = null;
let mapLoading = false;
const mapListeners = new Set<() => void>();

function loadMap() {
  if (mapLoading) return;
  mapLoading = true;
  fetch("/api/showcase/map", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<MapShowcase>) : null))
    .then((d) => {
      if (d) {
        mapData = d;
        mapListeners.forEach((l) => l());
      }
    })
    .catch(() => {})
    .finally(() => {
      mapLoading = false;
    });
}

export function useMapShowcase(): MapShowcase | null {
  return useSyncExternalStore(
    (cb) => {
      mapListeners.add(cb);
      if (!mapData) loadMap();
      return () => mapListeners.delete(cb);
    },
    () => mapData,
    () => null,
  );
}

/* ----------------------------------------------------------------- rooms */

type Entry = { data: RoomShowcase | null; error: string | null; loading: boolean; listeners: Set<() => void> };
const rooms = new Map<string, Entry>();
const entry = (slug: string): Entry => {
  let e = rooms.get(slug);
  if (!e) rooms.set(slug, (e = { data: null, error: null, loading: false, listeners: new Set() }));
  return e;
};
type Snap = { data: RoomShowcase | null; error: string | null };
const snaps = new Map<string, Snap>();
function snapOf(slug: string): Snap {
  const e = entry(slug);
  const s = snaps.get(slug);
  if (s && s.data === e.data && s.error === e.error) return s;
  const n = { data: e.data, error: e.error };
  snaps.set(slug, n);
  return n;
}

export function loadRoom(slug: string, force = false): void {
  const e = entry(slug);
  if (e.loading || (e.data && !force)) return;
  e.loading = true;
  api<RoomShowcase>(`/api/showcase/rooms/${encodeURIComponent(slug)}`)
    .then((d) => {
      e.data = d;
      e.error = null;
    })
    .catch((err: Error) => {
      e.error = err.message;
    })
    .finally(() => {
      e.loading = false;
      e.listeners.forEach((l) => l());
    });
}

export function useRoomShowcase(slug: string): Snap & { reload: () => void } {
  const snap = useSyncExternalStore(
    (cb) => {
      const e = entry(slug);
      e.listeners.add(cb);
      loadRoom(slug);
      return () => e.listeners.delete(cb);
    },
    () => snapOf(slug),
    () => snapOf(slug),
  );
  return { ...snap, reload: () => loadRoom(slug, true) };
}

/* --------------------------------------------------------- world bridge */

let bridged: WorldApi["onWorldEvent"] | null = null;
let bridgeRefs = 0;
let offWorld: (() => void) | null = null;

/**
 * Subscribe once (for all slots) to live showcase changes + camera distance + tab visibility.
 * Ref-counted: the last slot to unmount tears it down, so a remounted world host re-subscribes.
 */
export function useShowcaseBridge(world: WorldApi): void {
  const { onWorldEvent, camera } = world;
  useEffect(() => {
    bridgeRefs++;
    if (bridged !== onWorldEvent) {
      offWorld?.();
      bridged = onWorldEvent;
      const root = document.documentElement;
      const offEvt = onWorldEvent((e) => {
        if (e.type !== "showcase.changed") return;
        const slug = String(e.payload.slug ?? "");
        const part = String(e.payload.part ?? "");
        const r = rooms.get(slug);
        if (r) {
          if (r.listeners.size) loadRoom(slug, true);
          else r.data = null;
        }
        if (part === "availability" || part === "audio") loadMap();
      });
      let far = false;
      const applyZoom = (z: number) => {
        const f = z < 0.32;
        if (f === far) return;
        far = f;
        if (f) root.setAttribute("data-vts-far", "");
        else root.removeAttribute("data-vts-far");
      };
      applyZoom(camera.get().zoom);
      const offCam = camera.onChange((c) => applyZoom(c.zoom));
      const vis = () => (document.hidden ? root.setAttribute("data-vts-paused", "") : root.removeAttribute("data-vts-paused"));
      document.addEventListener("visibilitychange", vis);
      offWorld = () => {
        offEvt();
        offCam();
        document.removeEventListener("visibilitychange", vis);
        root.removeAttribute("data-vts-far");
        root.removeAttribute("data-vts-paused");
      };
    }
    return () => {
      bridgeRefs--;
      if (bridgeRefs <= 0) {
        offWorld?.();
        offWorld = null;
        bridged = null;
      }
    };
  }, [onWorldEvent, camera]);
}

/** Ask the Work tab to start the owner's audio intro once it mounts (from the map speaker). */
let autoplaySlug: string | null = null;
export function requestAutoplay(slug: string) {
  autoplaySlug = slug;
}
export function takeAutoplay(slug: string): boolean {
  if (autoplaySlug !== slug) return false;
  autoplaySlug = null;
  return true;
}
