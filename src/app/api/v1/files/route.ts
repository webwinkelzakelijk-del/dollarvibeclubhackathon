import { withApiUser } from "@/lib/mcp/rest";
import { fileLimitsFor, listFiles } from "@/features/agents/server/files";
import { handleUpload } from "@/features/agents/server/http";

export const dynamic = "force-dynamic";

/** GET /api/v1/files — your downloadable files with download counts + plan limits. */
export async function GET(req: Request) {
  return withApiUser(req, async (user, origin) => Response.json({ files: await listFiles(user, origin), limits: await fileLimitsFor(user) }));
}

/**
 * POST /api/v1/files — upload a downloadable file (multipart `file` + optional `title`, `description`,
 * or JSON { filename, contentBase64, title?, description? }). Type sniffed from the bytes; allowlisted.
 * Then PUT /api/v1/downloads and POST /api/v1/profile/save to put it on the profile (reviewed).
 */
export async function POST(req: Request) {
  return withApiUser(req, async (user, origin) => Response.json({ file: await handleUpload(req, user, origin) }, { status: 201 }));
}

export { OPTIONS } from "@/lib/mcp/rest";
