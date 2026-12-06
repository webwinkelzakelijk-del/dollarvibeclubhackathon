import { errorResponse, getCurrentUser, HttpError } from "@/lib/auth";
import { clientKey } from "@/lib/rate-limit";
import { cleanClientId, readJson } from "@/features/community/server/util";
import * as live from "@/features/live/server/core";

export const dynamic = "force-dynamic";

/**
 * R-3 live brand space — one small action router (all JSON). Sends are POSTs; delivery is /api/live/stream (SSE).
 *
 * GET  door?room=<slug>&clientId=          door state for the first room view (access, inside, canManage, pass)
 * GET  ring?id=&key=                        a guest's ring status (polling fallback to the stream)
 * GET  me                                   rooms I manage + pending rings (owner pop-up initial state)
 * GET  coowners?room=   GET blocks?room=    dashboard lists (owner / managers)
 * POST join {room, clientId, name?}         enter the space -> participant token (open room / admit pass / host)
 * POST leave|beat|pose|chat|typing|react|media|signal {token, ...}
 * POST ring {room, clientId, name?}         ring the bell -> {id, key}      POST unring {id, key}
 * POST answer {id, admit}                   LET IN / DECLINE (owner, co-owners, admins)
 * POST manage {room, action: access|kick|block|unblock|end|delchat, ...}
 * POST coowners {room, username, role} | {room, remove: userId}
 */
type Ctx = { params: Promise<{ action: string }> };

export async function GET(req: Request, { params }: Ctx) {
  try {
    const { action } = await params;
    const sp = new URL(req.url).searchParams;
    const user = await getCurrentUser();
    switch (action) {
      case "door": {
        const room = await live.roomBySlug(sp.get("room"));
        return Response.json(await live.doorState(room, user, cleanClientId(sp.get("clientId"))));
      }
      case "ring":
        return Response.json(await live.ringStatus(sp.get("id"), sp.get("key")));
      case "me": {
        if (!user) return Response.json({ user: null, rooms: [], rings: [] });
        return Response.json({ user: { id: user.id, name: user.displayName, username: user.username }, rooms: await live.managedRooms(user), rings: await live.pendingRingsFor(user) });
      }
      case "coowners": {
        const room = await live.roomBySlug(sp.get("room"));
        await live.requireManager(user, room);
        return Response.json({ coowners: await live.listCoowners(room), owner: user?.id === room.ownerId });
      }
      case "blocks": {
        const room = await live.roomBySlug(sp.get("room"));
        return Response.json({ blocks: await live.listBlocks(room, user) });
      }
    }
    throw new HttpError(404, "Unknown action");
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { action } = await params;
    const b = await readJson(req);
    const ip = clientKey(req);
    switch (action) {
      case "join": {
        const clientId = cleanClientId(b.clientId);
        if (!clientId) throw new HttpError(400, "clientId is required");
        const room = await live.roomBySlug(b.room);
        return Response.json(await live.join(room, await getCurrentUser(), clientId, b.name, ip));
      }
      case "leave": {
        const p = await live.authToken(b.token).catch(() => null);
        if (p) await live.leave(p);
        return Response.json({ ok: true });
      }
      case "beat": {
        const p = await live.authToken(b.token);
        await live.beat(p);
        return Response.json({ ok: true });
      }
      case "pose": {
        const p = await live.authToken(b.token);
        return Response.json({ ok: await live.pose(p, b) });
      }
      case "chat": {
        const p = await live.authToken(b.token);
        return Response.json({ message: await live.postChat(p, b.text, ip) }, { status: 201 });
      }
      case "typing": {
        await live.typing(await live.authToken(b.token));
        return Response.json({ ok: true });
      }
      case "react": {
        await live.react(await live.authToken(b.token), b.e);
        return Response.json({ ok: true });
      }
      case "media": {
        const p = await live.authToken(b.token);
        const room = await live.roomById(p.roomId);
        return Response.json({ media: await live.setMedia(room, await getCurrentUser(), p, b) });
      }
      case "signal": {
        await live.signal(await live.authToken(b.token), b);
        return Response.json({ ok: true });
      }
      case "ring": {
        const clientId = cleanClientId(b.clientId);
        if (!clientId) throw new HttpError(400, "clientId is required");
        const room = await live.roomBySlug(b.room);
        return Response.json(await live.ring(room, await getCurrentUser(), clientId, b.name, ip), { status: 201 });
      }
      case "unring": {
        await live.cancelRing(b.id, b.key);
        return Response.json({ ok: true });
      }
      case "answer":
        return Response.json(await live.answerRing(await getCurrentUser(), b.id, b.admit === true));
      case "manage": {
        const room = await live.roomBySlug(b.room);
        const user = await getCurrentUser();
        switch (b.action) {
          case "access":
            return Response.json(await live.setAccess(room, user, b));
          case "kick":
          case "block":
            await live.removeParticipant(room, user, b.pid, b.action);
            return Response.json({ ok: true });
          case "unblock":
            await live.unblock(room, user, b.subject);
            return Response.json({ blocks: await live.listBlocks(room, user) });
          case "end": {
            const keep = typeof b.token === "string" ? await live.authToken(b.token).catch(() => null) : null;
            await live.endMeeting(room, user, keep?.roomId === room.id ? keep.pid : undefined);
            return Response.json({ ok: true });
          }
          case "delchat":
            if (typeof b.id !== "string") throw new HttpError(400, "id is required");
            await live.deleteChat(room, user, b.id);
            return Response.json({ ok: true });
        }
        throw new HttpError(400, "Unknown manage action");
      }
      case "coowners": {
        const room = await live.roomBySlug(b.room);
        const user = await getCurrentUser();
        const coowners = b.remove ? await live.removeCoowner(room, user, b.remove) : await live.addCoowner(room, user, b.username, b.role);
        return Response.json({ coowners });
      }
    }
    throw new HttpError(404, "Unknown action");
  } catch (e) {
    return errorResponse(e);
  }
}
