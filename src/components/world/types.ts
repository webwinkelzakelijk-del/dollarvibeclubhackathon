import type { LiveRoom as ServerLiveRoom } from "@/lib/rooms";
import type { Profile } from "@/lib/profile";
export type { Viewer } from "@/extensions/types";

/** Client-side mirrors of shared-core types (type-only imports; erased at build time). */
export type LiveRoom = ServerLiveRoom;
export type { Profile };

export type ToastTone = "gold" | "teal" | "plain";
export type Toast = { id: number; text: string; tone?: ToastTone; durationMs?: number; action?: { label: string; slug?: string; href?: string } };

export type VoteState = { vote: number; netVotes: number; tiles: number; signedIn: boolean };

/** Optional Lane E world art in public/world/* (null = use the vector fallback). */
export type WorldAssets = { plaza: string | null; slabBase: string | null; slabSegment: string | null; lot: string | null };
