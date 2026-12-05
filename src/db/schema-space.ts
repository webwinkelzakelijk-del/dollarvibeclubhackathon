/** Drizzle typings for Lane N (space editor). Mirrors src/db/lane-migrations/space.ts. */
import { customType, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { Space } from "@/lib/profile";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

export type SpaceMediaKind = "image" | "model";

export const spaceMedia = pgTable("space_media", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  kind: text("kind").$type<SpaceMediaKind>().notNull(),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** The owner's working copy (shared by the web editor and the MCP tools) until saved as a draft. */
export const spaceWorking = pgTable("space_working", {
  userId: text("user_id").primaryKey(),
  space: jsonb("space").$type<Space>().notNull(),
  baseVersionId: text("base_version_id"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
