import { errorResponse, getCurrentUser } from "@/lib/auth";
import { createShare, liveState, resolveWatch, revokeShares } from "@/features/agents/server/live";
import { withSession } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** GET /api/agents/live[?token=|?owner=] — live build state (latest draft, extras counts, last steps). Owner, admin or share-link holder. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token");
    const { owner, via } = await resolveWatch(await getCurrentUser(), { token, owner: url.searchParams.get("owner") });
    const artBase = (vid: string) => (via === "share" ? `/api/agents/live/art?token=${encodeURIComponent(token!)}&v=${vid}` : `/api/art/${vid}`);
    const state = await liveState(owner, artBase);
    if (via === "share") state.share = null;
    return Response.json({ ...state, via }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/agents/live — mint a 24 h share link (owner session). */
export async function POST(req: Request) {
  return withSession(req, async (user, origin) => {
    const s = await createShare(user);
    return Response.json({ url: `${origin}/watch-build/${s.token}`, expiresAt: s.expiresAt }, { status: 201 });
  });
}

/** DELETE /api/agents/live — stop sharing (revokes every share link). */
export async function DELETE(req: Request) {
  return withSession(req, async (user) => {
    await revokeShares(user);
    return Response.json({ ok: true });
  });
}
