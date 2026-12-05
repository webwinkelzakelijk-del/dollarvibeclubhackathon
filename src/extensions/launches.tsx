"use client";
import dynamic from "next/dynamic";
import type { RoomProps, WorldExtension } from "./types";
import { GroundSlot, SkySlot, TileSlot } from "@/features/launches/client/slots";

/**
 * Lane G - launch events, tickets, sponsorship ("come back for a launch").
 * The extension object stays tiny: always-on slots are thin wrappers (slots.tsx) and every
 * visual / interactive piece is code-split with next/dynamic and loads on demand.
 *  - TileOverlay: countdown sign / LIVE banner (chunk loads only when a room has a launch).
 *  - SkyLayer: Tribe Center billboard (sponsored slots) + brand fireworks (chunk loads only during a show).
 *  - GroundLayer: sponsored districts (light boundary + ground label).
 *  - Hud: upcoming launches, notification bell, district chip (panels load when opened).
 *  - profileTabs: "launch" (RSVP / tickets / .ics) and "updates"; ProfileActions: Follow.
 */
const lazy = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic(load, { ssr: false });

const LaunchHud = lazy(() => import("@/features/launches/client/Hud").then((m) => m.default));
const LaunchTab = lazy<RoomProps>(() => import("@/features/launches/client/Profile").then((m) => m.LaunchTab));
const UpdatesTab = lazy<RoomProps>(() => import("@/features/launches/client/Profile").then((m) => m.UpdatesTab));
const FollowButton = lazy<RoomProps>(() => import("@/features/launches/client/Profile").then((m) => m.FollowButton));

export const extension: WorldExtension = {
  id: "launches",
  GroundLayer: GroundSlot,
  TileOverlay: TileSlot,
  SkyLayer: SkySlot,
  Hud: LaunchHud,
  hudDock: "top-right",
  profileTabs: [
    { id: "launch", label: "Launch", Component: LaunchTab },
    { id: "updates", label: "Updates", Component: UpdatesTab },
  ],
  ProfileActions: FollowButton,
};
