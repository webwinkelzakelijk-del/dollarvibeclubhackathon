import { getOwnDraft } from "@/lib/mcp/agent-service";
import { withApiUser } from "@/lib/mcp/rest";
import { renderRoomPreview } from "@/lib/render-preview";

export const dynamic = "force-dynamic";

/** GET /api/v1/drafts/:id/preview.png — the draft composited on the world canvas. Checks in X-Room-Checks. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApiUser(req, async (user) => {
    const { version } = await getOwnDraft(user, id);
    const art = version.artKind === "png" && version.artPng ? { kind: "png" as const, png: version.artPng } : { kind: "svg" as const, svg: version.artSvg ?? "" };
    const pv = await renderRoomPreview({ art, mainframe: version.mainframe, label: `${version.status.replace("_", " ").toUpperCase()} · v${version.version}`, title: version.profile.name, brand: version.profile.brand?.primary });
    return new Response(new Uint8Array(pv.png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
        "X-Room-Checks": encodeURIComponent(JSON.stringify(pv.warnings)),
      },
    });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
