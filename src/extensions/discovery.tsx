"use client";
import type { WorldExtension } from "./types";
import { WalkwaysGround, WalkwaysSky, DiscoveryTile } from "@/features/discovery/world-layers";
import { DiscoveryHud } from "@/features/discovery/hud";
import { TourOverlay } from "@/features/discovery/tour";
import { DiscoveryActions, NeighboursTab } from "@/features/discovery/profile";

/**
 * Lane H - matchmaking walkways, AI-narrated tour, search, random room, new arrivals, bookmarks/collections
 * OWNER: this lane. Components live in src/features/discovery/**.
 *
 *  GroundLayer   glowing walkway network between matched neighbours (brightens for the hovered/entered room)
 *  SkyLayer      travelling light pulses + "why you two should meet" labels on hover
 *  TileOverlay   NEW ribbon + shimmer (placed < 7 days), gold ring on the active room's matches
 *  Hud           search (name / skill / country), dice, new arrivals, saved + collections, "Take the tour"
 *  ScreenOverlay the narrated tour caption card
 *  profileTabs   "neighbours"
 *  ProfileActions Introduce me · Bookmark · Collect
 *
 * Host note: `/?highlight=slug1,slug2` (used by /c/[id] "Open on the map") is read by DiscoveryHud on mount.
 */
export const extension: WorldExtension = {
  id: "discovery",
  GroundLayer: WalkwaysGround,
  SkyLayer: WalkwaysSky,
  TileOverlay: DiscoveryTile,
  Hud: DiscoveryHud,
  hudDock: "top-left",
  ScreenOverlay: TourOverlay,
  profileTabs: [{ id: "neighbours", label: "Neighbours", Component: NeighboursTab }],
  ProfileActions: DiscoveryActions,
};
