import { z } from "zod";
import { errorResponse } from "@/lib/auth";
import { createLead, rateLimit, requesterKey } from "@/lib/business/server";

export const dynamic = "force-dynamic";

const LeadSchema = z.object({
  slug: z.string().min(1).max(80),
  name: z.string().trim().min(1, "Add your name").max(80),
  email: z.string().trim().email("Enter a valid email").max(120),
  message: z.string().trim().max(1000).default(""),
  /** Honeypot: real people never see this field. */
  website: z.string().max(200).optional(),
});

/** POST /api/leads { slug, name, email, message } — a visitor contacts a business. Rate-limited + honeypot. */
export async function POST(req: Request) {
  try {
    rateLimit("lead:" + requesterKey(req), 5, 10 * 60_000);
    const ct = req.headers.get("content-type") ?? "";
    const raw = ct.includes("application/json") ? await req.json().catch(() => ({})) : Object.fromEntries((await req.formData()).entries());
    const input = LeadSchema.parse(raw);
    if (input.website) return Response.json({ ok: true }, { status: 201 }); // silently drop bots
    const { id } = await createLead(input);
    return Response.json({ ok: true, id, note: "The owner is notified in their dashboard." }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
