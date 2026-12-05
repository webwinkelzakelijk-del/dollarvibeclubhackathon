import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { RoomVersion } from "@/db/schema";
import { sha256 } from "./crypto";

/**
 * Room-art level of detail (performance).
 *  - Every version has an `art_hash`; art URLs carry `?h=<hash>` and are served `immutable`.
 *  - Thumbnails (128 / 256 / 512 px PNG) are rendered once with resvg and cached in `art_thumbs`.
 *    The zoomed-out map uses thumbnails; full animated SVG only when zoomed in / inside a room.
 */
export const THUMB_WIDTHS = [128, 256, 512] as const;
export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

export function artHashOf(v: Pick<RoomVersion, "artKind" | "artSvg" | "artPng">): string {
  const body = v.artKind === "png" && v.artPng ? v.artPng.toString("base64") : (v.artSvg ?? "");
  return sha256(body).slice(0, 16);
}

/** Fill in missing art hashes (older rows, seed backfills). Cheap; safe to call often. */
export async function ensureArtHashes(): Promise<void> {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.roomVersions.id, artKind: schema.roomVersions.artKind, artSvg: schema.roomVersions.artSvg, artPng: schema.roomVersions.artPng })
    .from(schema.roomVersions)
    .where(isNull(schema.roomVersions.artHash));
  for (const r of rows) {
    await db.update(schema.roomVersions).set({ artHash: artHashOf(r) }).where(eq(schema.roomVersions.id, r.id));
  }
}

export function artUrls(versionId: string, hash: string | null) {
  const h = hash ? `?h=${hash}` : "";
  const amp = hash ? "&" : "?";
  return {
    artUrl: `/api/art/${versionId}${h}`,
    thumbUrl: `/api/art/${versionId}${h}${amp}w=256`,
    thumbUrl2x: `/api/art/${versionId}${h}${amp}w=512`,
  };
}

let resvgMod: typeof import("@resvg/resvg-js") | null = null;

/** Rendered PNG thumbnail, cached in the DB keyed by (version, width) and invalidated by hash. */
export async function getThumb(version: RoomVersion, width: ThumbWidth): Promise<Buffer> {
  const db = await getDb();
  const hash = version.artHash ?? artHashOf(version);
  const [hit] = await db
    .select()
    .from(schema.artThumbs)
    .where(and(eq(schema.artThumbs.versionId, version.id), eq(schema.artThumbs.width, width)))
    .limit(1);
  if (hit && hit.artHash === hash) return hit.png;

  resvgMod ??= await import("@resvg/resvg-js");
  const svg =
    version.artKind === "png" && version.artPng
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><image href="data:image/png;base64,${version.artPng.toString("base64")}" width="512" height="512"/></svg>`
      : (version.artSvg ?? "");
  const png = new resvgMod.Resvg(svg, { fitTo: { mode: "width", value: width }, background: "rgba(0,0,0,0)" }).render().asPng();
  await db
    .insert(schema.artThumbs)
    .values({ versionId: version.id, width, artHash: hash, png })
    .onConflictDoUpdate({ target: [schema.artThumbs.versionId, schema.artThumbs.width], set: { artHash: hash, png, createdAt: new Date() } });
  return png;
}

/** Pre-render thumbnails in the background (e.g. right after approval) so the map never waits. */
export function warmThumbs(version: RoomVersion): void {
  void (async () => {
    for (const w of [256, 512] as const) {
      try {
        await getThumb(version, w);
      } catch (e) {
        console.error("[art] thumb failed", version.id, w, e);
      }
    }
  })();
}
