import { open } from "@/features/connect/server/http";
import { summary } from "@/features/connect/server/inbox";

export const dynamic = "force-dynamic";

/** GET — badge counts + the viewer's private ping token ({signedIn:false} for guests). */
export const GET = open(async ({ user }) => summary(user));
