import { authed } from "@/features/connect/server/http";
import { inbox } from "@/features/connect/server/inbox";

export const dynamic = "force-dynamic";

/** GET — the signed-in member's full inbox: conversations, requests, invites, groups, team activity. */
export const GET = authed(async ({ user }) => inbox(user));
