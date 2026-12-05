/** Drizzle typings for Lane G (launches). Mirrors src/db/lane-migrations/launches.ts. */
import { pgTable, text, integer, timestamp, primaryKey } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type UpdateKind = "update" | "launch" | "milestone";

export const launches = pgTable("launches", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  startsAt: ts("starts_at").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(120),
  url: text("url"),
  createdBy: text("created_by"),
  cancelledAt: ts("cancelled_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const launchRsvps = pgTable(
  "launch_rsvps",
  {
    launchId: text("launch_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.launchId, t.userId] })],
);

export const roomFollows = pgTable(
  "room_follows",
  {
    roomId: text("room_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] })],
);

export const roomUpdates = pgTable("room_updates", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  authorId: text("author_id"),
  launchId: text("launch_id"),
  kind: text("kind").$type<UpdateKind>().notNull().default("update"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  url: text("url"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const roomUpdateReposts = pgTable(
  "room_update_reposts",
  {
    updateId: text("update_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.updateId, t.userId] })],
);

export const launchInboxSeen = pgTable("launch_inbox_seen", {
  userId: text("user_id").primaryKey(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
});

export type Launch = typeof launches.$inferSelect;
export type RoomUpdate = typeof roomUpdates.$inferSelect;
