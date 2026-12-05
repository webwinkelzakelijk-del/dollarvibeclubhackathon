import type { Migration } from "../migrations";

/** Append-only migrations for: Lane F - game layer: avatars, walking visitors, day/night, Tribe Passport, minimap. Ids must start with "game-". Mirror tables in src/db/schema-game.ts. */
export const migrations: Migration[] = [
  {
    id: "game-0001_passport",
    sql: `
CREATE TABLE IF NOT EXISTS game_passport_stamps (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_slug text NOT NULL,
  stamped_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, room_slug)
);
`,
  },
];
