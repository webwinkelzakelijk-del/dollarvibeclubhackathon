import "server-only";
import { EventEmitter } from "node:events";
import { drizzle as drizzlePg, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { MIGRATIONS } from "./migrations";

/**
 * DB access:
 *  - DATABASE_URL set  -> real Postgres (production on breezedeploy).
 *  - DATABASE_URL unset -> embedded PGlite stored in ./.data/pglite (local dev, per worktree).
 *
 * Always `const db = await getDb()` — the first call runs pending migrations and seeds.
 */
export type DB = PostgresJsDatabase<typeof schema>;

export type Notifier = { notify: (json: string) => Promise<void> };

type Holder = { promise?: Promise<{ db: DB; notifier: Notifier }> };
const g = globalThis as unknown as { __vtDb?: Holder; __vtBus?: EventEmitter };
const holder: Holder = (g.__vtDb ??= {});
const CHANNEL = "vt_world";

function localBus(): EventEmitter {
  return (g.__vtBus ??= new EventEmitter().setMaxListeners(5000));
}

async function init(): Promise<{ db: DB; notifier: Notifier }> {
  const url = process.env.DATABASE_URL;
  let exec: (sql: string) => Promise<unknown>;
  let query: (sql: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  let db: DB;
  let notifier: Notifier;
  const relay = (payload: string) => {
    try {
      localBus().emit("event", JSON.parse(payload));
    } catch {}
  };

  if (url) {
    const postgres = (await import("postgres")).default;
    const client = postgres(url, { max: 6, prepare: false, idle_timeout: 30 });
    exec = (s) => client.unsafe(s);
    query = async (s, p) => ({ rows: (await client.unsafe(s, p as never[])) as unknown as Record<string, unknown>[] });
    db = drizzlePg(client, { schema });
    await client.listen(CHANNEL, relay);
    notifier = { notify: async (json) => void (await client.notify(CHANNEL, json)) };
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const fs = await import("node:fs");
    const dir = process.env.PGLITE_DIR ?? ".data/pglite";
    fs.mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    await client.waitReady;
    exec = (s) => client.exec(s);
    query = async (s, p) => ({ rows: (await client.query(s, p)).rows as Record<string, unknown>[] });
    db = drizzlePglite(client, { schema }) as unknown as DB;
    // PGlite is single-process: relay locally.
    notifier = { notify: async (json) => relay(json) };
  }

  await exec(`CREATE TABLE IF NOT EXISTS _migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await query(`SELECT id FROM _migrations`, [])).rows.map((r) => String(r.id)));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await exec(m.sql);
    await query(`INSERT INTO _migrations (id) VALUES ($1)`, [m.id]);
    console.log(`[db] applied migration ${m.id}`);
  }
  const { seedIfEmpty } = await import("./seed");
  await seedIfEmpty(db);
  return { db, notifier };
}

function boot() {
  holder.promise ??= init().catch((e) => {
    holder.promise = undefined;
    throw e;
  });
  return holder.promise;
}

export async function getDb(): Promise<DB> {
  return (await boot()).db;
}

export async function getNotifier(): Promise<Notifier> {
  return (await boot()).notifier;
}

export { schema };
