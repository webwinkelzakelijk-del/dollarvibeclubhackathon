/** Shared (client + server) DTOs for Lane G - launches. */
export type UpdateKind = "update" | "launch" | "milestone";

export type LaunchDTO = {
  id: string;
  roomId: string;
  roomSlug: string;
  roomName: string;
  title: string;
  description: string;
  /** ISO timestamp. Everything time-based is computed client-side from this. */
  startsAt: string;
  durationMinutes: number;
  url: string | null;
  rsvpCount: number;
  viewerRsvp: boolean;
  cancelled: boolean;
  /** null = free RSVP; otherwise a simulated paid ticket. */
  ticketPriceCents: number | null;
  capacity: number | null;
  spotsLeft: number | null;
  ticketsSold: number;
  viewerTicket: { code: string; priceCents: number; currency: string; createdAt: string } | null;
};

export function formatPrice(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export type UpdateDTO = {
  id: string;
  roomId: string;
  roomSlug: string;
  roomName: string;
  kind: UpdateKind;
  title: string;
  body: string;
  url: string | null;
  launchId: string | null;
  createdAt: string;
  repostCount: number;
  viewerReposted: boolean;
  /** Set in the inbox when the item reached you because a room you follow reposted it. */
  repostedBy?: { slug: string; name: string } | null;
};

export type WorldLaunches = { now: string; launches: LaunchDTO[] };

export type RoomLaunchInfo = {
  now: string;
  room: { id: string; slug: string; name: string };
  launches: LaunchDTO[];
  updates: UpdateDTO[];
  followerCount: number;
  viewerFollowing: boolean;
  viewerIsOwner: boolean;
  viewerSignedIn: boolean;
  /** Can the viewer repost (signed in and not the room's owner). */
  viewerCanRepost: boolean;
};

export type Inbox = {
  now: string;
  lastSeenAt: string;
  unread: number;
  items: UpdateDTO[];
  following: string[];
};

export type MyLaunches = {
  now: string;
  room: { id: string; slug: string; name: string } | null;
  /** Admins can manage any live room (stage demos). */
  rooms: { id: string; slug: string; name: string }[];
  launches: LaunchDTO[];
  updates: UpdateDTO[];
  followerCount: number;
  isAdmin: boolean;
};

export const PALETTE = {
  dark: "#10151D",
  outline: "#F4F1E9",
  sign: "#F2C06B",
  screen: "#72C6BD",
  shadow: "#566675",
} as const;

/** How long fireworks keep bursting after a launch goes live. */
export const FIREWORKS_AFTER_START_MS = 5 * 60_000;
/** Duration of an admin "preview fireworks" show. */
export const PREVIEW_FIREWORKS_MS = 20_000;

export function launchPhase(l: Pick<LaunchDTO, "startsAt" | "durationMinutes" | "cancelled">, now: number): "upcoming" | "live" | "ended" | "cancelled" {
  if (l.cancelled) return "cancelled";
  const s = Date.parse(l.startsAt);
  if (now < s) return "upcoming";
  if (now < s + l.durationMinutes * 60_000) return "live";
  return "ended";
}
