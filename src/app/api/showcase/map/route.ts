import { mapShowcase } from "@/features/showcase/server/service";
import { handle } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public, tiny: availability pills + audio-intro speakers for the whole map in one request. */
export function GET() {
  return handle(async () => Response.json(await mapShowcase(), { headers: { "Cache-Control": "public, max-age=15, stale-while-revalidate=60" } }));
}
