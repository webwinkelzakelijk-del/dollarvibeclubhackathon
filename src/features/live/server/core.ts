import "server-only";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import * as t from "@/db/schema-live";
import { HttpError } from "@/lib/auth";
import { newId, randomToken, sha256 } from "@/lib/crypto";
import { limit } from "@/lib/rate-limit";
import { cleanText, liveRoomBySlug, maskProfanity, type RoomRef } from "@/features/community/server/util";
import {
  avatarFor,
  CHAT_HISTORY,
  CHAT_MAX,
  KICK_MS,
  MEDIA_CAP,
  NAME_MAX,
  PASS_MS,
  PRESENCE_TTL_MS,
  REACTIONS,
  RING_TTL_MS,
  ROOM_CAP,
  type ChatMsg,
  type DoorState,
  type JoinResult,
  type LiveAccess,
  type LiveMedia,
  type LiveMediaPolicy,
  type Participant,
  type RingInfo,
  type RTCIceServerLike,
} from "../shared";
import { liveCursor, liveEmit } from "./bus";

export type { RoomRef };
export const roomBySlug = liveRoomBySlug;

export async function roomById(id: string): Promise<RoomRef> {
  const db = await getDb();
  const [r] = await db.select({ slug: schema.rooms.slug }).from(schema.rooms).where(eq(schema.rooms.id, id)).limit(1);
  if (!r) throw new HttpError(404, "Room not found");
  return liveRoomBySlug(r.slug);
}

/* ------------------------------------------ settings + roles ------------------------------------------ */

/**
 * R-2's brand space spec (approved profile.space.room): `door` is the owner's DEFAULT policy (admin-reviewed),
 * `welcome` the line shown at the door. The live toggle (live_settings) is the runtime override.
 * Same source as effectiveSpec() in @/features/holo/custom/presets (swap to it once both lanes are merged, so the
 * seed presets' defaults apply too).
 */
const DOORS = ["open", "ring", "locked"] as const;
export async function spaceSpecOf(roomId: string): Promise<{ door: LiveAccess | null; welcome: string | null }> {
  const db = await getDb();
  const [v] = await db
    .select({ profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(eq(schema.rooms.id, roomId))
    .limit(1);
  const room = (v?.profile as { space?: { room?: { door?: unknown; welcome?: unknown } } } | undefined)?.space?.room;
  const door = DOORS.find((d) => d === room?.door) ?? null;
  const welcome = typeof room?.welcome === "string" && room.welcome.trim() ? room.welcome.trim().slice(0, 160) : null;
  return { door, welcome };
}

export async function getSettings(roomId: string): Promise<{ access: LiveAccess; media: LiveMediaPolicy; epoch: number }> {
  const db = await getDb();
  const [s] = await db.select().from(t.settings).where(eq(t.settings.roomId, roomId)).limit(1);
  if (s) return { access: s.access, media: s.media, epoch: s.epoch };
  return { access: (await spaceSpecOf(roomId)).door ?? "open", media: "open", epoch: 0 };
}

/** Owner, a co-owner/admin on the room's list, or a site admin (moderation). */
export async function canManage(user: User | null, room: RoomRef): Promise<boolean> {
  if (!user) return false;
  if (user.id === room.ownerId || user.role === "admin") return true;
  const db = await getDb();
  const [c] = await db
    .select({ u: t.coowners.userId })
    .from(t.coowners)
    .where(and(eq(t.coowners.roomId, room.id), eq(t.coowners.userId, user.id)))
    .limit(1);
  return !!c;
}

export async function requireManager(user: User | null, room: RoomRef): Promise<User> {
  if (!user) throw new HttpError(401, "Sign in required");
  if (!(await canManage(user, room))) throw new HttpError(403, "Only the owner, co-owners or admins of this room can do that");
  return user;
}

/** Rooms whose doorbell rings reach this user: the rooms they own + the rooms that list them as co-owner/admin. */
export async function bellRoomsFor(userId: string): Promise<string[]> {
  const db = await getDb();
  const own = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.ownerId, userId));
  const co = await db.select({ id: t.coowners.roomId }).from(t.coowners).where(eq(t.coowners.userId, userId));
  return [...new Set([...own.map((r) => r.id), ...co.map((r) => r.id)])];
}

/* --------------------------------------------- blocks --------------------------------------------- */

const subjUser = (id: string) => `u:${id}`;
const subjClient = (id: string) => `c:${id}`;

async function isBlocked(roomId: string, user: User | null, clientId: string): Promise<boolean> {
  const db = await getDb();
  const subjects = [subjClient(clientId), ...(user ? [subjUser(user.id)] : [])];
  const [b] = await db
    .select({ s: t.blocks.subject })
    .from(t.blocks)
    .where(and(eq(t.blocks.roomId, roomId), inArray(t.blocks.subject, subjects), or(isNull(t.blocks.until), gt(t.blocks.until, new Date()))))
    .limit(1);
  return !!b;
}

/* ------------------------------------------- presence ------------------------------------------- */

type PresRow = typeof t.presence.$inferSelect;
const g = globalThis as unknown as { __vtLiveAuth?: Map<string, { row: PresRow | null; at: number }>; __vtLivePrune?: Map<string, number> };
const authCache = (g.__vtLiveAuth ??= new Map());
const pruneAt = (g.__vtLivePrune ??= new Map());

function toParticipant(r: PresRow, hostIds: Set<string>): Participant {
  return {
    pid: r.pid,
    name: r.name,
    username: r.username,
    member: !!r.userId,
    host: !!r.userId && hostIds.has(r.userId),
    avatar: r.avatar ?? {},
    media: r.media ?? {},
    joinedAt: r.joinedAt.toISOString(),
  };
}

async function hostIdsOf(room: RoomRef): Promise<Set<string>> {
  const db = await getDb();
  const co = await db.select({ u: t.coowners.userId }).from(t.coowners).where(eq(t.coowners.roomId, room.id));
  return new Set([room.ownerId, ...co.map((c) => c.u)]);
}

/** Drop participants whose heartbeat stopped (at most every 8 s per room per instance). */
async function pruneRoom(roomId: string, force = false) {
  const now = Date.now();
  if (!force && now - (pruneAt.get(roomId) ?? 0) < 8000) return;
  pruneAt.set(roomId, now);
  const db = await getDb();
  const gone = await db
    .delete(t.presence)
    .where(and(eq(t.presence.roomId, roomId), lt(t.presence.lastSeen, new Date(now - PRESENCE_TTL_MS))))
    .returning({ pid: t.presence.pid });
  for (const p of gone) {
    authCache.delete(p.pid);
    await liveEmit("live.leave", { room: roomId }, { pid: p.pid, reason: "timeout" }, true);
  }
}

export async function roster(room: RoomRef): Promise<Participant[]> {
  await pruneRoom(room.id);
  const db = await getDb();
  const rows = await db.select().from(t.presence).where(eq(t.presence.roomId, room.id)).orderBy(t.presence.joinedAt);
  const hosts = await hostIdsOf(room);
  return rows.map((r) => toParticipant(r, hosts));
}

export async function insideCount(roomId: string): Promise<number> {
  await pruneRoom(roomId);
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(t.presence).where(eq(t.presence.roomId, roomId));
  return Number(r?.n ?? 0);
}

/** Resolve a participant token (`pid.secret`) to its presence row, or 401. Cached ~4 s per instance. */
export async function authToken(token: unknown): Promise<PresRow> {
  if (typeof token !== "string" || token.length > 120) throw new HttpError(401, "Not in this space");
  const [pid, secret] = token.split(".");
  if (!pid || !secret) throw new HttpError(401, "Not in this space");
  let c = authCache.get(pid);
  if (!c || Date.now() - c.at > 4000) {
    const db = await getDb();
    const [row] = await db.select().from(t.presence).where(eq(t.presence.pid, pid)).limit(1);
    c = { row: row ?? null, at: Date.now() };
    authCache.set(pid, c);
    if (authCache.size > 5000) authCache.clear();
  }
  if (!c.row || c.row.secretHash !== sha256(secret)) throw new HttpError(401, "Not in this space");
  return c.row;
}

/* --------------------------------------------- door --------------------------------------------- */

async function validPass(roomId: string, user: User | null, clientId: string): Promise<boolean> {
  const db = await getDb();
  const who = user ? or(eq(t.rings.clientId, clientId), eq(t.rings.userId, user.id)) : eq(t.rings.clientId, clientId);
  const [r] = await db
    .select({ id: t.rings.id })
    .from(t.rings)
    .where(and(eq(t.rings.roomId, roomId), eq(t.rings.status, "admitted"), gt(t.rings.passUntil, new Date()), who))
    .limit(1);
  return !!r;
}

export async function doorState(room: RoomRef, user: User | null, clientId: string | null): Promise<DoorState> {
  const s = await getSettings(room.id);
  const manage = await canManage(user, room);
  const spec = await spaceSpecOf(room.id);
  return {
    room: { id: room.id, slug: room.slug, name: room.name, ownerName: room.ownerName },
    welcome: spec.welcome,
    access: s.access,
    media: s.media,
    inside: await insideCount(room.id),
    canManage: manage,
    signedIn: !!user,
    viewerName: user?.displayName ?? null,
    hasPass: !!clientId && !manage && (await validPass(room.id, user, clientId)),
    blocked: !!clientId && !manage && (await isBlocked(room.id, user, clientId)),
  };
}

function iceServers(): RTCIceServerLike[] {
  const stun = (process.env.LIVE_STUN_URLS || "stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const out: RTCIceServerLike[] = [{ urls: stun }];
  // TURN is optional (strict NATs / corporate networks need it): LIVE_TURN_URLS="turn:host:3478,turns:host:5349"
  const turn = process.env.LIVE_TURN_URLS?.split(",").map((s) => s.trim()).filter(Boolean);
  if (turn?.length) out.push({ urls: turn, username: process.env.LIVE_TURN_USERNAME ?? "", credential: process.env.LIVE_TURN_CREDENTIAL ?? "" });
  return out;
}

export function guestName(v: unknown): string {
  const n = maskProfanity(cleanText(v, NAME_MAX, "Display name").replace(/\n+/g, " "));
  if (n.length < 2) throw new HttpError(400, "Display name must be at least 2 characters");
  return n;
}

/** Enter the brand space: checks the door (open / pass / host), block list, capacity; returns a participant token. */
export async function join(room: RoomRef, user: User | null, clientId: string, nameIn: unknown, ipKey: string): Promise<JoinResult> {
  limit(`live-join:${ipKey}`, 40, 60_000);
  const s = await getSettings(room.id);
  const manage = await canManage(user, room);
  if (!manage) {
    if (await isBlocked(room.id, user, clientId)) throw new HttpError(403, "The host has removed you from this space");
    if (s.access === "locked") throw new HttpError(423, "This space is locked");
    if (s.access === "ring" && !(await validPass(room.id, user, clientId))) throw new HttpError(428, "Ring the bell to enter");
  }
  await pruneRoom(room.id, true);
  const db = await getDb();
  // one seat per browser per room: replace an older tab / reconnect
  const old = await db
    .delete(t.presence)
    .where(and(eq(t.presence.roomId, room.id), eq(t.presence.clientId, clientId)))
    .returning({ pid: t.presence.pid });
  for (const o of old) {
    authCache.delete(o.pid);
    await liveEmit("live.leave", { room: room.id }, { pid: o.pid, reason: "replaced" }, true);
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(t.presence).where(eq(t.presence.roomId, room.id));
  if (Number(n) >= ROOM_CAP && !manage) throw new HttpError(503, "This space is full right now");

  const name = user ? user.displayName : guestName(nameIn);
  const pid = newId("lp");
  const secret = randomToken(18);
  const [row] = await db
    .insert(t.presence)
    .values({
      pid,
      roomId: room.id,
      secretHash: sha256(secret),
      clientId,
      userId: user?.id ?? null,
      name,
      username: user?.username ?? null,
      avatar: avatarFor(user?.id ?? clientId, name),
      media: {},
    })
    .returning();
  const hosts = await hostIdsOf(room);
  const me = toParticipant(row, hosts);
  const cursor = await liveCursor();
  await liveEmit("live.join", { room: room.id }, { p: me }, true);
  return {
    token: `${pid}.${secret}`,
    me,
    room: { id: room.id, slug: room.slug, name: room.name, ownerName: room.ownerName },
    access: s.access,
    media: s.media,
    canManage: manage,
    roster: await roster(room),
    chat: await listChat(room.id),
    ice: iceServers(),
    cursor,
  };
}

export async function leave(p: PresRow, reason = "left") {
  const db = await getDb();
  const gone = await db.delete(t.presence).where(eq(t.presence.pid, p.pid)).returning({ pid: t.presence.pid });
  authCache.delete(p.pid);
  if (gone.length) await liveEmit("live.leave", { room: p.roomId }, { pid: p.pid, reason }, true);
}

export async function beat(p: PresRow) {
  const db = await getDb();
  await db.update(t.presence).set({ lastSeen: new Date() }).where(eq(t.presence.pid, p.pid));
  await pruneRoom(p.roomId);
}

/** ~5 Hz position updates: ephemeral, dropped silently over the limit. */
export async function pose(p: PresRow, b: Record<string, unknown>): Promise<boolean> {
  try {
    limit(`live-pose:${p.pid}`, 14, 2000);
  } catch {
    return false;
  }
  const num = (v: unknown, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n * 100) / 100)) : 0;
  };
  await liveEmit("live.pose", { room: p.roomId }, { pid: p.pid, x: num(b.x, -500, 500), z: num(b.z, -500, 500), r: num(b.r, -10, 10), a: typeof b.a === "string" ? b.a.slice(0, 12) : undefined });
  return true;
}

/** Mic / camera / screen state. Joining the media mesh is capped (MEDIA_CAP) and may be host-only. */
export async function setMedia(room: RoomRef, user: User | null, p: PresRow, b: Record<string, unknown>): Promise<LiveMedia> {
  limit(`live-media:${p.pid}`, 30, 60_000);
  const sid = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9{}_-]{1,64}$/.test(v) ? v : undefined);
  const media: LiveMedia = {
    on: b.on === true,
    mic: b.on === true && b.mic === true,
    cam: b.on === true && b.cam === true,
    screen: b.on === true && b.screen === true,
    camStream: sid(b.camStream),
    screenStream: sid(b.screenStream),
  };
  if (media.on && !p.media?.on) {
    const s = await getSettings(room.id);
    if (s.media === "hosts" && !(await canManage(user, room))) throw new HttpError(403, "Only the hosts can use audio and video in this space");
    await pruneRoom(room.id);
    const db = await getDb();
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)` })
      .from(t.presence)
      .where(and(eq(t.presence.roomId, room.id), sql`(${t.presence.media}->>'on')::boolean is true`));
    if (Number(n) >= MEDIA_CAP) throw new HttpError(409, `Audio/video is full (${MEDIA_CAP} people). You can still chat.`);
  }
  const db = await getDb();
  await db.update(t.presence).set({ media, lastSeen: new Date() }).where(eq(t.presence.pid, p.pid));
  authCache.delete(p.pid);
  await liveEmit("live.media", { room: p.roomId }, { pid: p.pid, media }, true);
  return media;
}

/** WebRTC signalling: an SDP description or ICE candidate for one other participant in the same space. */
export async function signal(p: PresRow, b: Record<string, unknown>) {
  limit(`live-signal:${p.pid}`, 200, 10_000);
  const to = typeof b.to === "string" ? b.to : "";
  if (!/^lp_[a-z0-9]{6,32}$/.test(to) || to === p.pid) throw new HttpError(400, "to is required");
  const data = b.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== "object") throw new HttpError(400, "data is required");
  const json = JSON.stringify(data);
  if (json.length > 24_000) throw new HttpError(413, "Signal too large");
  const db = await getDb();
  const [peer] = await db.select({ pid: t.presence.pid }).from(t.presence).where(and(eq(t.presence.pid, to), eq(t.presence.roomId, p.roomId))).limit(1);
  if (!peer) throw new HttpError(404, "That person left");
  // descriptions are persisted (replayed after a reconnect); candidates are cheap to lose (ICE restarts cover it)
  await liveEmit("live.signal", { room: p.roomId, to }, { from: p.pid, data }, !!data.description || json.length > 6000);
}

/* ---------------------------------------------- chat ---------------------------------------------- */

export async function listChat(roomId: string): Promise<ChatMsg[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.chat)
    .where(and(eq(t.chat.roomId, roomId), isNull(t.chat.deletedAt), gt(t.chat.createdAt, new Date(Date.now() - 24 * 3600_000))))
    .orderBy(desc(t.chat.createdAt))
    .limit(CHAT_HISTORY);
  return rows.reverse().map((r) => ({ id: r.id, pid: r.pid, name: r.name, text: r.text, member: !!r.userId, createdAt: r.createdAt.toISOString() }));
}

export async function postChat(p: PresRow, textIn: unknown, ipKey: string): Promise<ChatMsg> {
  const text = maskProfanity(cleanText(textIn, CHAT_MAX, "Message").replace(/\n+/g, " "));
  limit(`live-chat:${p.pid}`, 5, 10_000, "Slow down a little — too many messages");
  limit(`live-chat-m:${p.pid}`, 30, 60_000, "Slow down a little — too many messages");
  limit(`live-chat-ip:${ipKey}`, 60, 60_000, "Slow down a little — too many messages");
  const db = await getDb();
  const [row] = await db.insert(t.chat).values({ id: newId("lc"), roomId: p.roomId, pid: p.pid, userId: p.userId, clientId: p.clientId, name: p.name, text }).returning();
  const msg: ChatMsg = { id: row.id, pid: p.pid, name: p.name, text, member: !!p.userId, createdAt: row.createdAt.toISOString() };
  await liveEmit("live.chat", { room: p.roomId }, { msg }, true);
  return msg;
}

export async function deleteChat(room: RoomRef, user: User | null, id: string) {
  await requireManager(user, room);
  const db = await getDb();
  const rows = await db.update(t.chat).set({ deletedAt: new Date() }).where(and(eq(t.chat.id, id), eq(t.chat.roomId, room.id))).returning({ id: t.chat.id });
  if (!rows.length) throw new HttpError(404, "Message not found");
  await liveEmit("live.chat_del", { room: room.id }, { id }, true);
}

export async function typing(p: PresRow) {
  try {
    limit(`live-typing:${p.pid}`, 2, 1500);
  } catch {
    return;
  }
  await liveEmit("live.typing", { room: p.roomId }, { pid: p.pid, name: p.name });
}

export async function react(p: PresRow, e: unknown) {
  if (typeof e !== "string" || !(REACTIONS as readonly string[]).includes(e)) throw new HttpError(400, "Unknown reaction");
  limit(`live-react:${p.pid}`, 8, 10_000, "Easy on the reactions");
  await liveEmit("live.react", { room: p.roomId }, { pid: p.pid, e });
}

/* -------------------------------------------- doorbell -------------------------------------------- */

const ringExpires = (created: Date) => new Date(created.getTime() + RING_TTL_MS);

export async function ring(room: RoomRef, user: User | null, clientId: string, nameIn: unknown, ipKey: string): Promise<{ id: string; key: string; expiresAt: string }> {
  limit(`live-ring:${clientId}`, 3, 2 * 60_000, "You rang a few times already. Give the host a moment.");
  limit(`live-ring-ip:${ipKey}`, 12, 10 * 60_000, "Too many rings from this network. Try again later.");
  limit(`live-ring-room:${room.id}`, 40, 10 * 60_000, "This doorbell is very busy. Try again in a few minutes.");
  if (await isBlocked(room.id, user, clientId)) throw new HttpError(403, "The host has removed you from this space");
  const s = await getSettings(room.id);
  if (s.access === "locked") throw new HttpError(423, "This space is locked. The host is not taking visitors right now.");
  const name = user ? user.displayName : guestName(nameIn);
  const db = await getDb();
  // one pending ring per browser per room: cancel the older one
  await db
    .update(t.rings)
    .set({ status: "cancelled", decidedAt: new Date() })
    .where(and(eq(t.rings.roomId, room.id), eq(t.rings.clientId, clientId), eq(t.rings.status, "pending")));
  const id = newId("ring");
  const key = randomToken(16);
  const [row] = await db.insert(t.rings).values({ id, roomId: room.id, secretHash: sha256(key), clientId, userId: user?.id ?? null, name }).returning();
  const info: RingInfo = {
    id,
    roomId: room.id,
    roomSlug: room.slug,
    roomName: room.name,
    name,
    member: !!user,
    createdAt: row.createdAt.toISOString(),
    expiresAt: ringExpires(row.createdAt).toISOString(),
  };
  await liveEmit("live.ring", { mgr: room.id }, { ring: info }, true);
  return { id, key, expiresAt: info.expiresAt };
}

type RingRow = typeof t.rings.$inferSelect;
function effectiveStatus(r: RingRow): t.RingStatus {
  if (r.status === "pending" && Date.now() > ringExpires(r.createdAt).getTime()) return "expired";
  return r.status;
}

export async function ringByKey(id: unknown, key: unknown): Promise<RingRow> {
  if (typeof id !== "string" || typeof key !== "string" || id.length > 64 || key.length > 64) throw new HttpError(400, "ring and key are required");
  const db = await getDb();
  const [r] = await db.select().from(t.rings).where(eq(t.rings.id, id)).limit(1);
  if (!r || r.secretHash !== sha256(key)) throw new HttpError(404, "Ring not found");
  return r;
}

export async function ringStatus(id: unknown, key: unknown) {
  const r = await ringByKey(id, key);
  return { id: r.id, status: effectiveStatus(r), expiresAt: ringExpires(r.createdAt).toISOString() };
}

export async function cancelRing(id: unknown, key: unknown) {
  const r = await ringByKey(id, key);
  if (effectiveStatus(r) !== "pending") return;
  const db = await getDb();
  await db.update(t.rings).set({ status: "cancelled", decidedAt: new Date() }).where(eq(t.rings.id, r.id));
  const room = await roomById(r.roomId);
  await liveEmit("live.ring_answer", { mgr: r.roomId, ring: r.id }, { id: r.id, status: "cancelled", roomSlug: room.slug }, true);
}

/** LET IN / DECLINE from the owner pop-up. */
export async function answerRing(user: User | null, id: unknown, admit: boolean) {
  if (typeof id !== "string" || id.length > 64) throw new HttpError(400, "ring is required");
  const db = await getDb();
  const [r] = await db.select().from(t.rings).where(eq(t.rings.id, id)).limit(1);
  if (!r) throw new HttpError(404, "Ring not found");
  const room = await roomById(r.roomId);
  const me = await requireManager(user, room);
  const st = effectiveStatus(r);
  if (st !== "pending") return { status: st, already: true };
  const status: t.RingStatus = admit ? "admitted" : "declined";
  const done = await db
    .update(t.rings)
    .set({ status, decidedBy: me.id, decidedAt: new Date(), passUntil: admit ? new Date(Date.now() + PASS_MS) : null })
    .where(and(eq(t.rings.id, r.id), eq(t.rings.status, "pending")))
    .returning({ id: t.rings.id });
  if (!done.length) return { status: "pending" as const, already: true };
  await liveEmit("live.ring_answer", { mgr: r.roomId, ring: r.id }, { id: r.id, status, by: me.displayName, roomSlug: room.slug, name: r.name }, true);
  return { status, already: false };
}

/** Pending rings for the rooms this user manages (the pop-up's initial state after a page load). */
export async function pendingRingsFor(user: User): Promise<RingInfo[]> {
  const ids = await bellRoomsFor(user.id);
  if (!ids.length) return [];
  const db = await getDb();
  const rows = await db
    .select({ r: t.rings, slug: schema.rooms.slug, profile: schema.roomVersions.profile })
    .from(t.rings)
    .innerJoin(schema.rooms, eq(schema.rooms.id, t.rings.roomId))
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(inArray(t.rings.roomId, ids), eq(t.rings.status, "pending"), gt(t.rings.createdAt, new Date(Date.now() - RING_TTL_MS))))
    .orderBy(desc(t.rings.createdAt))
    .limit(10);
  return rows.map(({ r, slug, profile }) => ({
    id: r.id,
    roomId: r.roomId,
    roomSlug: slug,
    roomName: profile.name,
    name: r.name,
    member: !!r.userId,
    createdAt: r.createdAt.toISOString(),
    expiresAt: ringExpires(r.createdAt).toISOString(),
  }));
}

/* ------------------------------------------- moderation ------------------------------------------- */

export async function setAccess(room: RoomRef, user: User | null, b: Record<string, unknown>) {
  const me = await requireManager(user, room);
  const cur = await getSettings(room.id);
  const access = (["open", "ring", "locked"] as const).find((a) => a === b.access) ?? cur.access;
  const media = (["open", "hosts"] as const).find((a) => a === b.media) ?? cur.media;
  const db = await getDb();
  await db
    .insert(t.settings)
    .values({ roomId: room.id, access, media, updatedBy: me.id })
    .onConflictDoUpdate({ target: t.settings.roomId, set: { access, media, updatedBy: me.id, updatedAt: new Date() } });
  await liveEmit("live.settings", { room: room.id }, { access, media, by: me.displayName }, true);
  await liveEmit("live.settings", { mgr: room.id }, { access, media, roomSlug: room.slug, by: me.displayName });
  return { access, media };
}

async function findPresence(roomId: string, pid: unknown): Promise<PresRow> {
  if (typeof pid !== "string") throw new HttpError(400, "pid is required");
  const db = await getDb();
  const [p] = await db.select().from(t.presence).where(and(eq(t.presence.pid, pid), eq(t.presence.roomId, roomId))).limit(1);
  if (!p) throw new HttpError(404, "That person already left");
  return p;
}

/** Kick (10-minute ban) or block (until unblocked) a participant. Hosts cannot be removed. */
export async function removeParticipant(room: RoomRef, user: User | null, pidIn: unknown, mode: "kick" | "block") {
  const me = await requireManager(user, room);
  const p = await findPresence(room.id, pidIn);
  if (p.userId && (await hostIdsOf(room)).has(p.userId)) throw new HttpError(400, "Hosts cannot be removed");
  const db = await getDb();
  const until = mode === "kick" ? new Date(Date.now() + KICK_MS) : null;
  const subjects = [subjClient(p.clientId), ...(p.userId ? [subjUser(p.userId)] : [])];
  for (const subject of subjects)
    await db
      .insert(t.blocks)
      .values({ roomId: room.id, subject, name: p.name, until, createdBy: me.id })
      .onConflictDoUpdate({ target: [t.blocks.roomId, t.blocks.subject], set: { until, name: p.name, createdBy: me.id, createdAt: new Date() } });
  // an admit pass does not survive a kick
  await db
    .update(t.rings)
    .set({ passUntil: new Date() })
    .where(and(eq(t.rings.roomId, room.id), or(eq(t.rings.clientId, p.clientId), p.userId ? eq(t.rings.userId, p.userId) : sql`false`)));
  await liveEmit("live.kicked", { room: room.id }, { pid: p.pid, reason: mode }, true);
  await leave(p, mode);
}

export async function listBlocks(room: RoomRef, user: User | null) {
  await requireManager(user, room);
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.blocks)
    .where(and(eq(t.blocks.roomId, room.id), or(isNull(t.blocks.until), gt(t.blocks.until, new Date()))))
    .orderBy(desc(t.blocks.createdAt));
  return rows.map((r) => ({ subject: r.subject, name: r.name, until: r.until?.toISOString() ?? null, createdAt: r.createdAt.toISOString() }));
}

export async function unblock(room: RoomRef, user: User | null, subject: unknown) {
  await requireManager(user, room);
  if (typeof subject !== "string") throw new HttpError(400, "subject is required");
  const db = await getDb();
  await db.delete(t.blocks).where(and(eq(t.blocks.roomId, room.id), eq(t.blocks.subject, subject)));
}

/** End the meeting: everyone (but the person ending it) is sent back to the room view; admit passes end too. */
export async function endMeeting(room: RoomRef, user: User | null, keepPid?: string) {
  const me = await requireManager(user, room);
  const db = await getDb();
  const rows = await db.delete(t.presence).where(and(eq(t.presence.roomId, room.id), keepPid ? sql`${t.presence.pid} <> ${keepPid}` : sql`true`)).returning({ pid: t.presence.pid });
  for (const r of rows) authCache.delete(r.pid);
  await db.update(t.rings).set({ passUntil: new Date() }).where(and(eq(t.rings.roomId, room.id), eq(t.rings.status, "admitted"), gt(t.rings.passUntil, new Date())));
  await db
    .insert(t.settings)
    .values({ roomId: room.id, epoch: 1, updatedBy: me.id })
    .onConflictDoUpdate({ target: t.settings.roomId, set: { epoch: sql`${t.settings.epoch} + 1`, updatedBy: me.id, updatedAt: new Date() } });
  await liveEmit("live.ended", { room: room.id }, { by: me.displayName, keep: keepPid ?? null }, true);
}

/* -------------------------------------------- co-owners -------------------------------------------- */

export async function listCoowners(room: RoomRef) {
  const db = await getDb();
  const rows = await db
    .select({ c: t.coowners, username: schema.users.username, displayName: schema.users.displayName })
    .from(t.coowners)
    .innerJoin(schema.users, eq(schema.users.id, t.coowners.userId))
    .where(eq(t.coowners.roomId, room.id))
    .orderBy(t.coowners.createdAt);
  return rows.map((r) => ({ userId: r.c.userId, username: r.username, displayName: r.displayName, role: r.c.role, createdAt: r.c.createdAt.toISOString() }));
}

/** Only the owner (or a site admin) edits the co-owner list. */
async function requireOwner(user: User | null, room: RoomRef): Promise<User> {
  if (!user) throw new HttpError(401, "Sign in required");
  if (user.id !== room.ownerId && user.role !== "admin") throw new HttpError(403, "Only the owner can change co-owners");
  return user;
}

export async function addCoowner(room: RoomRef, user: User | null, usernameIn: unknown, roleIn: unknown) {
  const me = await requireOwner(user, room);
  const username = typeof usernameIn === "string" ? usernameIn.trim().replace(/^@/, "").toLowerCase() : "";
  if (!username || username.length > 60) throw new HttpError(400, "Username is required");
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(sql`lower(${schema.users.username})`, username)).limit(1);
  if (!u) throw new HttpError(404, `No member called @${username}`);
  if (u.id === room.ownerId) throw new HttpError(400, "That is the owner");
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(t.coowners).where(eq(t.coowners.roomId, room.id));
  if (Number(n) >= 12) throw new HttpError(400, "At most 12 co-owners per room");
  const role = roleIn === "admin" ? "admin" : "coowner";
  await db
    .insert(t.coowners)
    .values({ roomId: room.id, userId: u.id, role, addedBy: me.id })
    .onConflictDoUpdate({ target: [t.coowners.roomId, t.coowners.userId], set: { role } });
  await liveEmit("live.coowners", { mgr: room.id }, { roomSlug: room.slug });
  return listCoowners(room);
}

export async function removeCoowner(room: RoomRef, user: User | null, userId: unknown) {
  await requireOwner(user, room);
  if (typeof userId !== "string") throw new HttpError(400, "userId is required");
  const db = await getDb();
  await db.delete(t.coowners).where(and(eq(t.coowners.roomId, room.id), eq(t.coowners.userId, userId)));
  await liveEmit("live.coowners", { mgr: room.id }, { roomSlug: room.slug });
  return listCoowners(room);
}

/** Live rooms this user can manage (dashboard): owned + co-owned (site admins: all, for moderation). */
export async function managedRooms(user: User): Promise<{ id: string; slug: string; name: string; owner: boolean; access: LiveAccess; media: LiveMediaPolicy }[]> {
  const db = await getDb();
  const ids = user.role === "admin" ? null : await bellRoomsFor(user.id);
  if (ids && !ids.length) return [];
  const rows = await db
    .select({ id: schema.rooms.id, slug: schema.rooms.slug, ownerId: schema.rooms.ownerId, profile: schema.roomVersions.profile, s: t.settings })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .leftJoin(t.settings, eq(t.settings.roomId, schema.rooms.id))
    .where(ids ? inArray(schema.rooms.id, ids) : sql`${schema.rooms.gridX} is not null`)
    .orderBy(schema.rooms.slug);
  return rows
    .map((r) => ({ id: r.id, slug: r.slug, name: r.profile.name, owner: r.ownerId === user.id, access: r.s?.access ?? DOORS.find((d) => d === (r.profile as { space?: { room?: { door?: unknown } } }).space?.room?.door) ?? "open", media: r.s?.media ?? "open" }))
    .sort((a, b) => Number(b.owner) - Number(a.owner));
}
