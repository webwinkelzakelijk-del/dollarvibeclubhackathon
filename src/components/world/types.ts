import type { LiveRoom as ServerLiveRoom } from "@/lib/rooms";
import type { Profile } from "@/lib/profile";

/** Client-side mirrors of shared-core types (type-only imports; erased at build time). */
export type LiveRoom = ServerLiveRoom;
export type { Profile };

export type Me = { id: string; username: string; displayName: string; role: string } | null;

export type Toast = { id: number; text: string; tone?: "gold" | "teal" | "plain"; action?: { label: string; slug: string } };

export type VoteState = { vote: number; netVotes: number; tiles: number; signedIn: boolean };
