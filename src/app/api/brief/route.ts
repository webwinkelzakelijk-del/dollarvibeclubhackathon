import { getCurrentUser } from "@/lib/auth";
import { buildBriefPdf, type BriefMember } from "@/lib/brief-pdf";
import { getRoomByOwner, listVersionsForOwner } from "@/lib/rooms";
import { publicOrigin } from "../template/origin";

export const dynamic = "force-dynamic";

/**
 * GET /api/brief — the room brief / art sheet as a PDF (eligibility gate 3).
 * Personalised (name, room status, upload URL) when signed in; generic otherwise.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  let member: BriefMember | null = null;
  if (user) {
    const room = await getRoomByOwner(user.id);
    const latest = room ? (await listVersionsForOwner(user.id))[0] : undefined;
    member = {
      displayName: user.displayName,
      username: user.username,
      paid: !!user.membershipPaidAt,
      connected: !!user.agentConnectedAt,
      room:
        room && latest
          ? { slug: room.slug, status: latest.status, version: latest.version, adminNote: latest.adminNote, live: !!room.approvedVersionId }
          : null,
    };
  }
  const pdf = await buildBriefPdf({ origin: publicOrigin(req), member });
  return new Response(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="vibe-tribe-room-brief.pdf"',
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
