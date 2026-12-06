import { readJson, withApiUser } from "@/lib/mcp/rest";
import { removeFile, updateFileMeta } from "@/features/agents/server/files";
import { forgetDownload } from "@/features/agents/server/extras";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

/** PATCH /api/v1/files/:id — { title?, description? } */
export async function PATCH(req: Request, { params }: P) {
  const { id } = await params;
  return withApiUser(req, async (user, origin) => {
    const b = await readJson(req);
    return Response.json({ file: await updateFileMeta(user, id, { title: typeof b.title === "string" ? b.title : undefined, description: b.description === null ? null : typeof b.description === "string" ? b.description : undefined }, origin) });
  });
}

/** DELETE /api/v1/files/:id — removes it immediately (also from the live profile). */
export async function DELETE(req: Request, { params }: P) {
  const { id } = await params;
  return withApiUser(req, async (user) => {
    await removeFile(user, id);
    await forgetDownload(user, id);
    return Response.json({ removed: id });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
