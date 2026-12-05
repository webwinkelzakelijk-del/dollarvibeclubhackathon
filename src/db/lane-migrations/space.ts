import type { Migration } from "../migrations";

/** Append-only migrations for: Lane N - space editor: brands customise their plot, screens, interior hotspots, atmosphere, custom 3D model. Ids must start with "space-". Mirror tables in src/db/schema-space.ts. */
export const migrations: Migration[] = [
  {
    id: "space-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS space_media (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  mime text NOT NULL,
  bytes bytea NOT NULL,
  size integer NOT NULL,
  sha256 text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS space_media_owner ON space_media (owner_id, created_at);

CREATE TABLE IF NOT EXISTS space_working (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  space jsonb NOT NULL,
  base_version_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
