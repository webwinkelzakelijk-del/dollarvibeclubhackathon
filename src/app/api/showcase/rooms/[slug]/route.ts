import { roomShowcase } from "@/features/showcase/server/service";
import { actor } from "@/features/showcase/server/rooms";
import { handle, noStore } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Public: a live room's showcase (projects, milestones, approved testimonials, availability, audio intro). */
export function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handle(async () => {
    const { slug } = await params;
    return Response.json(await roomShowcase(slug, await actor(req)), { headers: noStore });
  });
}
