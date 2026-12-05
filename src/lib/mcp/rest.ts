import "server-only";
import type { User } from "@/db/schema";
import { errorResponse, HttpError } from "@/lib/auth";
import { CORS_HEADERS, getOrigin } from "@/lib/oauth";
import { PngRejected, validateTransparentPng } from "@/lib/png-validate";
import { bearerUser, hasBearer, unauthorized } from "./http";

/** Run a /api/v1 handler with the Bearer user (API key or OAuth token) and JSON errors. */
export async function withApiUser(req: Request, fn: (user: User, origin: string) => Promise<Response>): Promise<Response> {
  const user = await bearerUser(req);
  if (!user) return unauthorized(req, hasBearer(req));
  try {
    return cors(await fn(user, getOrigin(req)));
  } catch (e) {
    return cors(errorResponse(e));
  }
}

export function cors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const j = await req.json();
    if (j && typeof j === "object" && !Array.isArray(j)) return j as Record<string, unknown>;
  } catch {
    /* fallthrough */
  }
  throw new HttpError(400, "Body must be a JSON object, e.g. {\"profile\": {...}, \"mainframe\": {\"x\":..,\"y\":..,\"w\":..,\"h\":..}, \"svg\": \"<svg ...>\"}");
}

/** Decode + validate a base64 transparent PNG with the shared validator (same rules as the upload form). */
export function decodeApiPng(b64: string): Buffer {
  const clean = b64.replace(/^data:image\/png;base64,/, "").replace(/\s+/g, "");
  const buf = Buffer.from(clean, "base64");
  if (buf.length === 0) throw new HttpError(400, "pngBase64 is empty or not base64.");
  try {
    validateTransparentPng(buf);
  } catch (e) {
    if (e instanceof PngRejected) throw new HttpError(400, `PNG rejected (${e.code}): ${e.message}`);
    throw e;
  }
  return buf;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
