import { ZodError } from "zod";
import { errorResponse, getCurrentUser, getUserFromBearer, HttpError } from "@/lib/auth";
import { MainframeSchema, ProfileSchema } from "@/lib/profile";
import { PNG_MAX_BYTES, PngRejected, validateTransparentPng } from "@/lib/png-validate";
import { assertCanBuild, createDraft } from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** Turn zod issues into { "cta.url": "Invalid URL", ... } for the form. */
function fieldErrors(e: ZodError, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of e.issues) {
    const key = prefix + (i.path.map(String).join(".") || "(root)");
    const missing = (i.code === "invalid_type" && /undefined/.test(i.message)) || (i.code === "too_small" && "minimum" in i && i.minimum === 1);
    out[key] ??= missing ? "Required" : i.message;
  }
  return out;
}

function parseJsonField(form: FormData, name: string): unknown {
  const raw = form.get(name);
  if (raw == null || raw === "") throw new HttpError(400, `Missing the "${name}" field.`);
  if (typeof raw !== "string") throw new HttpError(400, `"${name}" must be a JSON string.`);
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, `"${name}" is not valid JSON.`);
  }
}

/**
 * POST /api/rooms/png — PNG upload route (eligibility gate 4). Creates a PRIVATE DRAFT.
 * multipart/form-data:
 *   file       the room art: transparent 512x512 PNG (1024x1024 also accepted), max 4 MB
 *   profile    JSON string matching ProfileSchema
 *   mainframe  JSON string {x,y,w,h} in canvas pixels
 * Auth: session cookie (browser). A Bearer API key also works for scripted uploads.
 */
export async function POST(req: Request) {
  try {
    const user = (await getCurrentUser()) ?? (await getUserFromBearer(req));
    if (!user) throw new HttpError(401, "Please sign in to upload your room.");
    assertCanBuild(user);

    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > PNG_MAX_BYTES + 256 * 1024) throw new HttpError(413, "That upload is over 4 MB. Export the room at 512 x 512 and try again.");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(400, "Send the upload as multipart/form-data with file, profile and mainframe fields.");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") throw new HttpError(400, "Choose a PNG file to upload (field \"file\").");
    if (file.size > PNG_MAX_BYTES) throw new HttpError(413, `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB — the limit is 4 MB.`);
    const png = Buffer.from(await file.arrayBuffer());
    const info = validateTransparentPng(png);

    const profileIn = parseJsonField(form, "profile");
    const mainframeIn = parseJsonField(form, "mainframe");
    const profile = ProfileSchema.safeParse(profileIn);
    const mainframe = MainframeSchema.safeParse(mainframeIn);
    if (!profile.success || !mainframe.success) {
      const fields = {
        ...(profile.success ? {} : fieldErrors(profile.error)),
        ...(mainframe.success ? {} : fieldErrors(mainframe.error, "mainframe.")),
      };
      const n = Object.keys(fields).length;
      return Response.json(
        { error: `${n} field${n > 1 ? "s need" : " needs"} attention: ${Object.keys(fields).slice(0, 4).join(", ")}${n > 4 ? "…" : ""}`, code: "invalid_fields", fields },
        { status: 400 },
      );
    }

    const { room, version } = await createDraft(user, {
      source: "png",
      art: { kind: "png", png },
      profile: profile.data,
      mainframe: mainframe.data,
    });
    return Response.json(
      {
        ok: true,
        message: "Private draft created. Only you and the admins can see it until you submit it for review.",
        room: { id: room.id, slug: room.slug },
        draft: {
          id: version.id,
          version: version.version,
          status: version.status,
          source: version.source,
          artUrl: `/api/art/${version.id}`,
          createdAt: version.createdAt,
        },
        png: { width: info.width, height: info.height, transparent: Math.round(info.transparentRatio * 1000) / 10 },
        next: { dashboard: "/dashboard" },
      },
      { status: 201 },
    );
  } catch (e) {
    if (e instanceof PngRejected) return Response.json({ error: e.message, code: e.code }, { status: 422 });
    if (e instanceof ZodError) return Response.json({ error: "Some fields need attention", code: "invalid_fields", fields: fieldErrors(e) }, { status: 400 });
    return errorResponse(e);
  }
}
