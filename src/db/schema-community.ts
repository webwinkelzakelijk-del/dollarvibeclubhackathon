/** Drizzle typings for Lane J (community) tables — mirrors src/db/lane-migrations/community.ts. */
import { pgTable, text, integer, boolean, timestamp, jsonb, primaryKey } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const guestbook = pgTable("community_guestbook", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  userId: text("user_id"),
  clientId: text("client_id"),
  ipHash: text("ip_hash"),
  name: text("name").notNull(),
  message: text("message").notNull(),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const wallets = pgTable("community_wallets", {
  userId: text("user_id").primaryKey(),
  balance: integer("balance").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type LedgerKind = "grant" | "donation" | "goal" | "refill";
export const ledger = pgTable("community_ledger", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  delta: integer("delta").notNull(),
  kind: text("kind").$type<LedgerKind>().notNull(),
  roomId: text("room_id"),
  refId: text("ref_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const donations = pgTable("community_donations", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  donorId: text("donor_id").notNull(),
  amount: integer("amount").notNull(),
  note: text("note"),
  thankYou: text("thank_you"),
  thankedAt: ts("thanked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const notifications = pgTable("community_notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const goals = pgTable("community_goals", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  target: integer("target").notNull(),
  raised: integer("raised").notNull().default(0),
  status: text("status").$type<"active" | "reached" | "closed">().notNull().default("active"),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  reachedAt: ts("reached_at"),
});

export const goalContributions = pgTable("community_goal_contributions", {
  id: text("id").primaryKey(),
  goalId: text("goal_id").notNull(),
  userId: text("user_id").notNull(),
  amount: integer("amount").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const polls = pgTable("community_polls", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  question: text("question").notNull(),
  options: jsonb("options").$type<string[]>().notNull(),
  status: text("status").$type<"open" | "closed">().notNull().default("open"),
  createdBy: text("created_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
  closedAt: ts("closed_at"),
});

export const pollVotes = pgTable(
  "community_poll_votes",
  {
    pollId: text("poll_id").notNull(),
    voterKey: text("voter_key").notNull(),
    optionIdx: integer("option_idx").notNull(),
    userId: text("user_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.voterKey] })],
);

export const chatMessages = pgTable("community_chat_messages", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull(),
  userId: text("user_id").notNull(),
  clientId: text("client_id"),
  name: text("name").notNull(),
  text: text("text").notNull(),
  deletedAt: ts("deleted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});
