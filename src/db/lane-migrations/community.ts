import type { Migration } from "../migrations";

/** Append-only migrations for: Lane J - guestbook, coin donations + supporter wall, visitor poll, live room chat. Ids must start with "community-". Mirror tables in src/db/schema-community.ts. */
export const migrations: Migration[] = [
  {
    id: "community-0001_core",
    sql: `
CREATE TABLE IF NOT EXISTS community_guestbook (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  client_id text,
  ip_hash text,
  name text NOT NULL,
  message text NOT NULL,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_guestbook_room ON community_guestbook (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS community_guestbook_ip ON community_guestbook (ip_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS community_wallets (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS community_ledger (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  kind text NOT NULL,
  room_id text,
  ref_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_ledger_user ON community_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_donations (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  donor_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  note text,
  thank_you text,
  thanked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_donations_room ON community_donations (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS community_donations_donor ON community_donations (donor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_notifications_user ON community_notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_goals (
  id text PRIMARY KEY,
  title text NOT NULL,
  target integer NOT NULL CHECK (target > 0),
  raised integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reached_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS community_goals_one_active ON community_goals (status) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS community_goal_contributions (
  id text PRIMARY KEY,
  goal_id text NOT NULL REFERENCES community_goals(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_goal_contrib_goal ON community_goal_contributions (goal_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_polls (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  question text NOT NULL,
  options jsonb NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS community_polls_room ON community_polls (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_poll_votes (
  poll_id text NOT NULL REFERENCES community_polls(id) ON DELETE CASCADE,
  voter_key text NOT NULL,
  option_idx integer NOT NULL,
  user_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, voter_key)
);

CREATE TABLE IF NOT EXISTS community_chat_messages (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id text,
  name text NOT NULL,
  text text NOT NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS community_chat_room ON community_chat_messages (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS community_chat_user ON community_chat_messages (user_id, created_at DESC);

INSERT INTO community_goals (id, title, target, status)
VALUES ('goal_fountain', 'Light up the Tribe Center fountain', 1000, 'active')
ON CONFLICT (id) DO NOTHING;
`,
  },
];
