"use client";
import dynamic from "next/dynamic";
import type { RoomProps, WorldExtension } from "./types";

/**
 * Lane M - connect: friend requests, direct messages, collaborators (Team), private groups,
 * who is online ("People here now"), inbox. Components live in src/features/connect/**.
 *
 * First-paint cost is ~0: every slot is a next/dynamic(ssr:false) chunk. The Hud chunk is two buttons;
 * the inbox / people panels, the profile actions and the Team tab are separate chunks loaded on demand.
 */
const lazy = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic<P>(() => load(), { ssr: false });

const Hud = lazy(() => import("@/features/connect/client/Hud").then((m) => m.ConnectHud));
const ProfileActions = lazy<RoomProps>(() => import("@/features/connect/client/ProfileActions").then((m) => m.ConnectProfileActions));
const TeamTab = lazy<RoomProps>(() => import("@/features/connect/client/TeamTab").then((m) => m.TeamTab));

export const extension: WorldExtension = {
  id: "connect",
  Hud,
  hudDock: "top-right",
  ProfileActions,
  profileTabs: [{ id: "team", label: "Team", Component: TeamTab }],
};
