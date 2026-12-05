import { authed } from "@/features/connect/server/http";
import { setBlocked } from "@/features/connect/server/friends";

export const dynamic = "force-dynamic";

/** POST {username, blocked: boolean} — block / unblock a member (blocking also ends the connection). */
export const POST = authed(async ({ user, body }) => {
  await setBlocked(user, body.username, body.blocked !== false);
  return { ok: true, blocked: body.blocked !== false };
});
