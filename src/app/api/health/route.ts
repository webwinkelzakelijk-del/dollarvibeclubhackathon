import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  await getDb();
  return Response.json({ ok: true });
}
