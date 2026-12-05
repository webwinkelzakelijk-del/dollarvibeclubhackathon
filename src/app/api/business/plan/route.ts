import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { choosePlan, getPlanState, setCustomDomain } from "@/lib/business/server";

export const dynamic = "force-dynamic";

/** GET /api/business/plan — the signed-in member's plan. */
export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await getPlanState(user.id));
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({
  plan: z.enum(["starter", "pro", "flagship"]).optional(),
  customDomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/, "Enter a domain like shop.example.com")
    .nullable()
    .optional(),
});

/** POST /api/business/plan { plan } — SIMULATED checkout (no real money). { customDomain } — Flagship only. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = Body.parse(await req.json().catch(() => ({})));
    let state = body.plan ? await choosePlan(user, body.plan) : await getPlanState(user.id);
    if (body.customDomain !== undefined) state = await setCustomDomain(user, body.customDomain);
    return Response.json({ ...state, simulated: true });
  } catch (e) {
    return errorResponse(e);
  }
}
