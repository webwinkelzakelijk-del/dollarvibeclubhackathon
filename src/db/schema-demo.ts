/** Drizzle typings for the demo lane (C-9) — mirrors src/db/lane-migrations/demo.ts. */
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const demoSettings = pgTable("demo_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
