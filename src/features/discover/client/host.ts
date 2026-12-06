/**
 * F-3 <DiscoverLayer host={…} /> — what the holo host (src/components/world/holo/HoloWorld.tsx) hands the
 * discovery layer. Types only. The host also re-dispatches every SSE world event as a window CustomEvent
 * "vt:world" (detail = WorldEvent) so this layer never opens a second EventSource.
 */
import type { LiveRoom } from "@/lib/rooms";
import type { HoloMap, HostBlocks } from "@/components/world/holo/contract";
import type { Viewer } from "@/extensions/types";

export type DiscoverHost = {
  rooms: LiveRoom[];
  /** null until the 3D engine is up */
  map: HoloMap | null;
  blocks: (HostBlocks & { flyToBrand?: (slug: string) => Promise<void> }) | null;
  /** the visitor is on the map (entry finished, engine ready) */
  active: boolean;
  /** open room view slug, or null */
  roomView: string | null;
  profileOpen: boolean;
  /** undefined while /api/auth/me loads */
  viewer: Viewer | undefined;
  enterRoom: (slug: string) => void;
  /** light a building (lift + name chip), null clears */
  setHover: (slug: string | null) => void;
  /** bump to start the guided tour (how-to "Start here", ?tour=1) */
  tourNonce: number;
};

export const WORLD_EVENT = "vt:world";
