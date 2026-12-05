import { HttpError } from "@/lib/auth";
import { authed } from "@/features/connect/server/http";
import { getGroup, inviteToGroup, leaveGroup, markGroupRead, respondGroup, togglePin, updateGroup } from "@/features/connect/server/groups";

export const dynamic = "force-dynamic";

/** GET ?before=<iso> — group detail + messages (active members only). */
export const GET = authed<{ id: string }>(async ({ user, params, url }) => getGroup(user, params.id, url.searchParams.get("before") ?? undefined));

/** POST {action: invite|accept|decline|leave|update|pin|unpin|read, ...} */
export const POST = authed<{ id: string }>(async ({ user, params, body }) => {
  switch (body.action) {
    case "invite":
      return { invited: await inviteToGroup(user, params.id, body.username) };
    case "accept":
    case "decline":
      await respondGroup(user, params.id, body.action === "accept");
      return { ok: true };
    case "leave":
      await leaveGroup(user, params.id);
      return { ok: true };
    case "update":
      await updateGroup(user, params.id, { name: body.name, about: body.about, pinned: body.pinned });
      return { ok: true };
    case "pin":
    case "unpin":
      return { pinned: await togglePin(user, params.id, body.slug, body.action === "pin") };
    case "read":
      await markGroupRead(user, params.id);
      return { ok: true };
    default:
      throw new HttpError(400, "Unknown action");
  }
});
