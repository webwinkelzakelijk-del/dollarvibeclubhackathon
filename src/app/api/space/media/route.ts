import { HttpError } from "@/lib/auth";
import { MEDIA_LIMITS } from "@/features/space/limits";
import { listMedia, uploadMedia } from "@/features/space/server/media";
import { spaceErrorResponse, spaceUser } from "@/features/space/server/space";

export const dynamic = "force-dynamic";

/** GET: my uploaded space media. */
export async function GET(req: Request) {
  try {
    return Response.json({ media: await listMedia(await spaceUser(req)) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}

/**
 * POST: upload an image (PNG/JPEG/WebP ≤ 1.5 MB -> WebP) or a .glb model (≤ 3 MB, Pro/Flagship).
 * Body: multipart/form-data with `file`, or JSON { base64 }. The type is sniffed from the bytes.
 */
export async function POST(req: Request) {
  try {
    const user = await spaceUser(req);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MEDIA_LIMITS.modelBytes * 1.4 + 4096) throw new HttpError(413, "Upload too large.");
    let buf: Buffer;
    const ct = req.headers.get("content-type") ?? "";
    if (ct.startsWith("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!file || typeof file === "string") throw new HttpError(400, "Form field `file` required.");
      if (file.size > MEDIA_LIMITS.modelBytes) throw new HttpError(413, "Upload too large.");
      buf = Buffer.from(await file.arrayBuffer());
    } else {
      const body = (await req.json().catch(() => null)) as { base64?: unknown } | null;
      if (!body || typeof body.base64 !== "string") throw new HttpError(400, "JSON {base64} or multipart `file` required.");
      const b64 = body.base64.replace(/^data:[^,]*,/, "");
      if (b64.length > MEDIA_LIMITS.modelBytes * 1.37 + 8) throw new HttpError(413, "Upload too large.");
      buf = Buffer.from(b64, "base64");
    }
    return Response.json(await uploadMedia(user, buf), { status: 201 });
  } catch (e) {
    return spaceErrorResponse(e);
  }
}
