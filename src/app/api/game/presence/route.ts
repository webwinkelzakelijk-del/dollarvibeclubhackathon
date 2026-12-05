import { z } from "zod";
import { broadcast } from "@/lib/events";
import { clientKey, limit } from "@/lib/rate-limit";
import { errorResponse, getCurrentUser, SESSION_COOKIE } from "@/lib/auth";
import { REACTIONS, guestName, STYLES, TONES } from "@/features/game/looks";

export const dynamic = "force-dynamic";

const Body = z.object({
  clientId: z.string().regex(/^[a-zA-Z0-9_-]{6,40}$/),
  look: z.object({ tone: z.number().int().min(0).max(TONES.length - 1), style: z.enum(STYLES) }),
  x: z.number().min(-200).max(200),
  y: z.number().min(-200).max(200),
  facing: z.object({ left: z.boolean(), back: z.boolean() }).optional(),
  moving: z.boolean().optional(),
  emote: z.object({ id: z.enum(REACTIONS), at: z.number() }).nullable().optional(),
  hello: z.boolean().optional(),
  leave: z.boolean().optional(),
});

/** Display names for signed-in visitors (short per-instance cache: positions arrive ~4/s). */
const nameCache = new Map<string, { name: string; userId: string; until: number }>();

/**
 * POST /api/game/presence — ephemeral avatar position/emote, fanned out as `game.avatar`.
 * Nothing is stored: clients drop avatars that are silent for 30s.
 */
export async function POST(req: Request) {
  try {
    const p = Body.parse(await req.json());
    // SECURITY (lane S): unauthenticated fan-out to every viewer. Clients send ~4/s while moving.
    const ip = clientKey(req);
    limit(`avatar:${ip}:${p.clientId}`, 480, 60_000);
    limit(`avatar:${ip}`, 3000, 60_000);
    let name = guestName(p.clientId);
    let userId: string | null = null;
    const cookie = req.headers.get("cookie") ?? "";
    const token = new RegExp(`(?:^|;\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookie)?.[1];
    if (token) {
      const hit = nameCache.get(token);
      if (hit && hit.until > Date.now()) {
        name = hit.name;
        userId = hit.userId;
      } else {
        const u = await getCurrentUser();
        if (u) {
          name = u.displayName.slice(0, 40);
          userId = u.id;
          if (nameCache.size > 2000) nameCache.clear();
          nameCache.set(token, { name, userId, until: Date.now() + 60_000 });
        }
      }
    }
    await broadcast("game.avatar", { ...p, name, userId, ts: Date.now() });
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
