import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Mainframe, Profile } from "@/lib/profile";
import { towerTiles } from "@/lib/room-template";

/** A live room as the share renderers need it (no art bytes). */
export type ShareRoom = {
  id: string;
  slug: string;
  x: number;
  y: number;
  versionId: string;
  artKind: "svg" | "png";
  /** content hash: art URLs with ?h= are served immutable */
  artHash: string | null;
  profile: Profile;
  mainframe: Mainframe;
  netVotes: number;
  tiles: number;
};

export type RoomArt = { kind: "svg"; svg: string } | { kind: "png"; png: Buffer };

async function tallies(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ roomId: schema.votes.roomId, net: sql<number>`coalesce(sum(${schema.votes.value}), 0)` })
    .from(schema.votes)
    .where(inArray(schema.votes.roomId, ids))
    .groupBy(schema.votes.roomId);
  return new Map(rows.map((r) => [r.roomId, Number(r.net)]));
}

const cols = {
  id: schema.rooms.id,
  slug: schema.rooms.slug,
  x: schema.rooms.gridX,
  y: schema.rooms.gridY,
  versionId: schema.roomVersions.id,
  artKind: schema.roomVersions.artKind,
  artHash: schema.roomVersions.artHash,
  profile: schema.roomVersions.profile,
  mainframe: schema.roomVersions.mainframe,
};

type Row = { id: string; slug: string; x: number | null; y: number | null; versionId: string; artKind: "svg" | "png"; artHash: string | null; profile: Profile; mainframe: Mainframe };

function toShare(r: Row, net: number): ShareRoom {
  return { ...r, x: r.x!, y: r.y!, netVotes: net, tiles: towerTiles(net) };
}

/** Every approved, placed room — metadata only (art is fetched separately, only for what is drawn). */
export async function listShareRooms(): Promise<ShareRoom[]> {
  const db = await getDb();
  const rows = (await db
    .select(cols)
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(isNotNull(schema.rooms.gridX))) as Row[];
  const net = await tallies(rows.map((r) => r.id));
  return rows.map((r) => toShare(r, net.get(r.id) ?? 0));
}

export async function getShareRoom(slug: string): Promise<ShareRoom | null> {
  const db = await getDb();
  const [r] = (await db
    .select(cols)
    .from(schema.rooms)
    .innerJoin(schema.roomVersions, eq(schema.roomVersions.id, schema.rooms.approvedVersionId))
    .where(and(eq(schema.rooms.slug, slug), isNotNull(schema.rooms.gridX)))
    .limit(1)) as Row[];
  if (!r) return null;
  const net = await tallies([r.id]);
  return toShare(r, net.get(r.id) ?? 0);
}

/** Art for approved versions only (callers pass versionIds of live rooms). */
export async function loadArt(versionIds: string[]): Promise<Map<string, RoomArt>> {
  if (!versionIds.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: schema.roomVersions.id, kind: schema.roomVersions.artKind, svg: schema.roomVersions.artSvg, png: schema.roomVersions.artPng })
    .from(schema.roomVersions)
    .innerJoin(schema.rooms, eq(schema.rooms.approvedVersionId, schema.roomVersions.id))
    .where(inArray(schema.roomVersions.id, versionIds));
  const out = new Map<string, RoomArt>();
  for (const r of rows) {
    if (r.kind === "png" && r.png) out.set(r.id, { kind: "png", png: r.png });
    else if (r.svg) out.set(r.id, { kind: "svg", svg: r.svg });
  }
  return out;
}

/** Content signature of the whole world (positions, versions, tower heights) for cache keys. */
export function worldSignature(rooms: ShareRoom[]): string {
  return rooms
    .map((r) => `${r.slug}@${r.x},${r.y}:${r.versionId}:${r.tiles}`)
    .sort()
    .join("|");
}
