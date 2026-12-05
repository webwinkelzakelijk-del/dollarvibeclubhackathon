import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, gt, inArray, or, sql, count } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import * as C from "@/db/schema-connect";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { broadcast } from "@/lib/events";
import type { FriendState, Ping, PingKind, PublicUser } from "../shared";

/* ------------------------------ private channel ------------------------------ */

const g = globalThis as unknown as { __vtConnectSecret?: Promise<string> };
function secret(): Promise<string> {
  g.__vtConnectSecret ??= (async () => {
    const db = await getDb();
    const [row] = await db.select().from(C.secret).where(eq(C.secret.id, 1)).limit(1);
    if (row) return row.secret;
    // Migration seeds it; recreate defensively (e.g. table truncated) — ON CONFLICT keeps instances in sync.
    await db.insert(C.secret).values({ id: 1, secret: crypto.randomUUID() + crypto.randomUUID() }).onConflictDoNothing();
    const [again] = await db.select().from(C.secret).where(eq(C.secret.id, 1)).limit(1);
    return again.secret;
  })().catch((e) => {
    g.__vtConnectSecret = undefined;
    throw e;
  });
  return g.__vtConnectSecret;
}

/** Opaque per-user token used to address `connect.ping` broadcasts. Only the user themself learns it (via /api/connect/summary). */
export async function pingToken(userId: string): Promise<string> {
  return createHmac("sha256", await secret()).update(`connect-ping:${userId}`).digest("base64url").slice(0, 22);
}

/**
 * Wake one member's client. PRIVACY: the payload is `{to, k, c?, g?}` only — an opaque token, a kind and an
 * opaque conversation/group id. No text, names or user ids: every connected client receives broadcasts, so the
 * recipient's client fetches the content through an authenticated, participant-checked API.
 */
export async function ping(userId: string, k: PingKind, extra: { c?: string; g?: string } = {}): Promise<void> {
  try {
    const p: Ping = { to: await pingToken(userId), k, ...extra };
    await broadcast("connect.ping", p);
  } catch (e) {
    console.warn("[connect] ping failed", e);
  }
}

export async function pingMany(userIds: string[], k: PingKind, extra: { c?: string; g?: string } = {}): Promise<void> {
  await Promise.all([...new Set(userIds)].map((id) => ping(id, k, extra)));
}

/* --------------------------------- text ------------------------------------ */

/** Strip control + bidi-override + zero-width chars, normalise whitespace, enforce a length. Rendered as text (never HTML). */
export function cleanText(v: unknown, max: number, field: string, { required = true } = {}): string {
  const s =
    typeof v === "string"
      ? v
          .normalize("NFC")
          .replace(/\r\n?/g, "\n")
          .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
          .replace(/[ \t]+/g, " ")
          .replace(/ *\n */g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      : "";
  if (required && !s) throw new HttpError(400, `${field} is required`);
  if (s.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return s;
}

export function preview(s: string, max = 140): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 1) + "…" : one;
}

/* --------------------------------- users ----------------------------------- */

export function pub(u: { username: string; displayName: string }): PublicUser {
  return { username: u.username, displayName: u.displayName };
}

export async function userByUsername(username: unknown): Promise<User> {
  if (typeof username !== "string") throw new HttpError(400, "username is required");
  const name = username.trim().replace(/^@/, "").toLowerCase();
  if (!name || name.length > 60) throw new HttpError(400, "username is required");
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.username, name)).limit(1);
  if (!u) throw new HttpError(404, `No member called @${name}`);
  return u;
}

export async function usersById(ids: string[]): Promise<Map<string, User>> {
  const uniq = [...new Set(ids)].filter(Boolean);
  if (!uniq.length) return new Map();
  const db = await getDb();
  const rows = await db.select().from(schema.users).where(inArray(schema.users.id, uniq));
  return new Map(rows.map((u) => [u.id, u]));
}

export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/* ------------------------------- relationships ------------------------------ */

/** Block in either direction. */
export async function blockedBetween(a: string, b: string): Promise<{ byA: boolean; byB: boolean }> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(C.blocks)
    .where(or(and(eq(C.blocks.blockerId, a), eq(C.blocks.blockedId, b)), and(eq(C.blocks.blockerId, b), eq(C.blocks.blockedId, a))));
  return { byA: rows.some((r) => r.blockerId === a), byB: rows.some((r) => r.blockerId === b) };
}

/** Everyone `me` blocked or who blocked `me` (hidden from each other everywhere). */
export async function blockSet(me: string): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(C.blocks)
    .where(or(eq(C.blocks.blockerId, me), eq(C.blocks.blockedId, me)));
  return new Set(rows.map((r) => (r.blockerId === me ? r.blockedId : r.blockerId)));
}

export async function friendship(a: string, b: string) {
  const [lo, hi] = pair(a, b);
  const db = await getDb();
  const [row] = await db
    .select()
    .from(C.friendships)
    .where(and(eq(C.friendships.userLo, lo), eq(C.friendships.userHi, hi)))
    .limit(1);
  return row ?? null;
}

export async function friendState(me: string | null, other: string): Promise<FriendState> {
  if (!me) return "none";
  if (me === other) return "self";
  const bl = await blockedBetween(me, other);
  if (bl.byA || bl.byB) return "blocked";
  return stateOf(me, await friendship(me, other));
}

export function stateOf(me: string, f: { requesterId: string; status: string } | null): FriendState {
  if (!f || f.status === "declined") return "none";
  if (f.status === "accepted") return "friends";
  return f.requesterId === me ? "outgoing" : "incoming";
}

/** All friendship rows touching `me`, keyed by the other user id. */
export async function friendshipMap(me: string): Promise<Map<string, typeof C.friendships.$inferSelect>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(C.friendships)
    .where(or(eq(C.friendships.userLo, me), eq(C.friendships.userHi, me)));
  return new Map(rows.map((r) => [r.userLo === me ? r.userHi : r.userLo, r]));
}

export async function areFriends(a: string, b: string): Promise<boolean> {
  return (await friendship(a, b))?.status === "accepted";
}

/* -------------------------------- rate limits ------------------------------- */

/** DB-backed sliding window (no in-memory state: instances scale to zero). */
export async function assertRate(table: PgTable, userCol: PgColumn, atCol: PgColumn, userId: string, max: number, windowMs: number, what: string): Promise<void> {
  const db = await getDb();
  const [r] = await db
    .select({ n: count() })
    .from(table)
    .where(and(eq(userCol, userId), gt(atCol, new Date(Date.now() - windowMs))));
  if (Number(r?.n ?? 0) >= max) throw new HttpError(429, `Slow down — too many ${what}. Try again in a little while.`);
}

/** Tiny per-instance throttle for ephemeral things (typing, heartbeats). Best effort only. */
const throttles = new Map<string, number>();
export function throttled(key: string, ms: number): boolean {
  const now = Date.now();
  const t = throttles.get(key) ?? 0;
  if (now - t < ms) return true;
  if (throttles.size > 5000) throttles.clear();
  throttles.set(key, now);
  return false;
}

/* ---------------------------------- rooms ----------------------------------- */

export type RoomInfo = { id: string; slug: string; ownerId: string; name: string; ownerName: string; live: boolean; isSeed: boolean };

/** Room names come from the approved profile (or the newest version for rooms not live yet). */
export async function roomsBy(where: { ids?: string[]; slugs?: string[] }): Promise<RoomInfo[]> {
  const db = await getDb();
  const ids = [...new Set(where.ids ?? [])];
  const slugs = [...new Set(where.slugs ?? [])];
  if (!ids.length && !slugs.length) return [];
  const rows = await db
    .select({ room: schema.rooms, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(ids.length ? inArray(schema.rooms.id, ids) : inArray(schema.rooms.slug, slugs));
  const out: RoomInfo[] = [];
  for (const r of rows) {
    let name = r.profile?.name;
    let ownerName = r.profile?.ownerName;
    if (!name) {
      const [v] = await db
        .select({ profile: schema.roomVersions.profile })
        .from(schema.roomVersions)
        .where(eq(schema.roomVersions.roomId, r.room.id))
        .orderBy(sql`${schema.roomVersions.version} DESC`)
        .limit(1);
      name = v?.profile?.name;
      ownerName = v?.profile?.ownerName;
    }
    out.push({
      id: r.room.id,
      slug: r.room.slug,
      ownerId: r.room.ownerId,
      name: name || r.room.slug,
      ownerName: ownerName || "",
      live: !!r.room.approvedVersionId && r.room.gridX !== null,
      isSeed: r.room.isSeed,
    });
  }
  return out;
}

export async function roomBySlug(slug: unknown): Promise<RoomInfo> {
  if (typeof slug !== "string" || !slug || slug.length > 120) throw new HttpError(400, "room is required");
  const [r] = await roomsBy({ slugs: [slug] });
  if (!r) throw new HttpError(404, "Room not found");
  return r;
}

export async function ownedRoom(userId: string): Promise<RoomInfo | null> {
  const db = await getDb();
  const [r] = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.ownerId, userId)).limit(1);
  if (!r) return null;
  return (await roomsBy({ ids: [r.id] }))[0] ?? null;
}

export async function ownsAnyRoom(userId: string): Promise<boolean> {
  const db = await getDb();
  const [r] = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.ownerId, userId)).limit(1);
  return !!r;
}

/* --------------------------------- request ---------------------------------- */

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const v = await req.json().catch(() => null);
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "Invalid JSON body");
  return v as Record<string, unknown>;
}

/** Same-origin check for cookie-authenticated writes (defence in depth on top of SameSite=Lax). */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (host && new URL(origin).host !== host) throw new HttpError(403, "Cross-site request blocked");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(403, "Cross-site request blocked");
  }
}
