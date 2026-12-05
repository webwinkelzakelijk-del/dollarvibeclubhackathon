/** Drizzle typings for Lane M (connect) tables — mirrors src/db/lane-migrations/connect.ts. */
import { pgTable, text, boolean, timestamp, jsonb, smallint, primaryKey } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const secret = pgTable("connect_secret", {
  id: smallint("id").primaryKey(),
  secret: text("secret").notNull(),
});

export const friendships = pgTable(
  "connect_friendships",
  {
    userLo: text("user_lo").notNull(),
    userHi: text("user_hi").notNull(),
    requesterId: text("requester_id").notNull(),
    status: text("status").$type<"pending" | "accepted" | "declined">().notNull().default("pending"),
    createdAt: ts("created_at").notNull().defaultNow(),
    respondedAt: ts("responded_at"),
  },
  (t) => [primaryKey({ columns: [t.userLo, t.userHi] })],
);

export const blocks = pgTable(
  "connect_blocks",
  {
    blockerId: text("blocker_id").notNull(),
    blockedId: text("blocked_id").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);

export const conversations = pgTable("connect_conversations", {
  id: text("id").primaryKey(),
  userLo: text("user_lo").notNull(),
  userHi: text("user_hi").notNull(),
  roomId: text("room_id"),
  createdBy: text("created_by").notNull(),
  loReadAt: ts("lo_read_at"),
  hiReadAt: ts("hi_read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastMessageAt: ts("last_message_at").notNull().defaultNow(),
});

export const messages = pgTable("connect_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  senderId: text("sender_id").notNull(),
  body: text("body").notNull(),
  via: text("via").$type<"web" | "agent">().notNull().default("web"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const roomTeam = pgTable(
  "connect_room_team",
  {
    roomId: text("room_id").notNull(),
    userId: text("user_id").notNull(),
    invitedBy: text("invited_by").notNull(),
    role: text("role").notNull().default("Teammate"),
    status: text("status").$type<"pending" | "accepted">().notNull().default("pending"),
    createdAt: ts("created_at").notNull().defaultNow(),
    respondedAt: ts("responded_at"),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] })],
);

export const groups = pgTable("connect_groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  about: text("about").notNull().default(""),
  ownerId: text("owner_id").notNull(),
  pinned: jsonb("pinned").$type<string[]>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastMessageAt: ts("last_message_at").notNull().defaultNow(),
});

export const groupMembers = pgTable(
  "connect_group_members",
  {
    groupId: text("group_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role").$type<"owner" | "member">().notNull().default("member"),
    status: text("status").$type<"invited" | "active">().notNull().default("invited"),
    invitedBy: text("invited_by"),
    lastReadAt: ts("last_read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    joinedAt: ts("joined_at"),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

export const groupMessages = pgTable("connect_group_messages", {
  id: text("id").primaryKey(),
  groupId: text("group_id").notNull(),
  senderId: text("sender_id").notNull(),
  body: text("body").notNull(),
  via: text("via").$type<"web" | "agent">().notNull().default("web"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const presence = pgTable("connect_presence", {
  userId: text("user_id").primaryKey(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  roomSlug: text("room_slug"),
});

export const settings = pgTable("connect_settings", {
  userId: text("user_id").primaryKey(),
  hideOnline: boolean("hide_online").notNull().default(false),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
