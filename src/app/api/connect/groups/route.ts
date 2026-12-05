import { authed } from "@/features/connect/server/http";
import { createGroup, listGroups } from "@/features/connect/server/groups";

export const dynamic = "force-dynamic";

/** GET — my groups + pending group invites. */
export const GET = authed(async ({ user }) => listGroups(user));

/** POST {name, about?, invite?: username[], pinned?: roomSlug[]} — create a private group. */
export const POST = authed(async ({ user, body }) => createGroup(user, { name: body.name, about: body.about, invite: body.invite, pinned: body.pinned }));
