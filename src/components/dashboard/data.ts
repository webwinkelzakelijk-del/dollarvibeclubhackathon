import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { getRoomByOwner, listReviewQueue, listVersionsForOwner } from "@/lib/rooms";
import { plansFor, plotRequestsFor } from "@/lib/business/server";
import { toRoomDTO, toVersionDTO, type ApiKeyDTO, type DraftsDTO, type PersonDTO, type QueueItemDTO, type ReviewedItemDTO } from "./dto";

/** Server-side loaders for Lane D pages and APIs. All room state goes through src/lib/rooms.ts. */

export async function loadDrafts(user: User): Promise<DraftsDTO> {
  const [room, versions] = await Promise.all([getRoomByOwner(user.id), listVersionsForOwner(user.id)]);
  return { room: room ? toRoomDTO(room) : null, versions: versions.map(toVersionDTO) };
}

export async function loadApiKeys(user: User): Promise<ApiKeyDTO[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.userId, user.id), isNull(schema.apiKeys.revokedAt)))
    .orderBy(desc(schema.apiKeys.createdAt));
  return rows.map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    createdAt: k.createdAt.toISOString(),
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function revokeApiKey(user: User, id: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db
    .update(schema.apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.apiKeys.id, id), eq(schema.apiKeys.userId, user.id), isNull(schema.apiKeys.revokedAt)))
    .returning({ id: schema.apiKeys.id });
  return rows.length > 0;
}

async function people(ids: (string | null | undefined)[]): Promise<Map<string, PersonDTO>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  if (!uniq.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: schema.users.id, username: schema.users.username, displayName: schema.users.displayName })
    .from(schema.users)
    .where(inArray(schema.users.id, uniq));
  return new Map(rows.map((r) => [r.id, r]));
}

export async function loadQueue(): Promise<QueueItemDTO[]> {
  const rows = await listReviewQueue();
  const [owners, plans, requests] = await Promise.all([
    people(rows.map((r) => r.room.ownerId)),
    plansFor([...new Set(rows.map((r) => r.room.ownerId))]),
    plotRequestsFor(rows.map((r) => r.room.id)),
  ]);
  const liveIds = rows.map((r) => r.room.approvedVersionId).filter((x): x is string => !!x);
  const live = new Map<string, number>();
  if (liveIds.length) {
    const db = await getDb();
    const lv = await db
      .select({ id: schema.roomVersions.id, version: schema.roomVersions.version })
      .from(schema.roomVersions)
      .where(inArray(schema.roomVersions.id, liveIds));
    for (const v of lv) live.set(v.id, v.version);
  }
  return rows.map(({ room, version }) => ({
    room: toRoomDTO(room),
    version: toVersionDTO(version),
    owner: owners.get(room.ownerId) ?? null,
    liveVersion: room.approvedVersionId ? (live.get(room.approvedVersionId) ?? null) : null,
    plan: plans.get(room.ownerId) ?? null,
    plotRequest: (() => {
      const r = requests.get(room.id);
      return r ? { x: r.x, y: r.y, size: r.size } : null;
    })(),
  }));
}

export async function loadRecentlyReviewed(limit = 12): Promise<ReviewedItemDTO[]> {
  const db = await getDb();
  const rows = await db
    .select({ room: schema.rooms, version: schema.roomVersions })
    .from(schema.roomVersions)
    .innerJoin(schema.rooms, eq(schema.rooms.id, schema.roomVersions.roomId))
    .where(and(isNotNull(schema.roomVersions.reviewedBy), eq(schema.rooms.isSeed, false)))
    .orderBy(desc(schema.roomVersions.reviewedAt))
    .limit(limit);
  const ppl = await people([...rows.map((r) => r.room.ownerId), ...rows.map((r) => r.version.reviewedBy)]);
  return rows.map(({ room, version }) => ({
    room: toRoomDTO(room),
    version: toVersionDTO(version),
    owner: ppl.get(room.ownerId) ?? null,
    reviewer: version.reviewedBy ? (ppl.get(version.reviewedBy) ?? null) : null,
  }));
}

/** Cells already taken on the world grid (placed rooms), for the admin slot picker. */
export async function loadOccupied(): Promise<{ x: number; y: number; name: string; color: string | null }[]> {
  const db = await getDb();
  const rows = await db
    .select({ x: schema.rooms.gridX, y: schema.rooms.gridY, slug: schema.rooms.slug, profile: schema.roomVersions.profile })
    .from(schema.rooms)
    .leftJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(isNotNull(schema.rooms.gridX));
  return rows.map((r) => ({ x: r.x!, y: r.y!, name: r.profile?.name ?? r.slug, color: r.profile?.brand?.primary ?? null }));
}
