import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { RoomVersion, User } from "@/db/schema";
import { agentLiveShares } from "@/db/schema-agents";
import { HttpError } from "@/lib/auth";
import { randomToken, sha256 } from "@/lib/crypto";
import { listVersionsForOwner, getRoomByOwner, openSlots } from "@/lib/rooms";
import { rateLimit } from "@/lib/business/server";
import { listSteps, type StepDTO } from "./steps";
import { getExtras } from "./extras";

/**
 * F-4 LIVE BUILD state + share links.
 * Drafts stay private: the live view is for the owner and admins, plus anyone holding a share link the
 * OWNER minted (unguessable, expires in 24 h, revocable). It never reaches the public world map.
 */

export type LiveState = {
  owner: { displayName: string; username: string };
  room: { slug: string; live: boolean; grid: { x: number; y: number } | null } | null;
  /** Where the room will land once approved (first open slot), for the in-world hologram. */
  draftPlot: { x: number; y: number } | null;
  latest: {
    versionId: string;
    version: number;
    status: RoomVersion["status"];
    source: RoomVersion["source"];
    name: string;
    tagline: string;
    category: string;
    brand: { primary: string; accent?: string } | null;
    sign: string;
    floors: number;
    style: string | null;
    artUrl: string;
    updatedAt: string;
  } | null;
  extras: { links: number; downloads: number; hours: boolean; dirty: boolean };
  steps: StepDTO[];
  agentActive: boolean;
  share: { expiresAt: string } | null;
};

const SHARE_TTL_MS = 24 * 60 * 60_000;

export async function liveState(owner: User, artBase: (versionId: string) => string): Promise<LiveState> {
  const [versions, room, steps, extras, slots] = await Promise.all([listVersionsForOwner(owner.id), getRoomByOwner(owner.id), listSteps(owner.id, 0, 60), getExtras(owner), openSlots().catch(() => [] as [number, number][])]);
  const v = versions[0] ?? null;
  const share = await activeShare(owner.id);
  const live = !!room?.approvedVersionId && room.gridX != null;
  const last = steps[steps.length - 1];
  return {
    owner: { displayName: owner.displayName, username: owner.username },
    room: room ? { slug: room.slug, live, grid: room.gridX != null && room.gridY != null ? { x: room.gridX, y: room.gridY } : null } : null,
    draftPlot: live && room?.gridX != null && room.gridY != null ? { x: room.gridX, y: room.gridY } : slots[0] ? { x: slots[0][0], y: slots[0][1] } : null,
    latest: v
      ? {
          versionId: v.id,
          version: v.version,
          status: v.status,
          source: v.source,
          name: v.profile.name,
          tagline: v.profile.tagline,
          category: v.profile.category,
          brand: v.profile.brand ? { primary: v.profile.brand.primary, accent: v.profile.brand.accent } : null,
          sign: v.profile.building?.signText ?? v.profile.name,
          floors: v.profile.building?.floors ?? 2,
          style: v.profile.building?.style ?? null,
          artUrl: artBase(v.id),
          updatedAt: v.createdAt.toISOString(),
        }
      : null,
    extras: { links: extras.links.length, downloads: extras.downloads.length, hours: !!extras.hours, dirty: extras.dirty },
    steps,
    agentActive: !!last && Date.now() - Date.parse(last.at) < 10 * 60_000,
    share: share ? { expiresAt: share.expiresAt.toISOString() } : null,
  };
}

async function activeShare(ownerId: string) {
  const db = await getDb();
  const [s] = await db
    .select()
    .from(agentLiveShares)
    .where(and(eq(agentLiveShares.ownerId, ownerId), isNull(agentLiveShares.revokedAt), gt(agentLiveShares.expiresAt, new Date())))
    .limit(1);
  return s ?? null;
}

/** Mint a fresh share link (revokes the previous one). Returns the raw token once. */
export async function createShare(owner: User): Promise<{ token: string; expiresAt: string }> {
  rateLimit(`agents:share:${owner.id}`, 20, 60 * 60_000);
  await revokeShares(owner);
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + SHARE_TTL_MS);
  const db = await getDb();
  await db.insert(agentLiveShares).values({ tokenHash: sha256("live:" + token), ownerId: owner.id, expiresAt });
  return { token, expiresAt: expiresAt.toISOString() };
}

export async function revokeShares(owner: User): Promise<void> {
  const db = await getDb();
  await db.update(agentLiveShares).set({ revokedAt: new Date() }).where(and(eq(agentLiveShares.ownerId, owner.id), isNull(agentLiveShares.revokedAt)));
}

/** Resolve a share token to its owner (null when unknown, expired or revoked). */
export async function ownerFromShare(token: string | null | undefined): Promise<User | null> {
  if (!token || !/^[\w-]{20,64}$/.test(token)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ user: schema.users })
    .from(agentLiveShares)
    .innerJoin(schema.users, eq(schema.users.id, agentLiveShares.ownerId))
    .where(and(eq(agentLiveShares.tokenHash, sha256("live:" + token)), isNull(agentLiveShares.revokedAt), gt(agentLiveShares.expiresAt, new Date())))
    .limit(1);
  return row?.user ?? null;
}

/**
 * Who may watch whose build: the signed-in owner (own build), an admin (?owner=<username>), or a share-token holder.
 * Throws 401/404 otherwise.
 */
export async function resolveWatch(viewer: User | null, opts: { token?: string | null; owner?: string | null }): Promise<{ owner: User; via: "owner" | "admin" | "share" }> {
  if (opts.token) {
    const o = await ownerFromShare(opts.token);
    if (!o) throw new HttpError(404, "This live-build link has expired or was revoked. Ask the owner for a new one.");
    return { owner: o, via: "share" };
  }
  if (!viewer) throw new HttpError(401, "Sign in to watch your live build.");
  if (opts.owner && viewer.role === "admin" && opts.owner !== viewer.username) {
    const db = await getDb();
    const [o] = await db.select().from(schema.users).where(eq(schema.users.username, opts.owner)).limit(1);
    if (!o) throw new HttpError(404, "No such member.");
    return { owner: o, via: "admin" };
  }
  return { owner: viewer, via: "owner" };
}
