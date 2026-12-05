import { authed } from "@/features/connect/server/http";
import { getSettings, heartbeat, setHideOnline } from "@/features/connect/server/presence";

export const dynamic = "force-dynamic";

export const GET = authed(async ({ user }) => getSettings(user.id));

/** POST {hideOnline: boolean} — hide my online status from "People here now" and chat headers. */
export const POST = authed(async ({ user, body }) => {
  const hide = body.hideOnline === true;
  await setHideOnline(user.id, hide);
  if (hide) await heartbeat(user, null, true);
  return getSettings(user.id);
});
