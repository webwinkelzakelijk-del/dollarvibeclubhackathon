import { HttpError } from "./auth";
import { sha256 } from "./crypto";

/**
 * SECURITY (lane S): shared in-memory abuse limiter for auth + public write endpoints.
 *
 * Fixed window per key, per instance (prod is one small container; state resets on cold start,
 * which is fine for damping brute force and floods). Keys are hashed, nothing is persisted.
 * Same semantics as rateLimit() in src/lib/business/server.ts, kept separate so the auth core
 * does not depend on a feature lane.
 */
const g = globalThis as unknown as { __vtLimits?: Map<string, { n: number; reset: number }> };
const buckets = (g.__vtLimits ??= new Map());

function bucket(key: string, windowMs: number, now: number) {
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { n: 0, reset: now + windowMs };
    buckets.set(key, b);
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  return b;
}

/** Count one hit; throws 429 when `key` exceeded `max` hits in the current window. */
export function limit(key: string, max: number, windowMs: number, message = "Too many requests. Please wait a moment and try again."): void {
  const b = bucket(key, windowMs, Date.now());
  if (++b.n > max) throw new HttpError(429, message);
}

/** True when `key` is already over `max` (does not count a hit). Use with recordFailure(). */
export function isLimited(key: string, max: number, windowMs: number): boolean {
  const b = buckets.get(key);
  return !!b && b.reset >= Date.now() && b.n >= max;
}

/** Count a failure (e.g. a wrong password) without throwing. */
export function recordFailure(key: string, windowMs: number): void {
  bucket(key, windowMs, Date.now()).n++;
}

/** Forget a key (e.g. after a successful login). */
export function resetLimit(key: string): void {
  buckets.delete(key);
}

/**
 * Coarse client fingerprint for limiting only (hashed, never stored). Uses the first
 * X-Forwarded-For hop like the other limiters in this app; behind a proxy that appends to a
 * client-supplied XFF this is spoofable, which is why login ALSO limits per username.
 */
export function clientKey(req: Request | Headers): string {
  const h = req instanceof Headers ? req : req.headers;
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  return sha256("vt-rl:" + ip).slice(0, 24);
}

/* ------------------------------ login policy ------------------------------- */

const LOGIN_WINDOW_MS = 15 * 60_000;
/** Wrong passwords per username per 15 min before that username is paused. */
const LOGIN_FAILS_PER_USER = 10;
/** Login attempts per client per 15 min (any username). */
const LOGIN_TRIES_PER_CLIENT = 40;

/**
 * Brute-force guard for password logins (POST /api/auth/login and the OAuth consent sign-in).
 * Call before authenticate(); report the outcome with loginResult().
 */
export function loginGate(req: Request, username: string): void {
  const user = "login-user:" + sha256(username.trim().toLowerCase()).slice(0, 24);
  if (isLimited(user, LOGIN_FAILS_PER_USER, LOGIN_WINDOW_MS)) {
    throw new HttpError(429, "Too many wrong passwords for this account. Try again in 15 minutes.");
  }
  limit("login-ip:" + clientKey(req), LOGIN_TRIES_PER_CLIENT, LOGIN_WINDOW_MS, "Too many sign-in attempts. Try again in a few minutes.");
}

export function loginResult(username: string, ok: boolean): void {
  const user = "login-user:" + sha256(username.trim().toLowerCase()).slice(0, 24);
  if (ok) resetLimit(user);
  else recordFailure(user, LOGIN_WINDOW_MS);
}

/** Account creation: 30 sign-ups per client per hour. */
export function signupGate(req: Request): void {
  limit("signup:" + clientKey(req), 30, 60 * 60_000, "Too many new accounts from this network. Try again later.");
}
