import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { discoveryBookmarks, discoveryCollectionItems, discoveryCollections } from "@/db/schema-discovery";
import { HttpError } from "@/lib/auth";
import { newId } from "@/lib/crypto";
import { emitEvent } from "@/lib/events";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";

/* ---------------------------------- bookmarks --------------------------------- */

async function roomIdForSlug(slug: string): Promise<string> {
  const db = await getDb();
  const [r] = await db.select({ id: schema.rooms.id }).from(schema.rooms).where(eq(schema.rooms.slug, slug)).limit(1);
  if (!r) throw new HttpError(404, "Room not found");
  return r.id;
}

export async function listBookmarkSlugs(user: User): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ slug: schema.rooms.slug })
    .from(discoveryBookmarks)
    .innerJoin(schema.rooms, eq(schema.rooms.id, discoveryBookmarks.roomId))
    .where(eq(discoveryBookmarks.userId, user.id))
    .orderBy(desc(discoveryBookmarks.createdAt));
  return rows.map((r) => r.slug);
}

export async function setBookmark(user: User, slug: string, on: boolean): Promise<string[]> {
  const db = await getDb();
  const roomId = await roomIdForSlug(slug);
  if (on) await db.insert(discoveryBookmarks).values({ userId: user.id, roomId }).onConflictDoNothing();
  else await db.delete(discoveryBookmarks).where(and(eq(discoveryBookmarks.userId, user.id), eq(discoveryBookmarks.roomId, roomId)));
  return listBookmarkSlugs(user);
}

/* --------------------------------- collections -------------------------------- */

export const CollectionInput = z.object({
  name: z.string().trim().min(1, "Give the collection a name").max(60),
  description: z.string().trim().max(280).default(""),
  slugs: z.array(z.string().max(80)).max(50).default([]),
});

export type CollectionSummary = {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  isMine: boolean;
  slugs: string[];
  updatedAt: string;
};

export type PublicCollection = CollectionSummary & { rooms: LiveRoom[]; missing: number };

async function itemsFor(ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const db = await getDb();
  const rows = await db
    .select({ cid: discoveryCollectionItems.collectionId, slug: schema.rooms.slug })
    .from(discoveryCollectionItems)
    .innerJoin(schema.rooms, eq(schema.rooms.id, discoveryCollectionItems.roomId))
    .where(inArray(discoveryCollectionItems.collectionId, ids))
    .orderBy(asc(discoveryCollectionItems.position), asc(discoveryCollectionItems.addedAt));
  for (const r of rows) out.get(r.cid)?.push(r.slug);
  return out;
}

export async function listMyCollections(user: User): Promise<CollectionSummary[]> {
  const db = await getDb();
  const rows = await db.select().from(discoveryCollections).where(eq(discoveryCollections.ownerId, user.id)).orderBy(desc(discoveryCollections.updatedAt));
  const items = await itemsFor(rows.map((r) => r.id));
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    ownerName: user.displayName,
    isMine: true,
    slugs: items.get(c.id) ?? [],
    updatedAt: c.updatedAt.toISOString(),
  }));
}

async function ownCollection(user: User, id: string) {
  const db = await getDb();
  const [c] = await db.select().from(discoveryCollections).where(eq(discoveryCollections.id, id)).limit(1);
  if (!c) throw new HttpError(404, "Collection not found");
  if (c.ownerId !== user.id && user.role !== "admin") throw new HttpError(403, "Not your collection");
  return c;
}

export async function createCollection(user: User, input: unknown): Promise<CollectionSummary> {
  const parsed = CollectionInput.safeParse(input);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid collection");
  const { name, description, slugs } = parsed.data;
  const db = await getDb();
  const [c] = await db.insert(discoveryCollections).values({ id: newId("col"), ownerId: user.id, name, description }).returning();
  if (slugs.length) await addItems(user, c.id, slugs);
  await emitEvent("discovery.collection_created", null, { id: c.id, name, owner: user.displayName, count: slugs.length });
  return (await listMyCollections(user)).find((x) => x.id === c.id)!;
}

export async function updateCollection(user: User, id: string, input: { name?: unknown; description?: unknown }): Promise<void> {
  await ownCollection(user, id);
  const patch = CollectionInput.pick({ name: true, description: true }).partial().safeParse(input);
  if (!patch.success) throw new HttpError(400, patch.error.issues[0]?.message ?? "Invalid collection");
  const db = await getDb();
  await db
    .update(discoveryCollections)
    .set({ ...patch.data, updatedAt: new Date() })
    .where(eq(discoveryCollections.id, id));
}

export async function deleteCollection(user: User, id: string): Promise<void> {
  await ownCollection(user, id);
  const db = await getDb();
  await db.delete(discoveryCollections).where(eq(discoveryCollections.id, id));
}

export async function addItems(user: User, id: string, slugs: string[]): Promise<string[]> {
  await ownCollection(user, id);
  const db = await getDb();
  const rooms = slugs.length ? await db.select({ id: schema.rooms.id, slug: schema.rooms.slug }).from(schema.rooms).where(inArray(schema.rooms.slug, slugs)) : [];
  if (!rooms.length) throw new HttpError(404, "Room not found");
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${discoveryCollectionItems.position}), 0)` })
    .from(discoveryCollectionItems)
    .where(eq(discoveryCollectionItems.collectionId, id));
  let pos = Number(max);
  const order = new Map(slugs.map((s, i) => [s, i]));
  rooms.sort((a, b) => order.get(a.slug)! - order.get(b.slug)!);
  await db
    .insert(discoveryCollectionItems)
    .values(rooms.map((r) => ({ collectionId: id, roomId: r.id, position: ++pos })))
    .onConflictDoNothing();
  await db.update(discoveryCollections).set({ updatedAt: new Date() }).where(eq(discoveryCollections.id, id));
  return (await itemsFor([id])).get(id) ?? [];
}

export async function removeItem(user: User, id: string, slug: string): Promise<string[]> {
  await ownCollection(user, id);
  const roomId = await roomIdForSlug(slug);
  const db = await getDb();
  await db.delete(discoveryCollectionItems).where(and(eq(discoveryCollectionItems.collectionId, id), eq(discoveryCollectionItems.roomId, roomId)));
  await db.update(discoveryCollections).set({ updatedAt: new Date() }).where(eq(discoveryCollections.id, id));
  return (await itemsFor([id])).get(id) ?? [];
}

/** Public view: collection + its rooms that are currently live (drafts/unplaced rooms are never exposed). */
export async function getPublicCollection(id: string, viewer: User | null): Promise<PublicCollection | null> {
  const db = await getDb();
  const [row] = await db
    .select({ c: discoveryCollections, ownerName: schema.users.displayName })
    .from(discoveryCollections)
    .innerJoin(schema.users, eq(schema.users.id, discoveryCollections.ownerId))
    .where(eq(discoveryCollections.id, id))
    .limit(1);
  if (!row) return null;
  const isMine = viewer?.id === row.c.ownerId;
  if (!row.c.isPublic && !isMine) return null;
  const slugs = (await itemsFor([id])).get(id) ?? [];
  const live = new Map((await listLiveRooms()).map((r) => [r.slug, r]));
  const rooms = slugs.map((s) => live.get(s)).filter((r): r is LiveRoom => Boolean(r));
  return {
    id: row.c.id,
    name: row.c.name,
    description: row.c.description,
    ownerName: row.ownerName,
    isMine,
    slugs: rooms.map((r) => r.slug),
    updatedAt: row.c.updatedAt.toISOString(),
    rooms,
    missing: slugs.length - rooms.length,
  };
}
