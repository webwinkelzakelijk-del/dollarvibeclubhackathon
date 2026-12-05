import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/auth";
import { setLeadStatus } from "@/lib/business/server";

export const dynamic = "force-dynamic";

const Body = z.object({ status: z.enum(["new", "contacted"]) });

/** PATCH /api/business/leads/:id { status } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const { status } = Body.parse(await req.json().catch(() => ({})));
    await setLeadStatus(user, id, status);
    return Response.json({ ok: true, status });
  } catch (e) {
    return errorResponse(e);
  }
}
