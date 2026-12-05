import { authed } from "@/features/connect/server/http";
import { sendToUser } from "@/features/connect/server/dm";

export const dynamic = "force-dynamic";

/**
 * POST {to: username, text} or {roomSlug, text} ("Message the owner") — starts or continues a 1:1 conversation.
 * New conversations are only allowed with connections or room owners; rate limited.
 */
export const POST = authed(async ({ user, body }) => sendToUser(user, { to: body.to, roomSlug: body.roomSlug, text: body.text }));
