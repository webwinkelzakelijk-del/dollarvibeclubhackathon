import { ownerShowcase } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, noStore, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/** Owner: everything for /dashboard/showcase, incl. pending visitor testimonials. Admins: ?room=<slug>. */
export function GET(req: Request) {
  return handle(async () => Response.json(await ownerShowcase(await requireActor(req), roomParam(req)), { headers: noStore }));
}
