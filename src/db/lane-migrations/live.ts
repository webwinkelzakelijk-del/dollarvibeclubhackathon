import type { Migration } from "../migrations";

/**
 * Append-only migrations for: Lane R-3 (live brand space) — presence, room chat, doorbell rings, access settings,
 * co-owners, room block list, and a private event log for the live SSE stream (Last-Event-ID replay).
 * Ids must start with "live-". Mirror tables in src/db/schema-live.ts.
 */
export const migrations: Migration[] = [
  {
    id: "live-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS live_settings (
  room_id text PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  access text NOT NULL DEFAULT 'open',
  media text NOT NULL DEFAULT 'open',
  epoch integer NOT NULL DEFAULT 0,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS live_coowners (
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'coowner',
  added_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS live_coowners_user ON live_coowners (user_id);

CREATE TABLE IF NOT EXISTS live_presence (
  pid text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  secret_hash text NOT NULL,
  client_id text NOT NULL,
  user_id text,
  name text NOT NULL,
  username text,
  avatar jsonb NOT NULL DEFAULT '{}'::jsonb,
  media jsonb NOT NULL DEFAULT '{}'::jsonb,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_presence_room ON live_presence (room_id, last_seen DESC);

CREATE TABLE IF NOT EXISTS live_chat (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  pid text NOT NULL,
  user_id text,
  client_id text,
  name text NOT NULL,
  text text NOT NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_chat_room ON live_chat (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_rings (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  secret_hash text NOT NULL,
  client_id text NOT NULL,
  user_id text,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  decided_by text,
  decided_at timestamptz,
  pass_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_rings_room ON live_rings (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS live_rings_client ON live_rings (client_id, room_id);

CREATE TABLE IF NOT EXISTS live_blocks (
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  subject text NOT NULL,
  name text NOT NULL DEFAULT '',
  until timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, subject)
);

CREATE TABLE IF NOT EXISTS live_events (
  id bigserial PRIMARY KEY,
  type text NOT NULL,
  aud jsonb NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_events_created ON live_events (created_at);
`,
  },
];
