import { z } from "zod";
import { createApiKey, errorResponse, requireUser } from "@/lib/auth";
import { loadApiKeys } from "@/components/dashboard/data";

export const dynamic = "force-dynamic";

/** GET /api/keys — the signed-in member's active API keys (prefix + last used; never the secret). */
export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ keys: await loadApiKeys(user) });
  } catch (e) {
    return errorResponse(e);
  }
}

const CreateSchema = z.object({ name: z.string().trim().min(1).max(60).default("My agent") });

/** POST /api/keys { name } — creates a key. The plaintext `key` is returned ONCE. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const raw = await req.json().catch(() => ({}));
    const { name } = CreateSchema.parse(raw ?? {});
    const { id, key } = await createApiKey(user.id, name);
    const keys = await loadApiKeys(user);
    return Response.json({ id, key, keys }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
