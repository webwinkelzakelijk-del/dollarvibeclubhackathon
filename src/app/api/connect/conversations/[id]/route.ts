import { authed } from "@/features/connect/server/http";
import { getConversation, sendInConversation } from "@/features/connect/server/dm";

export const dynamic = "force-dynamic";

/** GET ?before=<iso> — messages (participants only). */
export const GET = authed<{ id: string }>(async ({ user, params, url }) => getConversation(user, params.id, url.searchParams.get("before") ?? undefined));

/** POST {text} — reply in this conversation. */
export const POST = authed<{ id: string }>(async ({ user, params, body }) => ({ message: await sendInConversation(user, params.id, body.text) }));
