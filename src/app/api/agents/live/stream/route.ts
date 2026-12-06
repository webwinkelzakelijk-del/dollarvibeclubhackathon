import { getCurrentUser } from "@/lib/auth";
import { resolveWatch } from "@/features/agents/server/live";
import { listSteps, stepBus, type StepDTO } from "@/features/agents/server/steps";

export const dynamic = "force-dynamic";

/**
 * GET /api/agents/live/stream[?token=|?owner=] — PRIVATE SSE of one owner's build steps (event: step).
 * Instant via the in-process bus, plus a 2 s indexed poll so steps written by another instance (or before a
 * cold start) still arrive. Last-Event-ID replays what a reconnecting client missed. Closes after 10 min
 * (EventSource reconnects on its own).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  let ownerId: string;
  try {
    ownerId = (await resolveWatch(await getCurrentUser(), { token: url.searchParams.get("token"), owner: url.searchParams.get("owner") })).owner.id;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  let last = Number(req.headers.get("last-event-id") ?? url.searchParams.get("since") ?? 0) || 0;
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const write = (s: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          closed = true;
        }
      };
      const send = (s: StepDTO) => {
        if (s.id <= last) return;
        last = s.id;
        write(`id: ${s.id}\nevent: step\ndata: ${JSON.stringify(s)}\n\n`);
      };
      const onStep = (s: StepDTO) => send(s);
      stepBus.on(`steps:${ownerId}`, onStep);
      write(`retry: 2000\n\n`);
      let polling = false;
      const poll = async () => {
        if (polling || closed) return;
        polling = true;
        try {
          for (const s of await listSteps(ownerId, last, 50)) send(s);
        } catch {}
        polling = false;
      };
      if (last > 0) await poll();
      const iv = setInterval(poll, 2000);
      const ping = setInterval(() => write(`: ping\n\n`), 15000);
      const end = setTimeout(() => close(), 10 * 60_000);
      const close = () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      };
      cleanup = () => {
        closed = true;
        clearInterval(iv);
        clearInterval(ping);
        clearTimeout(end);
        stepBus.off(`steps:${ownerId}`, onStep);
      };
      req.signal.addEventListener("abort", close);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no", "X-Robots-Tag": "noindex" } });
}
