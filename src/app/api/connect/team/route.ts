import { HttpError } from "@/lib/auth";
import { authed } from "@/features/connect/server/http";
import { inviteTeammate, removeTeammate, respondTeam } from "@/features/connect/server/team";

export const dynamic = "force-dynamic";

/**
 * POST {action:"invite", username, role?}   owner invites a member to their room's team
 *      {action:"accept"|"decline", roomSlug} invitee answers (decline also = leave the team)
 *      {action:"remove", username}           owner removes a teammate / withdraws an invite
 */
export const POST = authed(async ({ user, body }) => {
  switch (body.action) {
    case "invite":
      return inviteTeammate(user, body.username, body.role);
    case "accept":
    case "decline":
      await respondTeam(user, body.roomSlug, body.action === "accept");
      return { ok: true };
    case "remove":
      await removeTeammate(user, body.username);
      return { ok: true };
    default:
      throw new HttpError(400, "Unknown action");
  }
});
