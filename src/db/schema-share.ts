/** Drizzle typings for Lane I (share) tables — mirror of src/db/lane-migrations/share.ts. */
import { pgTable, text, integer, timestamp, customType } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

export const shareOgCache = pgTable("share_og_cache", {
  key: text("key").primaryKey(),
  png: bytea("png").notNull(),
  bytes: integer("bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  hits: integer("hits").notNull().default(0),
});
