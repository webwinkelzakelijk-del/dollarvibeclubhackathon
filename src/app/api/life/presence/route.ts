import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { clientKey, limit } from "@/lib/rate-limit";
import { beat } from "@/features/holo/life/server";

export const dynamic = "force-dynamic";

const Slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const BeatSchema = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  room: Slug.nullable(),
  prev: Slug.nullable().optional(),
});

/**
 * POST /api/life/presence {clientId, room, prev?} — F-1: an anonymous visitor is inside `room` (a building's room
 * view on the city map), or left (room null). Ephemeral broadcast (`life.presence`), never persisted.
 */
export async function POST(req: Request) {
  try {
    const b = BeatSchema.parse(await req.json().catch(() => ({})));
    // unauthenticated fan-out to every viewer: cap per tab and per IP (same budget as /api/presence)
    const ip = clientKey(req);
    limit(`life:${ip}:${b.clientId}`, 20, 60_000);
    limit(`life:${ip}`, 600, 60_000);
    await beat(b.clientId, b.room, b.prev ?? null);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
