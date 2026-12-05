"use client";
import type { WorldExtension } from "./types";
import "@/features/community/ui/community.css";
import { CommunityTileOverlay } from "@/features/community/ui/TileOverlay";
import { CommunitySkyLayer } from "@/features/community/ui/SkyLayer";
import { CommunityHud } from "@/features/community/ui/Hud";
import { CommunityProfileActions } from "@/features/community/ui/SupportAction";
import { GuestbookTab } from "@/features/community/ui/GuestbookTab";
import { SupportersTab } from "@/features/community/ui/SupportersTab";
import { PollTab } from "@/features/community/ui/PollTab";

/**
 * Lane J - guestbook, simulated Vibe-coin donations + supporter wall, community goal,
 * visitor poll, live room chat. Components live in src/features/community/**.
 */
export const extension: WorldExtension = {
  id: "community",
  TileOverlay: CommunityTileOverlay,
  SkyLayer: CommunitySkyLayer,
  Hud: CommunityHud,
  hudDock: "bottom-left",
  ProfileActions: CommunityProfileActions,
  profileTabs: [
    { id: "guestbook", label: "Guestbook", Component: GuestbookTab },
    { id: "supporters", label: "Supporters", Component: SupportersTab },
    { id: "poll", label: "Poll", Component: PollTab },
  ],
};
