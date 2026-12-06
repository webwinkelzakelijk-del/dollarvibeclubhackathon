import { spaceErrorResponse, spaceUser } from "@/features/space/server/space";
import { applyPreset, catalogPayload, getRoomState, mutateRoomSpec, putRoomSpec, saveRoomDraft } from "@/features/holo/custom/server";
import { HttpError } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * R-2 — the walk-in BRAND SPACE spec (profile.space.room) for the authenticated owner.
 * Session cookie (web editor) or `Authorization: Bearer vt_live_...` (agents).
 *   GET                          -> { spec, customised, unsavedChanges, status, brand, catalog }
 *   PUT  { spec, save?, submit? } -> replace the working spec (validated); save:true also creates a private draft
 *                                    for admin review (submit:true submits it). Visitors keep the approved version.
 *   POST { action: "preset", preset }   -> replace with a preset in your brand's colours
 *   POST { action: "save", submit? }    -> save the working copy as a draft (same as PUT save:true)
 *   POST { action: "reset" }            -> back to the seed / category default
 */
const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  try {
    const user = await spaceUser(req);
    const url = new URL(req.url);
    const state = await getRoomState(user);
    return Response.json({ ...state, catalog: catalogPayload({ category: url.searchParams.get("category") ?? undefined, q: url.searchParams.get("q") ?? undefined }), docs: "/api/space/room (GET/PUT/POST), MCP: get_brand_space, set_brand_space, add_room_item, update_room_item, remove_room_item, apply_room_preset" }, { headers: NO_STORE });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await spaceUser(req);
    const body = (await req.json().catch(() => null)) as { spec?: unknown; save?: boolean; submit?: boolean } | null;
    if (!body || typeof body !== "object" || body.spec === undefined) return Response.json({ error: "JSON body { spec } required (see GET /api/space/room)" }, { status: 400 });
    const spec = await putRoomSpec(user, body.spec);
    const draft = body.save || body.submit ? await saveRoomDraft(user, { submit: body.submit === true }) : null;
    return Response.json({ spec, draft }, { headers: NO_STORE });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await spaceUser(req);
    const body = (await req.json().catch(() => null)) as { action?: string; preset?: string; submit?: boolean } | null;
    switch (body?.action) {
      case "preset": {
        const spec = await mutateRoomSpec(user, (s, ctx) => applyPreset(s, String(body.preset ?? ""), ctx));
        return Response.json({ spec }, { headers: NO_STORE });
      }
      case "save":
        return Response.json({ draft: await saveRoomDraft(user, { submit: body.submit === true }) }, { headers: NO_STORE });
      case "reset": {
        const { mutateWorking } = await import("@/features/space/server/space");
        await mutateWorking(user, (s) => void delete s.room);
        return Response.json(await getRoomState(user), { headers: NO_STORE });
      }
      default:
        throw new HttpError(400, 'Unknown action — use "preset", "save" or "reset".');
    }
  } catch (e) {
    return spaceErrorResponse(e);
  }
}
