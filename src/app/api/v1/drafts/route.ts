import { HttpError } from "@/lib/auth";
import { summarizeVersion } from "@/lib/mcp/agent-service";
import { decodeApiPng, readJson, withApiUser } from "@/lib/mcp/rest";
import { createDraft, listVersionsForOwner } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** GET /api/v1/drafts — every version of your room, newest first. */
export async function GET(req: Request) {
  return withApiUser(req, async (user, origin) => {
    const versions = await listVersionsForOwner(user.id);
    return Response.json({ drafts: versions.map((v) => summarizeVersion(v, origin)) });
  });
}

/**
 * POST /api/v1/drafts — create a private draft.
 *   { profile, mainframe, svg }        SVG on the 512x512 template
 *   { profile, mainframe, pngBase64 }  transparent 512x512 PNG
 */
export async function POST(req: Request) {
  return withApiUser(req, async (user, origin) => {
    const body = await readJson(req);
    let art: { kind: "svg"; svg: string } | { kind: "png"; png: Buffer };
    if (typeof body.svg === "string" && body.svg.trim()) art = { kind: "svg", svg: body.svg };
    else if (typeof body.pngBase64 === "string" && body.pngBase64.trim()) art = { kind: "png", png: decodeApiPng(body.pngBase64) };
    else throw new HttpError(400, "Send the room art as \"svg\" (string) or \"pngBase64\" (transparent 512x512 PNG). See GET /api/v1/template.");
    const { room, version } = await createDraft(user, { source: "api", profile: body.profile, mainframe: body.mainframe, art });
    return Response.json(
      {
        draft: summarizeVersion(version, origin),
        room: { slug: room.slug },
        next: `Preview it at GET /api/v1/drafts/${version.id}/preview.png, then POST /api/v1/drafts/${version.id}/submit when the owner is happy.`,
      },
      { status: 201 },
    );
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
