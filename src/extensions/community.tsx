"use client";
import dynamic from "next/dynamic";
import type { RoomProps, WorldExtension } from "./types";
import "@/features/community/core.css";
import { CommunityTileOverlay } from "@/features/community/ui/TileOverlay";
import { CommunitySkyLayer } from "@/features/community/ui/SkyLayer";

/**
 * Lane J - guestbook, simulated tips + supporter wall, community goal, visitor poll, live room chat.
 *
 * Kept tiny on purpose: only the per-room placard / tip shower and the lit-fountain glow are in the
 * initial chunk (+ ~4 KB CSS). The HUD (goal bar + chat), the Support modal and the three profile tabs
 * are separate chunks loaded after first paint / on first open.
 */
const lazy = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic<P>(() => load(), { ssr: false });

const Hud = lazy(() => import("@/features/community/ui/Hud").then((m) => m.CommunityHud));
const ProfileActions = lazy<RoomProps>(() => import("@/features/community/ui/SupportAction").then((m) => m.CommunityProfileActions));
const GuestbookTab = lazy<RoomProps>(() => import("@/features/community/ui/GuestbookTab").then((m) => m.GuestbookTab));
const SupportersTab = lazy<RoomProps>(() => import("@/features/community/ui/SupportersTab").then((m) => m.SupportersTab));
const PollTab = lazy<RoomProps>(() => import("@/features/community/ui/PollTab").then((m) => m.PollTab));

export const extension: WorldExtension = {
  id: "community",
  TileOverlay: CommunityTileOverlay,
  SkyLayer: CommunitySkyLayer,
  Hud,
  hudDock: "bottom-left",
  ProfileActions,
  profileTabs: [
    { id: "guestbook", label: "Guestbook", Component: GuestbookTab },
    { id: "supporters", label: "Supporters", Component: SupportersTab },
    { id: "poll", label: "Poll", Component: PollTab },
  ],
};
