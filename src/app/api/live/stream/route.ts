import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/db";
import { onLive, liveSince, type LiveBusEvent } from "@/features/live/server/bus";
import { authToken, bellRoomsFor, ringByKey } from "@/features/live/server/core";

export const dynamic = "force-dynamic";

/**
 * R-3 private live stream (`event: live`). ONE EventSource per page covers all three audiences:
 *  - ?t=<participant token>   the brand space you are in (presence, poses, chat, reactions, media, signals to you)
 *  - the session cookie        doorbell rings + answers for every room you own / co-own (pop-up anywhere on the site)
 *  - ?ring=<id>.<key>          the answer to the doorbell ring you are waiting on (guests, no account needed)
 * Persisted events carry `id:` so the browser resends Last-Event-ID after a drop and we replay what it missed.
 */
export async function GET(req: Request) {
  await getDb(); // LISTEN active on this instance
  const url = new URL(req.url);
  const since = Number(req.headers.get("last-event-id") ?? url.searchParams.get("since") ?? 0) || 0;

  let space: { roomId: string; pid: string } | null = null;
  const tok = url.searchParams.get("t");
  if (tok) {
    try {
      const p = await authToken(tok);
      space = { roomId: p.roomId, pid: p.pid };
    } catch {
      return new Response("not in this space", { status: 401 });
    }
  }
  let ringId: string | null = null;
  const ringQ = url.searchParams.get("ring");
  if (ringQ) {
    const [id, key] = ringQ.split(".");
    try {
      ringId = (await ringByKey(id, key)).id;
    } catch {
      /* stale ring: ignore */
    }
  }
  const user = await getCurrentUser();
  let mgr = new Set(user ? await bellRoomsFor(user.id) : []);
  if (!space && !ringId && !mgr.size) return new Response(null, { status: 204 });

  const wants = (e: LiveBusEvent) => {
    const a = e.aud;
    if (space && a.room === space.roomId && (!a.to || a.to === space.pid)) return true;
    if (a.mgr && mgr.has(a.mgr)) return true;
    if (ringId && a.ring === ringId) return true;
    return false;
  };

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      const write = (s: string) => {
        try {
          controller.enqueue(encoder.encode(s));
        } catch {}
      };
      let lastSent = since;
      const send = (e: LiveBusEvent) => {
        if (!wants(e)) return;
        if (e.id) {
          if (e.id <= lastSent) return; // replay overlap
          lastSent = e.id;
        }
        write(`${e.id ? `id: ${e.id}\n` : ""}event: live\ndata: ${JSON.stringify({ id: e.id, type: e.type, payload: e.payload })}\n\n`);
        if (e.type === "live.coowners" && user) void bellRoomsFor(user.id).then((ids) => (mgr = new Set(ids)));
      };
      write(`retry: 2000\n\n`);
      // buffer live events while the replay query runs, then flush in order
      const buffered: LiveBusEvent[] = [];
      let replaying = since > 0 || url.searchParams.has("since");
      const off = onLive((e) => (replaying ? buffered.push(e) : send(e)));
      const ping = setInterval(() => write(`: ping\n\n`), 15000);
      const refresh = user ? setInterval(() => void bellRoomsFor(user.id).then((ids) => (mgr = new Set(ids))).catch(() => {}), 60_000) : null;
      cleanup = () => {
        clearInterval(ping);
        if (refresh) clearInterval(refresh);
        off();
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
      if (replaying) {
        try {
          for (const e of await liveSince(since)) send(e);
        } catch {}
        replaying = false;
        for (const e of buffered.splice(0)) send(e);
      }
      write(`event: ready\ndata: {}\n\n`);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
