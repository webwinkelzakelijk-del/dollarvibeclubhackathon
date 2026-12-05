import "server-only";
import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { hashPassword, newId, randomToken, sha256, verifyPassword } from "./crypto";

export const SESSION_COOKIE = "vt_session";
const SESSION_DAYS = 30;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/* ----------------------------- browser sessions ---------------------------- */

export async function createSession(userId: string): Promise<void> {
  const db = await getDb();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** Current signed-in user from the session cookie, or null. */
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select({ user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function requireUser(): Promise<User> {
  const u = await getCurrentUser();
  if (!u) throw new HttpError(401, "Sign in required");
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "admin") throw new HttpError(403, "Admin only");
  return u;
}

/* ------------------------------ accounts ---------------------------------- */

export async function createUser(input: {
  username: string;
  email: string;
  displayName: string;
  password: string;
  role?: "member" | "admin";
}): Promise<User> {
  const db = await getDb();
  const [u] = await db
    .insert(schema.users)
    .values({
      id: newId("usr"),
      username: input.username.toLowerCase(),
      email: input.email,
      displayName: input.displayName,
      passwordHash: hashPassword(input.password),
      role: input.role ?? "member",
    })
    .returning();
  return u;
}

export async function authenticate(username: string, password: string): Promise<User | null> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.username, username.toLowerCase())).limit(1);
  return u && verifyPassword(password, u.passwordHash) ? u : null;
}

/** Simulated one-time $10 listing payment (brief p.6). */
export async function simulateListingPayment(userId: string): Promise<void> {
  const db = await getDb();
  await db.insert(schema.payments).values({ id: newId("pay"), userId, amountCents: 1000, status: "succeeded_simulated" });
  await db.update(schema.users).set({ membershipPaidAt: new Date() }).where(eq(schema.users.id, userId));
}

/* --------------------------- agent credentials ---------------------------- */

export const API_KEY_PREFIX = "vt_live_";

/** Creates an API key. The plaintext is returned ONCE; only its hash is stored. */
export async function createApiKey(userId: string, name: string): Promise<{ id: string; key: string }> {
  const db = await getDb();
  const key = API_KEY_PREFIX + randomToken(24);
  const id = newId("key");
  await db.insert(schema.apiKeys).values({ id, userId, name, prefix: key.slice(0, 12), keyHash: sha256(key) });
  return { id, key };
}

/**
 * Resolve the user behind an `Authorization: Bearer <token>` header.
 * Accepts API keys (vt_live_...) and OAuth access tokens (issued by the MCP OAuth lane).
 * Marks the user's agent as connected — brief p.6: routes unlock after a real MCP/API-key connection.
 */
export async function getUserFromBearer(req: Request): Promise<User | null> {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = m?.[1]?.trim();
  if (!token) return null;
  const db = await getDb();
  const hash = sha256(token);
  let userId: string | undefined;

  if (token.startsWith(API_KEY_PREFIX)) {
    const [k] = await db
      .select()
      .from(schema.apiKeys)
      .where(and(eq(schema.apiKeys.keyHash, hash), isNull(schema.apiKeys.revokedAt)))
      .limit(1);
    if (k) {
      userId = k.userId;
      await db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, k.id));
    }
  } else {
    const [t] = await db
      .select()
      .from(schema.oauthTokens)
      .where(
        and(
          eq(schema.oauthTokens.tokenHash, hash),
          eq(schema.oauthTokens.kind, "access"),
          isNull(schema.oauthTokens.revokedAt),
          gt(schema.oauthTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);
    userId = t?.userId;
  }
  if (!userId) return null;

  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (u && !u.agentConnectedAt) {
    await db.update(schema.users).set({ agentConnectedAt: new Date() }).where(eq(schema.users.id, u.id));
    u.agentConnectedAt = new Date();
  }
  return u ?? null;
}

/** JSON error helper for route handlers. */
export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
  if (e && typeof e === "object" && "issues" in e) {
    return Response.json({ error: "Invalid input", issues: (e as { issues: unknown }).issues }, { status: 400 });
  }
  console.error(e);
  return Response.json({ error: "Internal error" }, { status: 500 });
}
