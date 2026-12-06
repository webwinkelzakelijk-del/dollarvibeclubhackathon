import type { Migration } from "../migrations";

/**
 * Append-only migrations for: F-4 agents-live (live build log, share links, owner extras working copy,
 * downloadable files). Ids must start with "agents-". Mirror tables in src/db/schema-agents.ts.
 */
export const migrations: Migration[] = [
  {
    id: "agents-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS agent_build_steps (
  id bigserial PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source text NOT NULL,
  tool text NOT NULL,
  kind text NOT NULL,
  ok boolean NOT NULL DEFAULT true,
  summary text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_build_steps_owner ON agent_build_steps (owner_id, id);

CREATE TABLE IF NOT EXISTS agent_live_shares (
  token_hash text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS agent_live_shares_owner ON agent_live_shares (owner_id);

CREATE TABLE IF NOT EXISTS owner_extras_working (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  links jsonb,
  hours jsonb,
  downloads jsonb,
  base_version_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS owner_files (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename text NOT NULL,
  kind text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL,
  sha256 text NOT NULL,
  bytes bytea NOT NULL,
  title text NOT NULL,
  description text,
  downloads integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_files_owner ON owner_files (owner_id, created_at);
`,
  },
];
