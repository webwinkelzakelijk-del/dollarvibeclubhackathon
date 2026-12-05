"use client";
import dynamic from "next/dynamic";
import type { WorldExtension } from "./types";
import { useWorld } from "./world-context";
import { TileOverlay } from "@/features/game/TileOverlay";
import { HUD_BAR } from "@/features/game/hud-shell";
import { SHOW_PEOPLE } from "@/lib/flags";

/**
 * Lane F - visitors layer: walking visitors, residents, reactions, night accents, places you've been, minimap.
 * Code lives in src/features/game/**; controls in docs/game.md.
 *
 * Kept tiny for first paint: only the per-room TileOverlay (a few hundred bytes of logic) is eager.
 * The engine (A*, residents, presence, frame loop), the HUD, panels and the night sky load after hydration.
 */
const ActorsLayer = dynamic(() => import("@/features/game/ActorsLayer").then((m) => m.ActorsLayer), { ssr: false });
const Hud = dynamic(() => import("@/features/game/Hud").then((m) => m.Hud), {
  ssr: false,
  // Same box as the real bar, so the dock never shifts when the HUD arrives.
  loading: () => (
    <div className="flex flex-col items-end">
      <div className={HUD_BAR} aria-hidden />
    </div>
  ),
});
const NightSky = dynamic(() => import("@/features/game/ScreenOverlay").then((m) => m.ScreenOverlay), { ssr: false });

/** Stars + moon only exist at night: don't even load them by day. */
function ScreenOverlay() {
  const { daylight } = useWorld();
  return typeof daylight === "number" && daylight > 0.45 ? null : <NightSky />;
}

/** People are hidden for now (src/lib/flags.ts): keep only the night accents (window glow, sky). */
export const extension: WorldExtension = SHOW_PEOPLE
  ? { id: "game", ActorsLayer, TileOverlay, ScreenOverlay, Hud, hudDock: "bottom-right" }
  : { id: "game", TileOverlay, ScreenOverlay };
