import { bus, eventsSince, type WorldEvent } from "@/lib/events";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Server-Sent Events stream of live world events.
 * Persisted events carry `id:` so the browser's EventSource resends Last-Event-ID on reconnect
 * (after a cold start / redeploy) and we replay what it missed. Ephemeral events have no id.
 * Clients can also pass ?since=<id>.
 * (Lane C may add presence counting here — keep replay + ids intact.)
 */
export async function GET(req: Request) {
  await getDb(); // ensure LISTEN is active on this instance
  const url = new URL(req.url);
  const lastId = Number(req.headers.get("last-event-id") ?? url.searchParams.get("since") ?? 0) || 0;
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    async start(controller) {
      const write = (s: string) => {
        try {
          controller.enqueue(encoder.encode(s));
        } catch {}
      };
      // R-3: live brand-space events (chat, doorbell, WebRTC signalling) are private; only /api/live/stream delivers them.
      const send = (evt: WorldEvent) => !String(evt.type).startsWith("live.") && write(`${evt.id ? `id: ${evt.id}\n` : ""}event: world\ndata: ${JSON.stringify(redact(evt))}\n\n`);
      write(`retry: 2000\n\n`);
      bus.on("event", send);
      const ping = setInterval(() => write(`: ping\n\n`), 15000);
      cleanup = () => {
        clearInterval(ping);
        bus.off("event", send);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
      if (lastId > 0) for (const evt of await eventsSince(lastId)) send(evt);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}

/**
 * SECURITY (lane S): this stream is public. Older persisted events carried the curator's private
 * note (room.changes_requested) and an unapproved draft's name (room.submitted); strip them on replay.
 */
function redact(evt: WorldEvent): WorldEvent {
  if (evt.type !== "room.changes_requested" && evt.type !== "room.submitted") return evt;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { note, name, ...payload } = evt.payload ?? {};
  return { ...evt, payload };
}
