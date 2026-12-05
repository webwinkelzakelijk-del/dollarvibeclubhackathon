/** Drizzle typings for Lane G (launches). Mirrors src/db/lane-migrations/launches.ts. */
import { pgTable, text, integer, timestamp, primaryKey, boolean, jsonb } from "drizzle-orm/pg-core";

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
  /** null = free RSVP; otherwise a (simulated) paid ticket price in cents. */
  ticketPriceCents: integer("ticket_price_cents"),
  /** null = unlimited. Applies to RSVPs and tickets. */
  capacity: integer("capacity"),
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

/** T-6 terrace-mall ad locations: fascia_led, atrium_banner, totem, stage_wall, column_wrap */
export type SponsorKind = "billboard" | "district" | "tour_stop" | "fascia_led" | "atrium_banner" | "totem" | "stage_wall" | "column_wrap";

export const sponsorSlots = pgTable("sponsor_slots", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  kind: text("kind").$type<SponsorKind>().notNull().default("billboard"),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  headline: text("headline"),
  priceCents: integer("price_cents").notNull().default(0),
  isDemo: boolean("is_demo").notNull().default(false),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sponsorDistricts = pgTable("sponsor_districts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sponsorRoomId: text("sponsor_room_id"),
  cells: jsonb("cells").$type<[number, number][]>().notNull(),
  startsAt: ts("starts_at").notNull().defaultNow(),
  endsAt: ts("ends_at"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const launchTickets = pgTable("launch_tickets", {
  id: text("id").primaryKey(),
  launchId: text("launch_id").notNull(),
  userId: text("user_id").notNull(),
  code: text("code").notNull().unique(),
  priceCents: integer("price_cents").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull().default("paid"),
  simulated: boolean("simulated").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Launch = typeof launches.$inferSelect;
export type RoomUpdate = typeof roomUpdates.$inferSelect;
