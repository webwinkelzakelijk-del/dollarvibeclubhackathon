"use client";
import type { WorldExtension } from "./types";
import { DiscoveryHud } from "@/features/discovery/hud";
import { DiscoveryTile } from "@/features/discovery/tile";
import { DiscoveryActions, NeighboursTab, TourGate, WalkwaysGate } from "@/features/discovery/lazy";

/**
 * Lane H - matchmaking walkways, AI-narrated tour, search, random room, new arrivals, bookmarks/collections
 * OWNER: this lane. Components live in src/features/discovery/**.
 *
 * First paint carries only the HUD bar (search box + 4 buttons) and the per-room NEW tag; everything else
 * is next/dynamic: walkways (routing + hover, after idle), search/new/saved panels (on open), the narrated
 * tour (on start), the neighbours tab + profile actions (when a profile opens). Data loads on demand too.
 *
 *  SkyLayer      faint connection network (one path) + the active room's lit walkways and labels
 *  TileOverlay   NEW tag + light sweep (placed < 7 days), brand ring on the active room's matches
 *  Hud           search, random room, new arrivals, saved + collections, "Guided tour"
 *  ScreenOverlay the narrated tour caption card
 *  profileTabs   "neighbours"
 *  ProfileActions Introduce me · Bookmark · Add to collection
 */
export const extension: WorldExtension = {
  id: "discovery",
  SkyLayer: WalkwaysGate,
  TileOverlay: DiscoveryTile,
  Hud: DiscoveryHud,
  hudDock: "top-left",
  ScreenOverlay: TourGate,
  profileTabs: [{ id: "neighbours", label: "Neighbours", Component: NeighboursTab }],
  ProfileActions: DiscoveryActions,
};
