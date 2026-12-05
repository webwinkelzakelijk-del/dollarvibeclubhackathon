/** Drizzle typings for Lane F (game) tables — mirrors src/db/lane-migrations/game.ts. */
import { pgTable, text, timestamp, primaryKey } from "drizzle-orm/pg-core";

export const gamePassportStamps = pgTable(
  "game_passport_stamps",
  {
    userId: text("user_id").notNull(),
    roomSlug: text("room_slug").notNull(),
    stampedAt: timestamp("stamped_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roomSlug] })],
);
