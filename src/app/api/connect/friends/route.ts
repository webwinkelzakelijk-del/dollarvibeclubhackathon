import { HttpError } from "@/lib/auth";
import { authed } from "@/features/connect/server/http";
import { friendAction, type FriendAction } from "@/features/connect/server/friends";

export const dynamic = "force-dynamic";

const ACTIONS = new Set<FriendAction>(["request", "accept", "decline", "cancel", "remove"]);

/** POST {action: request|accept|decline|cancel|remove, username} -> {state} */
export const POST = authed(async ({ user, body }) => {
  const action = body.action as FriendAction;
  if (!ACTIONS.has(action)) throw new HttpError(400, "Unknown action");
  return { state: await friendAction(user, action, body.username) };
});
