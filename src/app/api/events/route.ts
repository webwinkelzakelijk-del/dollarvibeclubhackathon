import { bus, type WorldEvent } from "@/lib/events";

export const dynamic = "force-dynamic";

/** Server-Sent Events stream of live world events (room placed, votes, ...). */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (evt: WorldEvent) => controller.enqueue(encoder.encode(`event: world\ndata: ${JSON.stringify(evt)}\n\n`));
      const ping = setInterval(() => controller.enqueue(encoder.encode(`: ping\n\n`)), 20000);
      bus.on("event", send);
      controller.enqueue(encoder.encode(`retry: 3000\n\n`));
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
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
