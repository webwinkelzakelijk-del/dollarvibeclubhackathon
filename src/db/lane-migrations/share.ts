import type { Migration } from "../migrations";

/** Append-only migrations for: Lane I - OG images, QR, embed widget, map snapshot, social share. Ids must start with "share-". Mirror tables in src/db/schema-share.ts. */
export const migrations: Migration[] = [
  {
    // Rendered share images (OG cards, world composite, map snapshots). Keyed by content:
    // room version id + tower height + renderer revision, so a new approval re-renders once.
    id: "share-0001_og_cache",
    sql: `
CREATE TABLE IF NOT EXISTS share_og_cache (
  key text PRIMARY KEY,
  png bytea NOT NULL,
  bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS share_og_cache_created_idx ON share_og_cache (created_at);
`,
  },
];
