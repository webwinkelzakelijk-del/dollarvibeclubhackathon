import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { listLeads, resolveAnalyticsRoom } from "@/lib/business/server";

export const dynamic = "force-dynamic";

const cell = (v: string) => {
  // neutralise spreadsheet formulas (SECURITY lane S: also leading TAB / CR, which Excel treats as formula starts)
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** GET /api/business/leads/export?room=slug — CSV download of the lead inbox. */
export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const room = await resolveAnalyticsRoom(user, new URL(req.url).searchParams.get("room"));
    if (!room) throw new HttpError(404, "No room yet");
    const leads = await listLeads(room);
    const lines = [["received_at", "name", "email", "message", "status"].join(","), ...leads.map((l) => [l.createdAt, l.name, l.email, l.message, l.status].map(cell).join(","))];
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${room.slug}-leads${room.isSeed ? "-demo" : ""}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
