/**
 * DEV/TEST ONLY: mark a user's agent as connected in the local PGlite DB (stop `next dev` first).
 *   npx tsx scripts/dev-mark-connected.ts tommy
 */
import { PGlite } from "@electric-sql/pglite";
(async () => {
  const username = process.argv[2] ?? "tommy";
  const db = new PGlite(process.env.PGLITE_DIR ?? ".data/pglite");
  const r = await db.query("UPDATE users SET agent_connected_at = now() WHERE username = $1 RETURNING username, membership_paid_at, agent_connected_at", [username]);
  console.log(r.rows);
  await db.close();
})();
