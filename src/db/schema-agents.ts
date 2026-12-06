/** Drizzle typings for F-4 agents-live. Mirrors src/db/lane-migrations/agents.ts. */
import { bigserial, boolean, customType, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { DownloadRef, OpeningHours, ProfileLink } from "@/lib/profile";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

export type BuildStepSource = "mcp" | "api";
/** What the live view should do with a step: art/kit/sign/colour changes repaint the preview. */
export type BuildStepKind = "room" | "art" | "kit" | "brand" | "space" | "profile" | "links" | "files" | "launch" | "post" | "poll" | "guestbook" | "review" | "look" | "other";

export const agentBuildSteps = pgTable("agent_build_steps", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  ownerId: text("owner_id").notNull(),
  source: text("source").$type<BuildStepSource>().notNull(),
  tool: text("tool").notNull(),
  kind: text("kind").$type<BuildStepKind>().notNull(),
  ok: boolean("ok").notNull().default(true),
  summary: text("summary").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export type AgentBuildStep = typeof agentBuildSteps.$inferSelect;

export const agentLiveShares = pgTable("agent_live_shares", {
  tokenHash: text("token_hash").primaryKey(),
  ownerId: text("owner_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  revokedAt: ts("revoked_at"),
});

export const ownerExtrasWorking = pgTable("owner_extras_working", {
  userId: text("user_id").primaryKey(),
  links: jsonb("links").$type<ProfileLink[] | null>(),
  hours: jsonb("hours").$type<OpeningHours | null>(),
  downloads: jsonb("downloads").$type<DownloadRef[] | null>(),
  baseVersionId: text("base_version_id"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type OwnerFileKind = "pdf" | "image" | "zip" | "doc" | "sheet" | "slides" | "text";

export const ownerFiles = pgTable("owner_files", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  filename: text("filename").notNull(),
  kind: text("kind").$type<OwnerFileKind>().notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  bytes: bytea("bytes").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  downloads: integer("downloads").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export type OwnerFile = typeof ownerFiles.$inferSelect;
