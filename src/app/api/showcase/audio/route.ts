import { HttpError } from "@/lib/auth";
import { deleteAudio, setAudio, setAudioOnMap } from "@/features/showcase/server/service";
import { requireActor } from "@/features/showcase/server/rooms";
import { decodeBase64Upload, validateAudio } from "@/features/showcase/server/media";
import { handle, jsonBody, roomParam } from "@/features/showcase/server/http";
import { LIMITS } from "@/features/showcase/types";

export const dynamic = "force-dynamic";

/**
 * Owner: upload the audio introduction. multipart: file, durationMs, peaks (JSON array 0..1),
 * or JSON {audio: "data:audio/webm;base64,...", durationMs, peaks}. <= 1 MB, <= 60 s.
 */
export function PUT(req: Request) {
  return handle(async () => {
    const user = await requireActor(req);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > LIMITS.audioBytes * 1.4 + 16_384) throw new HttpError(413, "Audio is larger than 1 MB");
    let data: Buffer;
    let durationMs: number;
    let peaks: unknown;
    let room: string | null;
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const form = await req.formData();
      const f = form.get("file");
      if (!(f instanceof Blob)) throw new HttpError(400, "Attach the audio as 'file'");
      if (f.size > LIMITS.audioBytes) throw new HttpError(413, "Audio is larger than 1 MB");
      data = Buffer.from(await f.arrayBuffer());
      durationMs = Number(form.get("durationMs"));
      try {
        peaks = JSON.parse(String(form.get("peaks") ?? "[]"));
      } catch {
        peaks = [];
      }
      room = roomParam(req) ?? (typeof form.get("room") === "string" ? (form.get("room") as string) : null);
    } else {
      const body = await jsonBody(req, LIMITS.audioBytes * 1.4 + 16_384);
      if (typeof body.audio !== "string") throw new HttpError(400, "Send {audio: 'data:audio/webm;base64,...', durationMs, peaks}");
      data = decodeBase64Upload(body.audio, LIMITS.audioBytes);
      durationMs = Number(body.durationMs);
      peaks = body.peaks;
      room = roomParam(req, body);
    }
    const v = validateAudio(data, durationMs, peaks);
    return Response.json({ audio: await setAudio(user, room, { data, ...v }) });
  });
}

/** Owner: {showOnMap: boolean} toggles the speaker icon on the building. */
export function PATCH(req: Request) {
  return handle(async () => {
    const body = await jsonBody(req);
    await setAudioOnMap(await requireActor(req), roomParam(req, body), body.showOnMap !== false);
    return Response.json({ ok: true });
  });
}

export function DELETE(req: Request) {
  return handle(async () => {
    await deleteAudio(await requireActor(req), roomParam(req));
    return Response.json({ ok: true });
  });
}
