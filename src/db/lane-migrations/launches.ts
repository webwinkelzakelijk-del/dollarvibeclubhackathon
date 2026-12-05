import type { Migration } from "../migrations";

/** Append-only migrations for: Lane G - launch nights, RSVPs, fireworks, follow, launch updates. Ids must start with "launches-". Mirror tables in src/db/schema-launches.ts. */
export const migrations: Migration[] = [
  {
    id: "launches-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS launches (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 120,
  url text,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS launches_room ON launches (room_id, starts_at);
CREATE INDEX IF NOT EXISTS launches_starts ON launches (starts_at);

CREATE TABLE IF NOT EXISTS launch_rsvps (
  launch_id text NOT NULL REFERENCES launches(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (launch_id, user_id)
);

CREATE TABLE IF NOT EXISTS room_follows (
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS room_follows_user ON room_follows (user_id);

CREATE TABLE IF NOT EXISTS room_updates (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  author_id text REFERENCES users(id) ON DELETE SET NULL,
  launch_id text REFERENCES launches(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'update',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_updates_room ON room_updates (room_id, created_at);
CREATE INDEX IF NOT EXISTS room_updates_created ON room_updates (created_at);

CREATE TABLE IF NOT EXISTS room_update_reposts (
  update_id text NOT NULL REFERENCES room_updates(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (update_id, user_id)
);

CREATE TABLE IF NOT EXISTS launch_inbox_seen (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
