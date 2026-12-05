import type { Migration } from "../migrations";

/** Append-only migrations for: Lane H - matchmaking walkways, AI-narrated tour, search, random room, new arrivals, bookmarks/collections. Ids must start with "discovery-". Mirror tables in src/db/schema-discovery.ts. */
export const migrations: Migration[] = [
  {
    id: "discovery-0001_tables",
    sql: `
-- Pair intros, keyed by BOTH room version ids (sorted) so a new approved version invalidates them.
CREATE TABLE IF NOT EXISTS discovery_matches (
  pair_key text PRIMARY KEY,
  version_a text NOT NULL,
  version_b text NOT NULL,
  room_a text NOT NULL,
  room_b text NOT NULL,
  score real NOT NULL DEFAULT 0,
  intro text NOT NULL,
  source text NOT NULL DEFAULT 'template',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discovery_matches_room_a ON discovery_matches (room_a);
CREATE INDEX IF NOT EXISTS discovery_matches_room_b ON discovery_matches (room_b);

-- Small key/value cache: computed match graphs + tour scripts keyed by the world signature.
CREATE TABLE IF NOT EXISTS discovery_cache (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discovery_bookmarks (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, room_id)
);

CREATE TABLE IF NOT EXISTS discovery_collections (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discovery_collections_owner ON discovery_collections (owner_id);

CREATE TABLE IF NOT EXISTS discovery_collection_items (
  collection_id text NOT NULL REFERENCES discovery_collections(id) ON DELETE CASCADE,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, room_id)
);
`,
  },
];
