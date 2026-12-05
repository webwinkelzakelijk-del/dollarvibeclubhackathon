import { authed } from "@/features/connect/server/http";
import { typing } from "@/features/connect/server/dm";

export const dynamic = "force-dynamic";

/** POST — ephemeral typing indicator, delivered via the private ping channel. Nothing is stored. */
export const POST = authed<{ id: string }>(async ({ user, params }) => {
  await typing(user, params.id);
  return { ok: true };
});
