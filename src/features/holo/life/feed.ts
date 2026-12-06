/**
 * F-1 LIVING CITY — the city feed: one item shape for the HUD ticker, built from the world event bus
 * (live SSE on the client, the persisted `events` table for the /api/feed backfill). No runtime deps, shared by
 * client and server so a live event and its backfilled copy read exactly the same.
 */

export type FeedKind = "neighbor" | "update" | "launch" | "votes" | "presence" | "donation" | "guestbook" | "goal" | "refresh";
export type FeedTone = "teal" | "gold" | "plain";

export type FeedItem = {
  /** stable key ("e<eventId>", "launch:<id>", "presence:<slug>") so backfill + live never double up */
  id: string;
  kind: FeedKind;
  /** ticker text without the time ("Hey Quad posted an update") */
  text: string;
  /** building to fly to on click (null = city-wide) */
  slug: string | null;
  /** ISO time of the event (launch: the start time; the client formats "in 2h" / "LIVE now") */
  at: string;
  tone: FeedTone;
  /** launches: re-derive "in 2h" / "LIVE now" as time passes */
  launch?: { name: string; startsAt: string; endsAt: string };
};

/** the presence broadcast (ephemeral, live only): a visitor is inside `room` (null = left), was in `prev` */
export const PRESENCE_EVENT = "life.presence";
/** a client counts as inside without a new beat for this long */
export const PRESENCE_TTL_MS = 40_000;
/** heartbeat cadence while inside a room */
export const PRESENCE_BEAT_MS = 15_000;

export type RoomRef = { slug: string; name: string };
type EventLike = { id: number; type: string; roomId: string | null; payload: Record<string, unknown>; createdAt: string };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const clip = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** world event -> ticker item, or null when it is not ticker-worthy. `room(id)` resolves a room id to its slug + name. */
export function feedFromEvent(e: EventLike, room: (id: string | null) => RoomRef | null): FeedItem | null {
  const p = e.payload ?? {};
  const r = room(e.roomId);
  const slug = str(p.slug) ?? str(p.roomSlug) ?? r?.slug ?? null;
  const name = str(p.name) ?? str(p.roomName) ?? r?.name ?? null;
  const base = { id: e.id ? `e${e.id}` : `x${e.type}:${slug}:${e.createdAt}`, slug, at: e.createdAt };
  switch (e.type) {
    case "room.placed":
      return name ? { ...base, kind: "neighbor", text: `New neighbor: ${name}`, tone: "gold" } : null;
    case "room.approved":
      return name ? { ...base, kind: "refresh", text: `${name} refreshed their room`, tone: "teal" } : null;
    case "launch.update_posted": {
      if (!name) return null;
      const uid = str(p.updateId);
      return updateItem(uid ?? base.id, slug, name, str(p.title), str(p.kind), e.createdAt);
    }
    case "launch.scheduled": {
      const title = str(p.title);
      return name ? { ...base, kind: "launch", text: `${name} announced a launch${title ? `: ${clip(title, 40)}` : ""}`, tone: "gold" } : null;
    }
    case "room.voted": {
      const net = Number(p.netVotes ?? 0);
      // milestones only: every 10 net votes is a new floor
      if (!name || !(net > 0) || net % 10 !== 0) return null;
      return { ...base, kind: "votes", text: `${name} hit ${net} votes · new floor`, tone: "gold" };
    }
    case "community.donation": {
      const donor = str(p.donorName);
      return name ? { ...base, kind: "donation", text: `${donor ?? "Someone"} tipped ${name}`, tone: "gold" } : null;
    }
    case "community.guestbook_signed":
      return name ? { ...base, kind: "guestbook", text: `New guestbook entry at ${name}`, tone: "plain" } : null;
    case "community.goal_reached":
      return { ...base, slug: null, kind: "goal", text: "The Tribe goal was reached", tone: "gold" };
  }
  return null;
}

/** event types the backfill reads from the `events` table (room.voted is filtered to milestones afterwards) */
export const FEED_EVENT_TYPES = [
  "room.placed",
  "room.approved",
  "launch.update_posted",
  "launch.scheduled",
  "room.voted",
  "community.donation",
  "community.guestbook_signed",
  "community.goal_reached",
] as const;

/** a room update (post): "Hey Quad posted an update: …" (same id for the live event and the backfilled row) */
export function updateItem(id: string, slug: string | null, name: string, title: string | null, kind: string | null, at: string): FeedItem | null {
  if (kind === "launch") return null; // the launch itself is its own item
  const text = kind === "milestone" && title ? `${name}: ${clip(title)}` : title ? `${name} posted an update: ${clip(title)}` : `${name} posted an update`;
  return { id: `update:${id}`, kind: "update", text, slug, at, tone: kind === "milestone" ? "gold" : "teal" };
}

/** "3 people in VITAL now" */
export function presenceItem(slug: string, name: string, n: number, at = new Date().toISOString()): FeedItem {
  return { id: `presence:${slug}`, kind: "presence", text: n === 1 ? `1 visitor in ${name} now` : `${n} people in ${name} now`, slug, at, tone: "teal" };
}

/** upcoming / running launch -> "breezedeploy launch in 2h" (text is re-derived on the client as time passes) */
export function launchItem(id: string, slug: string, name: string, startsAt: string, durationMinutes: number, now = Date.now()): FeedItem | null {
  const t0 = Date.parse(startsAt);
  const t1 = t0 + durationMinutes * 60_000;
  if (!(t1 > now)) return null;
  const launch = { name, startsAt, endsAt: new Date(t1).toISOString() };
  return { id: `launch:${id}`, kind: "launch", text: launchText(launch, now), slug, at: startsAt, tone: "gold", launch };
}

export function launchText(l: { name: string; startsAt: string; endsAt: string }, now = Date.now()): string {
  const t0 = Date.parse(l.startsAt);
  if (now >= Date.parse(l.endsAt)) return `${l.name} launch just ended`;
  return t0 <= now ? `${l.name} launch is LIVE now` : `${l.name} launch ${relIn(t0 - now)}`;
}

/** ms -> "in 2h" / "in 15 min" / "in 2 days" */
export function relIn(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `in ${m} min`;
  const h = Math.round(m / 60);
  if (h < 36) return `in ${h}h`;
  return `in ${Math.round(h / 24)} days`;
}

/** "2m ago" for the ticker's small time stamp */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 45) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export type FeedPayload = { items: FeedItem[]; presence: Record<string, number> };
