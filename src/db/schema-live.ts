/** Drizzle typings for Lane R-3 (live brand space) — mirrors src/db/lane-migrations/live.ts. */
import { pgTable, text, integer, timestamp, jsonb, primaryKey, bigserial } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type LiveAccess = "open" | "ring" | "locked";
export type LiveMediaPolicy = "open" | "hosts";

export const settings = pgTable("live_settings", {
  roomId: text("room_id").primaryKey(),
  access: text("access").$type<LiveAccess>().notNull().default("open"),
  media: text("media").$type<LiveMediaPolicy>().notNull().default("open"),
  epoch: integer("epoch").notNull().default(0),
  updatedBy: text("updated_by"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type CoownerRole = "coowner" | "admin";
export const coowners = pgTable(
  "live_coowners",
  {
    roomId: text("room_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role").$type<CoownerRole>().notNull().default("coowner"),
    addedBy: text("added_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] })],
);

export type AvatarJson = { color?: string; initials?: string; kind?: string };
export type MediaJson = { mic?: boolean; cam?: boolean; screen?: boolean; on?: boolean; camStream?: string; screenStream?: string };

export const presence = pgTable("live_presence", {
  pid: text("pid").primaryKey(),
  roomId: text("room_id").notNull(),
  secretHash: text("secret_hash").notNull(),
  clientId: text("client_id").notNull(),
  userId: text("user_id"),
  name: text("name").notNull(),
  username: text("username"),
  avatar: jsonb("avatar").$type<AvatarJson>().notNull().default({}),
  media: jsonb("media").$type<MediaJson>().notNull().default({}),
  joinedAt: ts("joined_at").notNull().defaultNow(),
  lastSeen: ts("last_seen").notNull().defaultNow(),
});

export const chat = pgTable("live_chat", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  pid: text("pid").notNull(),
  userId: text("user_id"),
  clientId: text("client_id"),
  name: text("name").notNull(),
  text: text("text").notNull(),
  deletedAt: ts("deleted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type RingStatus = "pending" | "admitted" | "declined" | "expired" | "cancelled";
export const rings = pgTable("live_rings", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  secretHash: text("secret_hash").notNull(),
  clientId: text("client_id").notNull(),
  userId: text("user_id"),
  name: text("name").notNull(),
  status: text("status").$type<RingStatus>().notNull().default("pending"),
  decidedBy: text("decided_by"),
  decidedAt: ts("decided_at"),
  passUntil: ts("pass_until"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const blocks = pgTable(
  "live_blocks",
  {
    roomId: text("room_id").notNull(),
    subject: text("subject").notNull(),
    name: text("name").notNull().default(""),
    until: ts("until"),
    createdBy: text("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.subject] })],
);

export type LiveAud = { room?: string; to?: string; mgr?: string; ring?: string };
export const events = pgTable("live_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  type: text("type").notNull(),
  aud: jsonb("aud").$type<LiveAud>().notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
