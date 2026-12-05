import type { Migration } from "../migrations";

/** Append-only migrations for: Lane L - showcase: featured projects + live demos, milestones, testimonials, availability for work, audio intro, GitHub cards. Ids must start with "showcase-". Mirror tables in src/db/schema-showcase.ts. */
export const migrations: Migration[] = [
  {
    id: "showcase-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS showcase_projects (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  url text NOT NULL,
  repo_url text,
  stack jsonb NOT NULL DEFAULT '[]'::jsonb,
  position integer NOT NULL DEFAULT 0,
  cover_type text,
  cover_data text,
  cover_hash text,
  embed_status text NOT NULL DEFAULT 'unknown',
  embed_reason text,
  embed_checked_at timestamptz,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showcase_projects_room ON showcase_projects (room_id, position);

CREATE TABLE IF NOT EXISTS showcase_github_cache (
  repo text PRIMARY KEY,
  data jsonb,
  status integer NOT NULL DEFAULT 200,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS showcase_milestones (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  happened_on text NOT NULL,
  url text,
  shared_update_id text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showcase_milestones_room ON showcase_milestones (room_id, happened_on);

CREATE TABLE IF NOT EXISTS showcase_testimonials (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT '',
  company text NOT NULL DEFAULT '',
  quote text NOT NULL,
  rating integer,
  status text NOT NULL DEFAULT 'pending',
  source text NOT NULL DEFAULT 'visitor',
  submitter_id text REFERENCES users(id) ON DELETE SET NULL,
  submitter_hash text,
  position integer NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS showcase_testimonials_room ON showcase_testimonials (room_id, status, created_at);
CREATE INDEX IF NOT EXISTS showcase_testimonials_hash ON showcase_testimonials (submitter_hash, created_at);

CREATE TABLE IF NOT EXISTS showcase_availability (
  room_id text PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'available',
  booked_until text,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  rate text NOT NULL DEFAULT '',
  booking_url text,
  response_time text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS showcase_audio (
  room_id text PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  mime text NOT NULL,
  data text NOT NULL,
  bytes integer NOT NULL,
  duration_ms integer NOT NULL,
  peaks jsonb NOT NULL DEFAULT '[]'::jsonb,
  hash text NOT NULL,
  show_on_map boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS showcase_meta (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
