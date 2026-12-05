/**
 * Drizzle typings for the tables created in ./migrations.ts.
 * Keep both files in sync. Migrations are the source of truth for the DB.
 */
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  smallint,
  serial,
  customType,
  primaryKey,
} from "drizzle-orm/pg-core";
import type { Mainframe, Profile } from "@/lib/profile";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"member" | "admin">().notNull().default("member"),
  membershipPaidAt: ts("membership_paid_at"),
  agentConnectedAt: ts("agent_connected_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const apiKeys = pgTable("api_keys", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const oauthClients = pgTable("oauth_clients", {
  clientId: text("client_id").primaryKey(),
  clientName: text("client_name"),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  scope: text("scope"),
  resource: text("resource"),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
});

export const oauthTokens = pgTable("oauth_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  kind: text("kind").$type<"access" | "refresh">().notNull(),
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull(),
  scope: text("scope"),
  expiresAt: ts("expires_at").notNull(),
  revokedAt: ts("revoked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const rooms = pgTable("rooms", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  ownerId: text("owner_id").notNull(),
  gridX: integer("grid_x"),
  gridY: integer("grid_y"),
  approvedVersionId: text("approved_version_id"),
  isSeed: boolean("is_seed").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  placedAt: ts("placed_at"),
});

export type VersionStatus = "draft" | "submitted" | "approved" | "changes_requested" | "superseded";
export type VersionSource = "mcp" | "api" | "png" | "web" | "seed";

export const roomVersions = pgTable("room_versions", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  version: integer("version").notNull(),
  status: text("status").$type<VersionStatus>().notNull(),
  source: text("source").$type<VersionSource>().notNull(),
  artKind: text("art_kind").$type<"svg" | "png">().notNull(),
  artSvg: text("art_svg"),
  artPng: bytea("art_png"),
  mainframe: jsonb("mainframe").$type<Mainframe>().notNull(),
  profile: jsonb("profile").$type<Profile>().notNull(),
  adminNote: text("admin_note"),
  /** sha256 (16 hex) of the art bytes — cache-busting key for immutable art URLs. */
  artHash: text("art_hash"),
  createdAt: ts("created_at").notNull().defaultNow(),
  submittedAt: ts("submitted_at"),
  reviewedAt: ts("reviewed_at"),
  reviewedBy: text("reviewed_by"),
});

export const artThumbs = pgTable(
  "art_thumbs",
  {
    versionId: text("version_id").notNull(),
    width: integer("width").notNull(),
    artHash: text("art_hash").notNull(),
    png: bytea("png").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.versionId, t.width] })],
);

export const votes = pgTable(
  "votes",
  {
    roomId: text("room_id").notNull(),
    userId: text("user_id").notNull(),
    value: smallint("value").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] })],
);

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),
  roomId: text("room_id"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Room = typeof rooms.$inferSelect;
export type RoomVersion = typeof roomVersions.$inferSelect;

/* ----------------------- Lane D2 — business layer (0401_d_business) ---------------------- */

export type PlanId = "starter" | "pro" | "flagship";

export const subscriptions = pgTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  plan: text("plan").$type<PlanId>().notNull(),
  status: text("status").$type<"active" | "cancelled">().notNull().default("active"),
  startedAt: ts("started_at").notNull().defaultNow(),
  cancelledAt: ts("cancelled_at"),
  simulated: boolean("simulated").notNull().default(true),
  customDomain: text("custom_domain"),
});

export const plotRequests = pgTable("plot_requests", {
  roomId: text("room_id").primaryKey(),
  userId: text("user_id").notNull(),
  versionId: text("version_id"),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  size: integer("size").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type AnalyticsKind = "map_view" | "enter" | "profile_open" | "cta_click" | "website_click" | "share";

export const analyticsEvents = pgTable("analytics_events", {
  id: serial("id").primaryKey(),
  roomId: text("room_id").notNull(),
  kind: text("kind").$type<AnalyticsKind>().notNull(),
  clientHash: text("client_hash"),
  ref: text("ref"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const leads = pgTable("leads", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  message: text("message").notNull().default(""),
  status: text("status").$type<"new" | "contacted">().notNull().default("new"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type Lead = typeof leads.$inferSelect;

/** Lane A4 — Brand Import proposals (migration 0501_a_brand_imports). */
export const brandImports = pgTable("brand_imports", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  url: text("url").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});
