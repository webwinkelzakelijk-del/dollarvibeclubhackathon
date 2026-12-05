import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { HttpError } from "@/lib/auth";
import { sha256 } from "@/lib/crypto";

export type RoomRef = { id: string; slug: string; ownerId: string; name: string; ownerName: string };

/** A live (approved + placed) room by slug, or 404. */
export async function liveRoomBySlug(slug: unknown): Promise<RoomRef> {
  if (typeof slug !== "string" || !slug || slug.length > 120) throw new HttpError(400, "room is required");
  const db = await getDb();
  const [r] = await db
    .select({ room: schema.rooms, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.gridX)))
    .limit(1);
  if (!r) throw new HttpError(404, "Room not found");
  return { id: r.room.id, slug: r.room.slug, ownerId: r.room.ownerId, name: r.profile.name, ownerName: r.profile.ownerName };
}

export function isModerator(user: User | null, room: RoomRef): boolean {
  return !!user && (user.role === "admin" || user.id === room.ownerId);
}

export function ipHash(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = fwd || req.headers.get("x-real-ip") || "local";
  return sha256(`vt-community:${ip}`).slice(0, 32);
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const v = await req.json().catch(() => null);
    if (!v || typeof v !== "object") throw new HttpError(400, "Invalid JSON body");
    return v as Record<string, unknown>;
  }
  return Object.fromEntries((await req.formData()).entries());
}

export function cleanClientId(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(v) ? v : null;
}

/** Collapse whitespace, strip control chars, enforce a length. */
export function cleanText(v: unknown, max: number, field: string, { required = true } = {}): string {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";
  if (required && !s) throw new HttpError(400, `${field} is required`);
  if (s.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return s;
}

/* Basic profanity filter: masks common slurs/swears, keeps the first letter ("f***"). */
const BAD = [
  "fuck", "fucker", "fucking", "motherfucker", "shit", "bullshit", "bitch", "bastard", "asshole", "dick", "cunt", "cock",
  "pussy", "whore", "slut", "fag", "faggot", "retard", "nigger", "nigga", "twat", "wanker", "prick", "douche", "kys",
];
const BAD_RE = new RegExp(String.raw`\b(${BAD.join("|")})(s|es|ed|ing|er|ers)?\b`, "gi");
export function maskProfanity(s: string): string {
  return s.replace(BAD_RE, (m) => m[0] + "*".repeat(m.length - 1));
}

export function intIn(v: unknown, min: number, max: number, field: string): number {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field} must be a whole number between ${min} and ${max}`);
  return n;
}
