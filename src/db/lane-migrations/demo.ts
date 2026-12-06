import type { Migration } from "../migrations";

/** Append-only migrations for the demo lane (C-9): demo settings (e.g. hide the fictional demo brands). Ids start with "demo-". */
export const migrations: Migration[] = [
  {
    id: "demo-0001_settings",
    sql: `
CREATE TABLE IF NOT EXISTS demo_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
