/** Drizzle typings for Lane H (discovery) tables — mirrors src/db/lane-migrations/discovery.ts. */
import { pgTable, text, real, integer, boolean, timestamp, jsonb, primaryKey } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const discoveryMatches = pgTable("discovery_matches", {
  pairKey: text("pair_key").primaryKey(),
  versionA: text("version_a").notNull(),
  versionB: text("version_b").notNull(),
  roomA: text("room_a").notNull(),
  roomB: text("room_b").notNull(),
  score: real("score").notNull().default(0),
  intro: text("intro").notNull(),
  source: text("source").$type<"template" | "claude">().notNull().default("template"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const discoveryCache = pgTable("discovery_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const discoveryBookmarks = pgTable(
  "discovery_bookmarks",
  {
    userId: text("user_id").notNull(),
    roomId: text("room_id").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roomId] })],
);

export const discoveryCollections = pgTable("discovery_collections", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  isPublic: boolean("is_public").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const discoveryCollectionItems = pgTable(
  "discovery_collection_items",
  {
    collectionId: text("collection_id").notNull(),
    roomId: text("room_id").notNull(),
    note: text("note").notNull().default(""),
    position: integer("position").notNull().default(0),
    addedAt: ts("added_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.roomId] })],
);

export type DiscoveryCollection = typeof discoveryCollections.$inferSelect;
