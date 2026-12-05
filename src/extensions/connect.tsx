"use client";
import type { WorldExtension } from "./types";

/**
 * Lane M - connect: friend requests, direct messages, collaborators, private groups, who is online, inbox
 * OWNER: this lane. Components in src/features/connect/**.
 */
export const extension: WorldExtension = {
  id: "connect",
};
