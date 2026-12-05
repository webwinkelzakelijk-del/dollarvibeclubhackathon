import "server-only";
import { PNG } from "pngjs";
import type { User } from "@/db/schema";
import { errorResponse, HttpError } from "@/lib/auth";
import { CORS_HEADERS, getOrigin } from "@/lib/oauth";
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

const MAX_PNG_BYTES = 4 * 1024 * 1024;

/**
 * Minimal transparent-PNG check for the API route (512x512, RGBA, transparent corners).
 * Lane B's src/lib/png-validate.ts is the full validator for the upload form; swap it in when merged.
 */
export function decodeApiPng(b64: string): Buffer {
  const clean = b64.replace(/^data:image\/png;base64,/, "").replace(/\s+/g, "");
  const buf = Buffer.from(clean, "base64");
  if (buf.length === 0) throw new HttpError(400, "pngBase64 is empty or not base64.");
  if (buf.length > MAX_PNG_BYTES) throw new HttpError(400, "PNG is larger than 4 MB.");
  let png: PNG;
  try {
    png = PNG.sync.read(buf);
  } catch {
    throw new HttpError(400, "pngBase64 is not a valid PNG file.");
  }
  if (png.width !== 512 || png.height !== 512) throw new HttpError(400, `PNG must be exactly 512x512 px (got ${png.width}x${png.height}).`);
  const a = (x: number, y: number) => png.data[(y * 512 + x) * 4 + 3];
  if (a(0, 0) > 8 && a(511, 0) > 8 && a(0, 511) > 8 && a(511, 511) > 8) throw new HttpError(400, "PNG background must be transparent (RGBA with alpha 0 outside the room).");
  return buf;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
