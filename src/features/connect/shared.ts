/** Lane M (connect) — types + limits shared by server, client and MCP. No server-only imports here. */

export const LIMITS = {
  messageMax: 2000,
  groupNameMax: 60,
  groupAboutMax: 200,
  roleMax: 40,
  groupMembersMax: 50,
  groupsPerUserMax: 20,
  groupPinsMax: 6,
  teamMax: 12,
  /** messages per sender per minute (DMs + groups each) */
  perMinute: 12,
  perDay: 400,
  newConversationsPerHour: 10,
  friendRequestsPerHour: 25,
  teamInvitesPerHour: 20,
  groupsPerHour: 5,
  groupInvitesPerHour: 40,
  /** a member is "online" if their last heartbeat is newer than this */
  onlineWindowMs: 100_000,
  heartbeatMs: 40_000,
  /** max polling cadence while a panel is open (contract: ≤ every 20 s) */
  pollMs: 20_000,
} as const;

export type PublicUser = { username: string; displayName: string };

export type FriendState = "none" | "friends" | "outgoing" | "incoming" | "self" | "blocked";

export type PingKind = "dm" | "read" | "typing" | "req" | "friend" | "team" | "group" | "groupmsg";
/** Payload of the `connect.ping` broadcast. NEVER carries content, names or user ids — only an opaque token. */
export type Ping = { to: string; k: PingKind; c?: string; g?: string };

export type ConversationSummary = {
  id: string;
  other: PublicUser & { online: boolean };
  room: { slug: string; name: string } | null;
  last: { text: string; fromMe: boolean; at: string; via: "web" | "agent" } | null;
  unread: number;
  blockedByMe: boolean;
};

export type Message = { id: string; text: string; fromMe: boolean; at: string; via: "web" | "agent"; sender?: PublicUser };

export type ConversationDetail = {
  id: string;
  other: PublicUser & { online: boolean; friend: FriendState };
  room: { slug: string; name: string } | null;
  messages: Message[];
  /** the other participant's read marker (for "Seen") */
  otherReadAt: string | null;
  canSend: boolean;
  blockedByMe: boolean;
  hasMore: boolean;
};

export type GroupSummary = {
  id: string;
  name: string;
  about: string;
  role: "owner" | "member";
  members: number;
  pinned: { slug: string; name: string }[];
  last: { text: string; from: string; at: string } | null;
  unread: number;
};

export type GroupDetail = GroupSummary & {
  memberList: (PublicUser & { role: "owner" | "member"; status: "invited" | "active"; online: boolean })[];
  messages: Message[];
  hasMore: boolean;
};

export type TeamInvite = { roomSlug: string; roomName: string; role: string; from: PublicUser; at: string };
export type TeamRoom = { roomId: string; roomSlug: string; roomName: string; role: string; isOwner: boolean; live: boolean };
export type TeamActivity = { id: number; roomSlug: string; roomName: string; text: string; at: string };

export type Inbox = {
  me: PublicUser & { hash: string };
  settings: { hideOnline: boolean };
  counts: Counts;
  conversations: ConversationSummary[];
  requests: { incoming: (PublicUser & { at: string })[]; outgoing: (PublicUser & { at: string })[] };
  friends: (PublicUser & { online: boolean })[];
  teamInvites: TeamInvite[];
  teams: TeamRoom[];
  teamActivity: TeamActivity[];
  groups: GroupSummary[];
  groupInvites: { id: string; name: string; from: PublicUser | null; at: string }[];
  blocked: PublicUser[];
};

export type Counts = { messages: number; requests: number; invites: number; groups: number; total: number };

export type Summary =
  | { signedIn: false }
  | { signedIn: true; me: PublicUser & { hash: string }; counts: Counts; teamRoomIds: string[]; hideOnline: boolean };

export type OnlinePerson = PublicUser & { friend: FriendState; roomSlug: string | null; isMe: boolean };
export type Online = { signedIn: boolean; members: number; people: OnlinePerson[] };

export type RoomTeam = {
  owner: PublicUser & { isSeed: boolean };
  team: (PublicUser & { role: string; since: string })[];
  viewer: null | {
    isOwner: boolean;
    isTeammate: boolean;
    friend: FriendState;
    /** owner only: pending invites */
    pending?: (PublicUser & { role: string; at: string })[];
  };
};

/** Persisted world events that teammates see in their inbox (and as toasts). */
export function teamEventText(type: string, payload: Record<string, unknown>): string | null {
  const n = (k: string) => (typeof payload[k] === "number" ? (payload[k] as number) : null);
  const s = (k: string, max = 60) => (typeof payload[k] === "string" ? String(payload[k]).slice(0, max) : "");
  switch (type) {
    case "room.voted":
      return n("netVotes") !== null ? `New vote — net score ${n("netVotes")}` : "New vote";
    case "room.approved":
      return "A new room version was approved";
    case "room.placed":
      return "The room was placed on the map";
    case "room.submitted":
      return "A new version was submitted for review";
    case "room.changes_requested":
      return "An admin asked for changes";
    case "room.draft_created":
      return "A new private draft was created";
    case "community.donation":
      return "A visitor sent a (simulated) tip";
    case "community.guestbook_signed": {
      const e = payload.entry as { name?: unknown } | undefined;
      return typeof e?.name === "string" ? `${e.name.slice(0, 40)} signed the guestbook` : "New guestbook signature";
    }
    case "community.poll_created":
      return "A visitor poll was opened";
    case "community.poll_closed":
      return "The visitor poll was closed";
    case "launch.scheduled":
      return s("title") ? `Launch scheduled: ${s("title")}` : "A launch was scheduled";
    case "launch.updated":
      return "The launch was updated";
    case "launch.cancelled":
      return "The launch was cancelled";
    case "launch.update_posted":
      return "A new update was posted";
    default:
      return null;
  }
}
export const TEAM_EVENT_TYPES = [
  "room.voted",
  "room.approved",
  "room.placed",
  "room.submitted",
  "room.changes_requested",
  "room.draft_created",
  "community.donation",
  "community.guestbook_signed",
  "community.poll_created",
  "community.poll_closed",
  "launch.scheduled",
  "launch.updated",
  "launch.cancelled",
  "launch.update_posted",
];
