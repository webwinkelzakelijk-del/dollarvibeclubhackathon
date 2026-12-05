import "server-only";
import { errorResponse, getCurrentUser, requireUser } from "@/lib/auth";
import type { User } from "@/db/schema";
import { assertSameOrigin, readJson } from "./core";

const NO_STORE = { "cache-control": "private, no-store" };

/** Authenticated JSON route: session required; writes are same-origin only. Responses are never cached. */
export function authed<P = Record<string, string>>(fn: (ctx: { user: User; req: Request; body: Record<string, unknown>; params: P; url: URL }) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      const write = req.method !== "GET" && req.method !== "HEAD";
      if (write) assertSameOrigin(req);
      const user = await requireUser();
      const body = write ? await readJson(req) : {};
      const out = await fn({ user, req, body, params: ctx?.params ? await ctx.params : ({} as P), url: new URL(req.url) });
      return Response.json(out ?? { ok: true }, { headers: NO_STORE });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Public JSON route (viewer optional). Must never return PII. */
export function open<P = Record<string, string>>(fn: (ctx: { user: User | null; req: Request; params: P; url: URL }) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      const user = await getCurrentUser();
      const out = await fn({ user, req, params: ctx?.params ? await ctx.params : ({} as P), url: new URL(req.url) });
      return Response.json(out, { headers: NO_STORE });
    } catch (e) {
      return errorResponse(e);
    }
  };
}
