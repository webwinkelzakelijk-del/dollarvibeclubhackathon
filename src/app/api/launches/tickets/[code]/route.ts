import { verifyTicket } from "@/features/launches/server";
import { formatPrice } from "@/features/launches/types";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** GET: ticket check - what the QR on a ticket points at. HTML for phones/browsers, JSON for agents. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const r = await verifyTicket(code);
  if (!(req.headers.get("accept") ?? "").includes("text/html")) return Response.json(r, { status: r.valid ? 200 : 404 });
  const l = r.launch;
  const when = l
    ? `${new Date(l.startsAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} · ${new Date(l.startsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`
    : "";
  const body = r.valid && l
    ? `<p class="k ok">Valid ticket</p><h1>${esc(l.title)}</h1><p>${esc(l.roomName)} · ${esc(when)}</p>
       <dl><dt>Holder</dt><dd>${esc(r.holder ?? "")}</dd><dt>Code</dt><dd class="m">${esc(code.toUpperCase())}</dd>
       <dt>Price</dt><dd>${l.ticketPriceCents ? esc(formatPrice(l.ticketPriceCents)) : "Free"} <small>(simulated payment)</small></dd></dl>
       <a href="/p/${esc(l.roomSlug)}">Open ${esc(l.roomName)} on the map</a>`
    : `<p class="k bad">Not a valid ticket</p><h1>${esc(code.toUpperCase())}</h1><p>This code is unknown or the event was cancelled.</p>`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ticket check · Vibe Tribe</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#10151D;color:#F4F1E9;font:16px/1.5 system-ui,sans-serif;padding:16px}
main{max-width:420px;width:100%;border:1px solid rgba(244,241,233,.18);border-radius:20px;padding:24px;background:linear-gradient(180deg,#18212f,#10151D)}
h1{margin:.2em 0;font-size:24px}.k{font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:700;margin:0}.ok{color:#72C6BD}.bad{color:#F08A7E}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:18px 0}dt{color:rgba(244,241,233,.55)}dd{margin:0}.m{font-family:ui-monospace,monospace}small{color:rgba(244,241,233,.5)}a{color:#F2C06B}</style></head>
<body><main><img src="/brand/vibe-tribe-logo.svg" alt="Vibe Tribe" height="30" style="display:block;margin-bottom:18px">${body}</main></body></html>`,
    { status: r.valid ? 200 : 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
