import { open } from "@/features/connect/server/http";
import { roomTeam } from "@/features/connect/server/team";

export const dynamic = "force-dynamic";

/** GET — public team of a live room (display names + handles only) + the viewer's relation to the owner. */
export const GET = open<{ slug: string }>(async ({ user, params }) => roomTeam(params.slug, user));
