import type { Migration } from "../migrations";

/** Append-only migrations for F-2 seasons (site-wide settings such as the active season). Ids start with "season-". */
export const migrations: Migration[] = [
  {
    id: "season-0001_site_settings",
    sql: `
CREATE TABLE IF NOT EXISTS site_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
