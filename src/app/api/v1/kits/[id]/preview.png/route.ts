import { getKit } from "@/lib/room-kits";
import { kitThumbnail } from "@/lib/room-kits/thumb";
import { cors } from "@/lib/mcp/rest";
import { clientKey, limit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/auth";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

/** GET /api/v1/kits/:id/preview.png?primary=&accent=&name=&category=&size=&bg=dark — public kit thumbnail. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // SECURITY (lane S): public resvg render; throttle per client (thumbnails are cached client-side).
  try {
    limit("kit-thumb:" + clientKey(req), 240, 60_000);
  } catch (e) {
    return cors(errorResponse(e));
  }
  const kit = getKit(id);
  if (!kit) return cors(Response.json({ error: `Unknown kit "${id}"` }, { status: 404 }));
  const q = new URL(req.url).searchParams;
  const primary = q.get("primary") ?? "";
  const accent = q.get("accent") ?? "";
  const brand = HEX.test(primary) ? { primary, accent: HEX.test(accent) ? accent : undefined } : null;
  const name = (q.get("name") ?? kit.name).slice(0, 60) || kit.name;
  const category = q.get("category")?.slice(0, 40) || undefined;
  const size = Number(q.get("size") ?? 256) || 256;
  const png = await kitThumbnail(kit.id, brand, { name, category }, size, q.get("bg") === "dark" ? "#10151D" : undefined);
  return cors(new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" } }));
}

export { OPTIONS } from "@/lib/mcp/rest";
