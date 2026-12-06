/** Lane R-3 (live brand space): constants + wire types shared by client and server. No runtime deps. */
import type { AvatarJson, LiveAccess, LiveMediaPolicy, MediaJson, RingStatus } from "@/db/schema-live";

export type { LiveAccess, LiveMediaPolicy, RingStatus };
export type LiveAvatar = AvatarJson;
export type LiveMedia = MediaJson;

export const NAME_MAX = 32;
export const CHAT_MAX = 400;
export const CHAT_HISTORY = 60;
/** WebRTC mesh: at most this many people publish/receive audio+video in one room (chat stays unlimited). */
export const MEDIA_CAP = 8;
/** People in one space (chat + presence). */
export const ROOM_CAP = 60;
/** Presence heartbeat cadence (client) and how long a participant counts as inside without one. */
export const BEAT_MS = 10_000;
export const PRESENCE_TTL_MS = 32_000;
/** Pose updates: ~5 Hz while moving (client throttles; server limits). */
export const POSE_HZ = 5;
/** A doorbell ring waits this long for an answer. */
export const RING_TTL_MS = 60_000;
/** An admitted guest may (re)enter for this long without ringing again. */
export const PASS_MS = 2 * 60 * 60_000;
/** A kick keeps the person out for this long. */
export const KICK_MS = 10 * 60_000;
export const REACTIONS = ["👋", "👍", "❤️", "😂", "🎉", "🔥", "👏", "🤯"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const ACCESS_LABEL: Record<LiveAccess, string> = { open: "Open", ring: "Ring to enter", locked: "Locked" };

/** One person inside a brand space (public fields only). */
export type Participant = {
  pid: string;
  name: string;
  /** signed-in members: their username (profile); guests: null */
  username: string | null;
  member: boolean;
  /** owner / co-owner / admin of this room */
  host: boolean;
  avatar: LiveAvatar;
  media: LiveMedia;
  joinedAt: string;
};

export type ChatMsg = { id: string; pid: string; name: string; text: string; member: boolean; createdAt: string };

export type DoorState = {
  room: { id: string; slug: string; name: string; ownerName: string };
  /** R-2 brand space spec: the owner's welcome line (≤160 chars) */
  welcome: string | null;
  access: LiveAccess;
  media: LiveMediaPolicy;
  inside: number;
  /** owner / co-owner / admin: walks straight in, sees the controls */
  canManage: boolean;
  signedIn: boolean;
  viewerName: string | null;
  /** an admit pass is still valid for this browser */
  hasPass: boolean;
  blocked: boolean;
};

export type JoinResult = {
  token: string;
  me: Participant;
  room: DoorState["room"];
  access: LiveAccess;
  media: LiveMediaPolicy;
  canManage: boolean;
  roster: Participant[];
  chat: ChatMsg[];
  ice: RTCIceServerLike[];
  /** last live event id at join time (the stream replays from here) */
  cursor: number;
};

export type RTCIceServerLike = { urls: string | string[]; username?: string; credential?: string };

export type RingInfo = { id: string; roomId: string; roomSlug: string; roomName: string; name: string; member: boolean; createdAt: string; expiresAt: string };

export type CoownerRow = { userId: string; username: string; displayName: string; role: "coowner" | "admin"; createdAt: string };
export type BlockRow = { subject: string; name: string; until: string | null; createdAt: string };

/**
 * Live stream events (`event: live` on /api/live/stream). `type` values:
 *  live.join {p: Participant}            live.leave {pid, reason?}          live.pose {pid, x, z, r}
 *  live.media {pid, media}               live.chat {msg: ChatMsg}           live.chat_del {id}
 *  live.typing {pid, name}               live.react {pid, e}                live.signal {from, data}
 *  live.settings {access, media}         live.kicked {pid, reason}          live.ended {by}
 *  live.ring {ring: RingInfo}            live.ring_answer {id, status, by?, roomSlug, pass?}
 *  live.coowners {}
 */
export type LiveEvent = { id: number; type: string; payload: Record<string, unknown> };

/** Deterministic avatar colour from a seed, in the brief palette's derived tints only. */
export const AVATAR_TINTS = ["#72C6BD", "#F2C06B", "#F4F1E9", "#8FA3B5", "#4E9C94", "#C99A4E", "#B9C4CE", "#A8DCD5"] as const;
export function avatarFor(seed: string, name: string): LiveAvatar {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : (parts[0]?.[1] ?? ""))).toUpperCase();
  return { color: AVATAR_TINTS[(h >>> 0) % AVATAR_TINTS.length], initials, kind: `toon-${(h >>> 3) % 6}` };
}
