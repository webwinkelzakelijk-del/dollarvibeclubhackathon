import "server-only";
import { errorResponse, HttpError } from "@/lib/auth";

/** Small helpers shared by the /api/showcase/** route handlers. */

export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((e) => errorResponse(e));
}

export async function jsonBody(req: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Request too large");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large");
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Send a JSON object");
  }
}

/** ?room=<slug> (admins manage other rooms; members always act on their own). */
export function roomParam(req: Request, body?: Record<string, unknown>): string | null {
  const q = new URL(req.url).searchParams.get("room");
  const b = body && (typeof body.room === "string" ? body.room : typeof body.roomSlug === "string" ? body.roomSlug : null);
  return (q || b || null) as string | null;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

export const noStore = { "Cache-Control": "no-store" };
