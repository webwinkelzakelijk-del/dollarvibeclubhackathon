import { z } from "zod";
import { HttpError } from "@/lib/auth";
import { runBrandImport } from "@/lib/brand-import/service";
import { readJson, withApiUser } from "@/lib/mcp/rest";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/v1/brand-import { url } — Bearer (API key or OAuth token).
 * Same as the import_brand MCP tool: returns a proposed { importId, profile, brand, building, kit }.
 * Pass importId to POST /api/v1/drafts { kit?, profile, importId } to reuse the logo and colours.
 */
export async function POST(req: Request) {
  return withApiUser(req, async (user) => {
    const body = await readJson(req);
    const parsed = z.object({ url: z.string().min(3).max(2000) }).safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'Send {"url": "yourbusiness.com"}');
    return Response.json(await runBrandImport(user, parsed.data.url), { headers: { "Cache-Control": "no-store" } });
  });
}

export { OPTIONS } from "@/lib/mcp/rest";
