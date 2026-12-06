/**
 * Append-only SQL migrations. Applied automatically on first DB access
 * (both PGlite in dev and Postgres in production).
 *
 * RULES FOR AGENTS:
 *  - Never edit or reorder an existing entry. Only APPEND new entries.
 *  - Each entry needs a unique id. Prefix it with your lane, e.g. "0101_mcp_xyz".
 *  - Keep src/db/schema.ts (Drizzle typings) in sync with what you add here.
 */
import { migrations as game } from "./lane-migrations/game";
import { migrations as city } from "./lane-migrations/city";
import { migrations as showcase } from "./lane-migrations/showcase";
import { migrations as connect } from "./lane-migrations/connect";
import { migrations as space } from "./lane-migrations/space";
import { migrations as launches } from "./lane-migrations/launches";
import { migrations as discovery } from "./lane-migrations/discovery";
import { migrations as share } from "./lane-migrations/share";
import { migrations as community } from "./lane-migrations/community";
import { migrations as agents } from "./lane-migrations/agents";
import { migrations as demo } from "./lane-migrations/demo";
import { migrations as live } from "./lane-migrations/live";
import { migrations as season } from "./lane-migrations/season";

export type Migration = { id: string; sql: string };

const CORE: Migration[] = [
  {
    id: "0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  email text NOT NULL,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'member',
  membership_paid_at timestamptz,
  agent_connected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id text PRIMARY KEY,
  client_name text,
  redirect_uris jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  scope text,
  resource text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  token_hash text PRIMARY KEY,
  kind text NOT NULL,
  client_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rooms (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grid_x integer,
  grid_y integer,
  approved_version_id text,
  is_seed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  placed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_grid_unique ON rooms (grid_x, grid_y) WHERE grid_x IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS rooms_owner_unique ON rooms (owner_id);

CREATE TABLE IF NOT EXISTS room_versions (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  version integer NOT NULL,
  status text NOT NULL,
  source text NOT NULL,
  art_kind text NOT NULL,
  art_svg text,
  art_png bytea,
  mainframe jsonb NOT NULL,
  profile jsonb NOT NULL,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text
);
CREATE INDEX IF NOT EXISTS room_versions_room ON room_versions (room_id, version);
CREATE INDEX IF NOT EXISTS room_versions_status ON room_versions (status);

CREATE TABLE IF NOT EXISTS votes (
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value smallint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY,
  type text NOT NULL,
  room_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: "0002_core_art_lod",
    sql: `
ALTER TABLE room_versions ADD COLUMN IF NOT EXISTS art_hash text;
CREATE TABLE IF NOT EXISTS art_thumbs (
  version_id text NOT NULL REFERENCES room_versions(id) ON DELETE CASCADE,
  width integer NOT NULL,
  art_hash text NOT NULL,
  png bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version_id, width)
);
`,
  },
  {
    // Lane D2 — business layer: simulated plans, plot requests, owner analytics, lead capture.
    id: "0401_d_business",
    sql: `
CREATE TABLE IF NOT EXISTS subscriptions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  started_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  simulated boolean NOT NULL DEFAULT true,
  custom_domain text
);
CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions (user_id, status);

CREATE TABLE IF NOT EXISTS plot_requests (
  room_id text PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_id text,
  x integer NOT NULL,
  y integer NOT NULL,
  size integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id bigserial PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  kind text NOT NULL,
  client_hash text,
  ref text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analytics_events_room_time ON analytics_events (room_id, is_demo, created_at);

CREATE TABLE IF NOT EXISTS leads (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new',
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_room ON leads (room_id, is_demo, created_at);
`,
  },
  {
    // Lane A4 — Brand Import proposals (so agents can reference an import by id instead of
    // carrying a 150 KB logo through their context). Never applied automatically.
    id: "0501_a_brand_imports",
    sql: `
CREATE TABLE IF NOT EXISTS brand_imports (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS brand_imports_user ON brand_imports (user_id, created_at);
`,
  },
];

/** Lanes A–E append to CORE above; lanes F–J use their own file in ./lane-migrations/. */
export const MIGRATIONS: Migration[] = [...CORE, ...launches, ...discovery, ...community, ...share, ...game, ...city, ...showcase, ...connect, ...space, ...demo, ...live, ...season, ...agents];
