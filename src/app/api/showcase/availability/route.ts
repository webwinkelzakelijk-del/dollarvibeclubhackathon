import { availabilityIndex, clearAvailability, setAvailability } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";

export const dynamic = "force-dynamic";

/**
 * Public, search-friendly (Lane H can filter on it): { rooms: { [slug]: { status, label, bookedUntil, services, rate, bookingUrl, responseTime } } }.
 * Optional ?status=available|booked|hiring filters.
 */
export function GET(req: Request) {
  return handle(async () => {
    const want = new URL(req.url).searchParams.get("status");
    const all = await availabilityIndex();
    const rooms = want ? Object.fromEntries(Object.entries(all).filter(([, a]) => a.status === want)) : all;
    return Response.json({ rooms, count: Object.keys(rooms).length }, { headers: { "Cache-Control": "public, max-age=15, stale-while-revalidate=60" } });
  });
}

/** Owner: set availability {status, bookedUntil?, services?, rate?, bookingUrl?, responseTime?}. */
export function PUT(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req);
    return Response.json({ availability: await setAvailability(await requireActor(req), body, roomParam(req, body)) });
  });
}

export function DELETE(req: Request) {
  return handle(async () => {
    await clearAvailability(await requireActor(req), roomParam(req));
    return Response.json({ ok: true });
  });
}
