import { authed } from "@/features/connect/server/http";
import { markRead } from "@/features/connect/server/dm";

export const dynamic = "force-dynamic";

/** POST — read receipt (the other participant's client is pinged to update "Seen"). */
export const POST = authed<{ id: string }>(async ({ user, params }) => {
  await markRead(user, params.id);
  return { ok: true };
});
