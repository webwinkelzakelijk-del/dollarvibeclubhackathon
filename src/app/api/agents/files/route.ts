import { handleUpload, withSession } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** Dashboard upload (session): multipart `file` + title/description. */
export async function POST(req: Request) {
  return withSession(req, async (user, origin) => Response.json({ file: await handleUpload(req, user, origin) }, { status: 201 }));
}
