import { authed } from "@/features/connect/server/http";
import { sendGroupMessage } from "@/features/connect/server/groups";

export const dynamic = "force-dynamic";

/** POST {text} — post in the group chat (active members only; rate limited). */
export const POST = authed<{ id: string }>(async ({ user, params, body }) => ({ message: await sendGroupMessage(user, params.id, body.text) }));
