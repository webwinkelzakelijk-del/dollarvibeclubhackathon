"use client";
import type { WorldExtension } from "./types";
import { ProfileShareActions, ShareHud } from "@/features/share/ShareActions";

/**
 * Lane I - OG images, QR, embed widget, map snapshot, social share
 *  - Hud (bottom-right): camera = map snapshot PNG; share = world share sheet.
 *  - ProfileActions: Share (native + 8 networks + copy), QR (styled, PNG/SVG, poster), Embed (script + iframe).
 * Server side: /api/og/[slug], /api/og/world, /api/share/snapshot.png, /embed/[slug], /share/[slug]/poster, /embed.js.
 */
export const extension: WorldExtension = {
  id: "share",
  Hud: ShareHud,
  hudDock: "bottom-right",
  ProfileActions: ProfileShareActions,
};
