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
export type WorldAssets = {
  plazaNight: string | null;
  plazaDay: string | null;
  /** Single plaza art (1024x1080, draws its own plinth sides) when no night/day pair exists. */
  plaza: string | null;
  plinthNight: string | null;
  plinthDay: string | null;
  segmentNight: string | null;
  segmentDay: string | null;
  lot: string | null;
  groundNight: string | null;
  groundDay: string | null;
  decor: DecorSheet | null;
};

/** Lane E decor sprite sheet (public/world/decor.json); sheet px = room-canvas px; (ax, ay) = foot point. */
export type DecorSheet = {
  width: number;
  height: number;
  sprites: Record<string, { x: number; y: number; w: number; h: number; ax: number; ay: number }>;
};
