import { bus, type WorldEvent } from "@/lib/events";
import { presenceCount, presenceJoin } from "@/lib/presence";

export const dynamic = "force-dynamic";

/** Server-Sent Events stream of live world events (room placed, votes, ...) + presence counts. */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const write = (s: string) => {
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          cleanup();
        }
      };
      const send = (evt: WorldEvent) => write(`event: world\ndata: ${JSON.stringify(evt)}\n\n`);
      const sendPresence = (count: number) => write(`event: presence\ndata: ${JSON.stringify({ count })}\n\n`);
      const ping = setInterval(() => write(`: ping\n\n`), 20000);
      bus.on("event", send);
      bus.on("presence", sendPresence);
      write(`retry: 3000\n\n`);
      const leave = presenceJoin();
      sendPresence(presenceCount());
      cleanup = () => {
        clearInterval(ping);
        bus.off("event", send);
        bus.off("presence", sendPresence);
        leave();
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
