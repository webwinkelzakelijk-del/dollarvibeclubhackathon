/**
 * F-2 SEASONS — what the HOLO host calls (src/components/world/holo/HoloWorld.tsx):
 *
 *   const season = attachSeason(map, blocks, { rooms, tier, reducedMotion });   // after blocks / billboards mount
 *   season.update(rooms)  next to blocks.update · season.setTier(t) in the governor · season.dispose() on unmount
 *   SSE: if (evt.type === SEASON_EVENT) applySeason(evt.payload.season)        // every open world switches live
 *
 * The three.js layer (./world) is imported only when a season is on; with "none" this costs one listener.
 */
import type { LiveRoom } from "@/lib/rooms";
import type { Tier } from "@/components/world/holo/contract";
import { currentSeason, onSeason } from "./state";
import { playSeasonSting } from "./sting";
import type { Season } from "./types";
import type { SeasonBlocks, SeasonMap, SeasonWorld } from "./world";

export type SeasonAttach = {
  update: (rooms: LiveRoom[]) => void;
  setTier: (t: Tier) => void;
  dispose: () => void;
};

/** the billboards' greeting card for a season (C-5 `setGreeting`), null = none */
export function seasonGreeting(s: Season) {
  return s === "christmas"
    ? { title: "SEASON'S GREETINGS", line1: "happy holidays from the tribe", line2: "lights on · tree at tribe center", banner: "HAPPY HOLIDAYS" }
    : null;
}

export function attachSeason(map: unknown, blocks: unknown, opts: { rooms: LiveRoom[]; tier: Tier; reducedMotion: boolean; onSeason?: (s: Season) => void }): SeasonAttach {
  let world: SeasonWorld | null = null;
  let loading: Promise<void> | null = null;
  let disposed = false;
  let rooms = opts.rooms;
  let tier = opts.tier;
  const ensure = () =>
    (loading ??= import("./world")
      .then((m) => {
        if (disposed) return;
        world = m.mountSeasonWorld(map as SeasonMap, blocks as SeasonBlocks, { rooms, tier, reducedMotion: opts.reducedMotion });
        world.set(currentSeason());
        // probe (e2e / screenshots): stats + a camera shortcut
        const cam = (map as { camera3?: { flyTo: (t: { x: number; y: number; z: number }, o?: { distance?: number; tilt?: number; ms?: number }) => Promise<void> } }).camera3;
        const w = world;
        (window as unknown as { __vtSeasonWorld?: unknown }).__vtSeasonWorld = {
          stats: () => w.stats(),
          fly: (x: number, z: number, distance?: number, tilt?: number) => cam?.flyTo({ x, y: 0, z }, { distance, tilt, ms: 0 }),
        };
      })
      .catch((e) => console.warn("[season] world layer failed", e)));
  const apply = (s: Season, prev: Season) => {
    opts.onSeason?.(s);
    if (s !== "none" && !world) void ensure();
    world?.set(s);
    if (s !== "none" && prev === "none") playSeasonSting();
  };
  const off = onSeason(apply);
  if (currentSeason() !== "none") apply(currentSeason(), "none");
  return {
    update(next) {
      rooms = next;
      world?.update(next);
    },
    setTier(t) {
      tier = t;
      world?.setTier(t);
    },
    dispose() {
      disposed = true;
      off();
      world?.dispose();
      world = null;
    },
  };
}
