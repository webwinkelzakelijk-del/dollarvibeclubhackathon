import { NextResponse, type NextRequest } from "next/server";

/**
 * SECURITY (lane S): CSRF guard for cookie-authenticated writes.
 *
 * The session cookie is SameSite=Lax, which stops cross-SITE form posts but not SAME-site ones:
 * the app lives on vibetribe.apps.breezedeploy.dev, so any other app on *.apps.breezedeploy.dev
 * (or a subdomain takeover) counts as the same site and its forms/fetches carry our cookie.
 * Without this, such a page could approve rooms as an admin, mint API keys, pay, vote, ...
 * It also blocks login/sign-up CSRF (logging a victim into an attacker's account).
 *
 * Rule for POST/PUT/PATCH/DELETE under /api and /oauth:
 *  - requests that carry a Bearer token are left alone (agents, MCP; browsers can't attach
 *    our cookie to them cross-origin because our CORS never allows credentials);
 *  - requests with our session cookie, and every sign-in/sign-up/consent post, must come from
 *    our own origin: Sec-Fetch-Site same-origin/none, or (older browsers, curl) an Origin header
 *    that matches the Host. No Origin and no Sec-Fetch-Site (curl, server-to-server) passes.
 * Server Actions already get Next's own Origin check.
 */
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SESSION_COOKIE = "vt_session"; // = SESSION_COOKIE in src/lib/auth.ts (proxy can't import server-only code)
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const ALWAYS_CHECK =/^\/(api\/auth\/|oauth\/authorize\/)/;

function sameOrigin(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return origin !== "null";
  let host: string;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const candidates = [req.headers.get("x-forwarded-host")?.split(",")[0]?.trim(), req.headers.get("host"), req.nextUrl.host];
  const pub = process.env.PUBLIC_URL || process.env.PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL;
  if (pub) {
    try {
      candidates.push(new URL(pub).host);
    } catch {
      /* ignore */
    }
  }
  return candidates.some((c) => !!c && c.toLowerCase() === host);
}

export function proxy(req: NextRequest) {
  if (!UNSAFE.has(req.method)) return NextResponse.next();
  // Payload cap: the largest legit body is a 4 MB PNG as base64 JSON (~5.6 MB). Route handlers
  // read bodies fully into memory on a 512 MiB container, so refuse anything far bigger up front.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large (max 8 MB)." }, { status: 413 });
  }
  if (/^Bearer\s/i.test(req.headers.get("authorization") ?? "")) return NextResponse.next();
  const path = req.nextUrl.pathname;
  const needs = ALWAYS_CHECK.test(path) || req.cookies.has(SESSION_COOKIE);
  if (!needs || sameOrigin(req)) return NextResponse.next();
  return NextResponse.json({ error: "Cross-site request blocked. Open Vibe Tribe directly and try again." }, { status: 403 });
}

export const config = {
  // Only API + OAuth endpoints; pages, assets and the SSE stream never pass through here.
  matcher: ["/api/((?!events).*)", "/oauth/:path*"],
};
