import type { Migration } from "../migrations";

/**
 * Append-only migrations for Lane M - connect: friend requests, direct messages, collaborators,
 * private groups, who is online, inbox. Ids start with "connect-". Mirrored in src/db/schema-connect.ts.
 */
export const migrations: Migration[] = [
  {
    id: "connect-0001_core",
    sql: `
-- Server secret for the opaque per-user ping token (HMAC). Lives in Postgres so every instance agrees.
CREATE TABLE IF NOT EXISTS connect_secret (
  id smallint PRIMARY KEY,
  secret text NOT NULL
);
INSERT INTO connect_secret (id, secret)
VALUES (1, md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text))
ON CONFLICT (id) DO NOTHING;

-- One row per unordered pair (user_lo < user_hi).
CREATE TABLE IF NOT EXISTS connect_friendships (
  user_lo text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_hi text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  PRIMARY KEY (user_lo, user_hi)
);
CREATE INDEX IF NOT EXISTS connect_friendships_hi ON connect_friendships (user_hi);
CREATE INDEX IF NOT EXISTS connect_friendships_req ON connect_friendships (requester_id, created_at DESC);

CREATE TABLE IF NOT EXISTS connect_blocks (
  blocker_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS connect_blocks_blocked ON connect_blocks (blocked_id);

-- 1:1 conversations (user_lo < user_hi). room_id = the room the first message was sent from ("Message the owner").
CREATE TABLE IF NOT EXISTS connect_conversations (
  id text PRIMARY KEY,
  user_lo text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_hi text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id text REFERENCES rooms(id) ON DELETE SET NULL,
  created_by text NOT NULL,
  lo_read_at timestamptz,
  hi_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_lo, user_hi)
);
CREATE INDEX IF NOT EXISTS connect_conversations_hi ON connect_conversations (user_hi, last_message_at DESC);
CREATE INDEX IF NOT EXISTS connect_conversations_lo ON connect_conversations (user_lo, last_message_at DESC);

CREATE TABLE IF NOT EXISTS connect_messages (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES connect_conversations(id) ON DELETE CASCADE,
  sender_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  via text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS connect_messages_conv ON connect_messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS connect_messages_sender ON connect_messages (sender_id, created_at DESC);

-- Room collaborators ("Team"). Ownership and draft permissions stay in the shared core.
CREATE TABLE IF NOT EXISTS connect_room_team (
  room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'Teammate',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS connect_room_team_user ON connect_room_team (user_id, status);
CREATE INDEX IF NOT EXISTS connect_room_team_inviter ON connect_room_team (invited_by, created_at DESC);

CREATE TABLE IF NOT EXISTS connect_groups (
  id text PRIMARY KEY,
  name text NOT NULL,
  about text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pinned jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS connect_groups_owner ON connect_groups (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS connect_group_members (
  group_id text NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  status text NOT NULL DEFAULT 'invited',
  invited_by text,
  last_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS connect_group_members_user ON connect_group_members (user_id, status);

CREATE TABLE IF NOT EXISTS connect_group_messages (
  id text PRIMARY KEY,
  group_id text NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
  sender_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  via text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS connect_group_messages_group ON connect_group_messages (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS connect_group_messages_sender ON connect_group_messages (sender_id, created_at DESC);

-- Signed-in heartbeats for "People here now" (one row per member, overwritten).
CREATE TABLE IF NOT EXISTS connect_presence (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  room_slug text
);
CREATE INDEX IF NOT EXISTS connect_presence_seen ON connect_presence (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS connect_settings (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hide_online boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
