"use client";
import dynamic from "next/dynamic";
import type { RoomProps, WorldExtension } from "./types";

/** F-4 agents-live: the profile tab "Links & files" (approved links, opening hours, downloads). Lazy chunk. */
const ExtrasTab = dynamic<RoomProps>(() => import("@/features/agents/ui/ProfileExtras").then((m) => m.ProfileExtrasTab), { ssr: false });

export const extension: WorldExtension = {
  id: "agents",
  profileTabs: [{ id: "links", label: "Links & files", Component: ExtrasTab }],
};
