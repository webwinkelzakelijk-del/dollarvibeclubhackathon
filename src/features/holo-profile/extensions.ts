"use client";
import type { WorldExtension } from "@/extensions/types";
import { extension as showcase } from "@/extensions/showcase";
import { extension as connect } from "@/extensions/connect";
import { extension as discovery } from "@/extensions/discovery";
import { extension as launches } from "@/extensions/launches";
import { extension as community } from "@/extensions/community";
import { extension as share } from "@/extensions/share";
import { extension as agents } from "@/extensions/agents";

/**
 * C-9: the plugin parts the HOLO profile mounts: profile tabs + profile actions ONLY. The holo city is drawn by
 * three.js, so the classic map's world-space slots (ground, tiles, actors, sky, HUD) are deliberately dropped here.
 * Same order as src/extensions/registry.ts (city, space and game have no profile parts).
 */
export const PROFILE_EXTENSIONS: WorldExtension[] = [showcase, connect, discovery, launches, community, agents, share].map((e) => ({
  id: e.id,
  profileTabs: e.profileTabs,
  ProfileActions: e.ProfileActions,
}));
