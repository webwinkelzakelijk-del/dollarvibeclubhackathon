/** Drizzle typings for Lane L (showcase). Mirrors src/db/lane-migrations/showcase.ts. */
import { pgTable, text, integer, timestamp, boolean, jsonb } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type EmbedStatus = "unknown" | "yes" | "no";
export type TestimonialStatus = "pending" | "approved" | "rejected";
export type AvailabilityStatus = "available" | "booked" | "hiring" | "closed";

export const showcaseProjects = pgTable("showcase_projects", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  url: text("url").notNull(),
  repoUrl: text("repo_url"),
  stack: jsonb("stack").$type<string[]>().notNull().default([]),
  position: integer("position").notNull().default(0),
  coverType: text("cover_type"),
  /** base64 (webp, re-encoded by sharp, <= 300 KB). Never selected in list queries. */
  coverData: text("cover_data"),
  coverHash: text("cover_hash"),
  embedStatus: text("embed_status").$type<EmbedStatus>().notNull().default("unknown"),
  embedReason: text("embed_reason"),
  embedCheckedAt: ts("embed_checked_at"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export type ShowcaseProject = typeof showcaseProjects.$inferSelect;

export const showcaseGithubCache = pgTable("showcase_github_cache", {
  repo: text("repo").primaryKey(),
  data: jsonb("data").$type<Record<string, unknown> | null>(),
  status: integer("status").notNull().default(200),
  fetchedAt: ts("fetched_at").notNull().defaultNow(),
});

export const showcaseMilestones = pgTable("showcase_milestones", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  /** YYYY-MM-DD */
  happenedOn: text("happened_on").notNull(),
  url: text("url"),
  sharedUpdateId: text("shared_update_id"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});
export type ShowcaseMilestone = typeof showcaseMilestones.$inferSelect;

export const showcaseTestimonials = pgTable("showcase_testimonials", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  company: text("company").notNull().default(""),
  quote: text("quote").notNull(),
  rating: integer("rating"),
  status: text("status").$type<TestimonialStatus>().notNull().default("pending"),
  source: text("source").$type<"owner" | "visitor">().notNull().default("visitor"),
  submitterId: text("submitter_id"),
  submitterHash: text("submitter_hash"),
  position: integer("position").notNull().default(0),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  decidedAt: ts("decided_at"),
});
export type ShowcaseTestimonial = typeof showcaseTestimonials.$inferSelect;

export const showcaseAvailability = pgTable("showcase_availability", {
  roomId: text("room_id").primaryKey(),
  status: text("status").$type<AvailabilityStatus>().notNull().default("available"),
  /** YYYY-MM-DD, only for status "booked". */
  bookedUntil: text("booked_until"),
  services: jsonb("services").$type<string[]>().notNull().default([]),
  rate: text("rate").notNull().default(""),
  bookingUrl: text("booking_url"),
  responseTime: text("response_time").notNull().default(""),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export type ShowcaseAvailability = typeof showcaseAvailability.$inferSelect;

export const showcaseAudio = pgTable("showcase_audio", {
  roomId: text("room_id").primaryKey(),
  mime: text("mime").notNull(),
  /** base64, <= 1 MB raw. Only selected by the audio stream route. */
  data: text("data").notNull(),
  bytes: integer("bytes").notNull(),
  durationMs: integer("duration_ms").notNull(),
  peaks: jsonb("peaks").$type<number[]>().notNull().default([]),
  hash: text("hash").notNull(),
  showOnMap: boolean("show_on_map").notNull().default(true),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const showcaseMeta = pgTable("showcase_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
