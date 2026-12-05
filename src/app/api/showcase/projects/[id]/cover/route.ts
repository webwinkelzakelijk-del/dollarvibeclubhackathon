import { HttpError } from "@/lib/auth";
import { setProjectCover } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { decodeBase64Upload, processCover } from "@/features/showcase/server/media";
import { handle, jsonBody } from "@/features/showcase/server/http";
import { LIMITS } from "@/features/showcase/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: upload a cover (multipart "file", or JSON {image: "data:image/...;base64,..."}). Re-encoded to WebP <= 300 KB. */
export function PUT(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    const user = await requireActor(req);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > LIMITS.coverUploadBytes * 1.4 + 4096) throw new HttpError(413, "Cover image is too large (max 4 MB)");
    let raw: Buffer;
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const form = await req.formData();
      const f = form.get("file");
      if (!(f instanceof Blob)) throw new HttpError(400, "Attach the image as 'file'");
      if (f.size > LIMITS.coverUploadBytes) throw new HttpError(413, "Cover image is too large (max 4 MB)");
      raw = Buffer.from(await f.arrayBuffer());
    } else {
      const body = await jsonBody(req, LIMITS.coverUploadBytes * 1.4 + 4096);
      if (typeof body.image !== "string") throw new HttpError(400, "Send {image: 'data:image/png;base64,...'}");
      raw = decodeBase64Upload(body.image, LIMITS.coverUploadBytes);
    }
    const webp = await processCover(raw);
    return Response.json({ project: await setProjectCover(user, id, webp), bytes: webp.data.length, width: webp.width, height: webp.height });
  });
}

/** Owner: remove the cover (the profile falls back to a generated cover). */
export function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    return Response.json({ project: await setProjectCover(await requireActor(req), id, null) });
  });
}
