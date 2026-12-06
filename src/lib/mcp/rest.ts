import "server-only";
import type { User } from "@/db/schema";
import { errorResponse, HttpError } from "@/lib/auth";
import { CORS_HEADERS, getOrigin } from "@/lib/oauth";
import { PngRejected, validateTransparentPng } from "@/lib/png-validate";
import { bearerUser, hasBearer, unauthorized } from "./http";
import { apiToolName, recordStep } from "@/features/agents/server/steps";

/** Run a /api/v1 handler with the Bearer user (API key or OAuth token) and JSON errors. */
export async function withApiUser(req: Request, fn: (user: User, origin: string) => Promise<Response>): Promise<Response> {
  const user = await bearerUser(req);
  if (!user) return unauthorized(req, hasBearer(req));
  // F-4: writes are logged to the owner's private live build log (dashboard -> Live build)
  const tool = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS" ? apiToolName(req.method, new URL(req.url).pathname) : null;
  const bodyP: Promise<Record<string, unknown>> | null =
    tool && /json/i.test(req.headers.get("content-type") ?? "") && Number(req.headers.get("content-length") ?? 0) < 4_000_000
      ? req
          .clone()
          .json()
          .then((j) => (j && typeof j === "object" ? (j as Record<string, unknown>) : {}))
          .catch(() => ({}))
      : null;
  try {
    const res = await fn(user, getOrigin(req));
    if (tool && tool !== "-") await logApi(user.id, tool, bodyP, res);
    return cors(res);
  } catch (e) {
    if (tool && tool !== "-") await recordStep(user.id, "api", tool, (await bodyP) ?? {}, null, false);
    return cors(errorResponse(e));
  }
}

async function logApi(ownerId: string, tool: string, bodyP: Promise<Record<string, unknown>> | null, res: Response) {
  let result: Record<string, unknown> | null = null;
  if (res.ok && /json/i.test(res.headers.get("content-type") ?? "")) {
    try {
      const j = await res.clone().json();
      const vid = j?.versionId ?? j?.draft?.versionId ?? j?.version?.versionId;
      if (typeof vid === "string") result = { versionId: vid };
    } catch {
      /* not json */
    }
  }
  await recordStep(ownerId, "api", tool, (await bodyP) ?? {}, result, res.ok);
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
