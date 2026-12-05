"use client";
import type { WorldExtension } from "./types";
import "@/features/launches/launches.css";
import { LaunchTileBadge } from "@/features/launches/client/TileBadge";
import { LaunchSky } from "@/features/launches/client/Fireworks";
import { LaunchHud } from "@/features/launches/client/Hud";
import { FollowButton, LaunchTab, UpdatesTab } from "@/features/launches/client/Profile";

/**
 * Lane G - launch nights, RSVPs, fireworks, follow, launch updates ("come back for a launch").
 *  - TileOverlay: countdown sign / LIVE banner above rooms with a launch (client-side time math).
 *  - SkyLayer: CSS fireworks over a room when its launch goes live, and admin stage previews.
 *  - Hud: upcoming-launches panel + notification bell for followed rooms.
 *  - profileTabs: "launch" (RSVP, .ics, countdown) and "updates" (timeline + repost).
 *  - ProfileActions: Follow with follower count.
 */
export const extension: WorldExtension = {
  id: "launches",
  TileOverlay: LaunchTileBadge,
  SkyLayer: LaunchSky,
  Hud: LaunchHud,
  hudDock: "top-right",
  profileTabs: [
    { id: "launch", label: "Launch", Component: LaunchTab },
    { id: "updates", label: "Updates", Component: UpdatesTab },
  ],
  ProfileActions: FollowButton,
};
