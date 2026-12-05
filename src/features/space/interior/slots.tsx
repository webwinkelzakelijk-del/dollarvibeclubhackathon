"use client";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { RoomProps } from "@/extensions/types";
import { useWorld } from "@/extensions/world-context";
import { PLOT_OFFSET, PLOT_SCALE } from "@/components/world/iso";
import type { Space } from "@/lib/profile";

/**
 * Lane N — world slots. The hotspot layer (and its CSS) is a lazy chunk that only loads when a
 * visitor enters a room that has hotspots / music; nothing is fetched or rendered otherwise.
 *
 * The host renders InteriorOverlay over the room art. Until a host build renders that slot, the
 * same layer is drawn through TileOverlay for the entered room only (the TileOverlay box is the
 * room's art box; the 512-canvas sits at PLOT_OFFSET, scaled by PLOT_SCALE). As soon as the host
 * mounts InteriorOverlay, the fallback switches itself off, so it never renders twice.
 */
const InteriorHotspots = dynamic(() => import("./InteriorHotspots"), { ssr: false });

let hostRendersInterior = false;
const subs = new Set<() => void>();
const hostStore = {
  subscribe: (cb: () => void) => {
    subs.add(cb);
    return () => subs.delete(cb);
  },
  get: () => hostRendersInterior,
};
function markHost() {
  if (hostRendersInterior) return;
  hostRendersInterior = true;
  subs.forEach((f) => f());
}

/** Seed rooms get their example space by a lazy backfill; fetch it once if the live list predates it. */
function useSpace(room: RoomProps["room"], active: boolean): Space | null {
  const own = room.profile.space ?? null;
  const [fetched, setFetched] = useState<Space | null>(null);
  useEffect(() => {
    if (!active || own || !room.isSeed) return;
    let dead = false;
    fetch(`/api/space/public/${encodeURIComponent(room.slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { space: Space | null } | null) => !dead && j?.space && setFetched(j.space))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [active, own, room.isSeed, room.slug]);
  return own ?? fetched;
}

function useZoomScale(): number {
  const world = useWorld();
  const zoom = useSyncExternalStore(
    (cb) => world.camera.onChange(cb),
    () => world.camera.get().zoom,
    () => 1,
  );
  return 1 / Math.max(0.05, zoom);
}

function Layer({ room, box }: RoomProps & { box: { left: number; top: number; width: number; height: number } }) {
  const world = useWorld();
  const space = useSpace(room, true);
  const k = useZoomScale();
  if (!space || (!space.hotspots.length && !space.ambient?.music && (space.ambient?.effect ?? "none") === "none")) return null;
  return (
    <InteriorHotspots
      hotspots={space.hotspots}
      ambient={space.ambient}
      slug={room.slug}
      brand={room.profile.brand?.primary ?? "#F2C06B"}
      ownerName={room.profile.ownerName}
      box={box}
      scale={k}
      quality={world.quality ?? "high"}
    />
  );
}

/** InteriorOverlay slot (host-rendered over the room art while the room is entered). */
export function InteriorSlot(props: RoomProps & { box: { left: number; top: number; width: number; height: number } }) {
  useEffect(markHost, []);
  return <Layer {...props} />;
}

/** Fallback through TileOverlay: only the entered room, only while the host has no InteriorOverlay. */
export function TileFallbackSlot({ room }: RoomProps) {
  const world = useWorld();
  const host = useSyncExternalStore(hostStore.subscribe, hostStore.get, () => false);
  if (host || world.enteredSlug !== room.slug || world.profileSlug === room.slug) return null;
  return <Layer room={room} box={{ left: PLOT_OFFSET.x, top: PLOT_OFFSET.y, width: 512 * PLOT_SCALE, height: 512 * PLOT_SCALE }} />;
}
