import { z } from "zod";
import { broadcast } from "@/lib/events";
import { errorResponse } from "@/lib/auth";
import { clientKey, limit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const PingSchema = z.object({ clientId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/) });

/**
 * POST /api/presence {clientId} — heartbeat for the world's "N active" counter.
 * Ephemeral broadcast (not persisted): every open map counts distinct clientIds seen in the last 30s.
 * Works across instances (LISTEN/NOTIFY fan-out) and survives scale-to-zero.
 */
export async function POST(req: Request) {
  try {
    const { clientId } = PingSchema.parse(await req.json().catch(() => ({})));
    // SECURITY (lane S): unauthenticated fan-out to every viewer; cap per tab and per client.
    const ip = clientKey(req);
    limit(`presence:${ip}:${clientId}`, 20, 60_000);
    limit(`presence:${ip}`, 600, 60_000);
    await broadcast("presence.ping", { clientId });
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
