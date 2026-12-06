import { removeFile, updateFileMeta } from "@/features/agents/server/files";
import { forgetDownload } from "@/features/agents/server/extras";
import { withSession } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: P) {
  const { id } = await params;
  return withSession(req, async (user, origin) => {
    const b = (await req.json().catch(() => ({}))) as { title?: unknown; description?: unknown };
    return Response.json({ file: await updateFileMeta(user, id, { title: typeof b.title === "string" ? b.title : undefined, description: b.description === null ? null : typeof b.description === "string" ? b.description : undefined }, origin) });
  });
}

export async function DELETE(req: Request, { params }: P) {
  const { id } = await params;
  return withSession(req, async (user) => {
    await removeFile(user, id);
    await forgetDownload(user, id);
    return Response.json({ removed: id });
  });
}
