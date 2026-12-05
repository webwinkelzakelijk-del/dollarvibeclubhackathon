import { projectEmbed } from "@/features/showcase/server/service";
import { originOf } from "@/features/showcase/server/rooms";
import { handle, noStore } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: can the demo be played inside the room (X-Frame-Options / CSP frame-ancestors checked server-side, SSRF-safe)? */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params;
    return Response.json(await projectEmbed(id, originOf(req)), { headers: noStore });
  });
}
