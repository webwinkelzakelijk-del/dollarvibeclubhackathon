import "server-only";
import { cacheKey, cachedPng } from "./cache";
import { getShareRoom, listShareRooms, loadArt, worldSignature } from "./data";
import { memLog, optimizePng, svgToPng } from "./resvg";
import { roomCardSvg, roomHeroSvg, roomsInView, snapshotSvg, worldBounds, worldCardSvg, type View } from "./scene";

export type ImageResult = { png: Buffer; hit: boolean; key: string } | null;

export async function roomOgPng(slug: string, host: string): Promise<ImageResult> {
  const room = await getShareRoom(slug);
  if (!room) return null;
  const key = cacheKey("og", room.versionId, room.tiles, room.netVotes > 0 ? room.netVotes : 0, host);
  const { png, hit } = await cachedPng(key, async () => {
    const t0 = Date.now();
    const rss0 = process.memoryUsage().rss;
    const art = (await loadArt([room.versionId])).get(room.versionId);
    const svg = await roomCardSvg(room, art, host);
    const out = await optimizePng(await svgToPng(svg), 7);
    memLog(`og render ${slug} (${out.length}B)`, t0, rss0);
    return out;
  });
  return { png, hit, key };
}

export async function worldOgPng(host: string): Promise<{ png: Buffer; hit: boolean; key: string }> {
  const rooms = await listShareRooms();
  const key = cacheKey("ogworld", worldSignature(rooms), host);
  const { png, hit } = await cachedPng(key, async () => {
    const t0 = Date.now();
    const rss0 = process.memoryUsage().rss;
    const art = await loadArt(rooms.map((r) => r.versionId));
    const svg = await worldCardSvg(rooms, art, host);
    art.clear();
    const out = await optimizePng(await svgToPng(svg), 7);
    memLog(`og world render ${rooms.length} rooms (${out.length}B)`, t0, rss0);
    return out;
  });
  return { png, hit, key };
}

export const SNAPSHOT_MAX_W = 1600;
export const SNAPSHOT_MAX_H = 1600;

export type SnapshotParams = { cx?: number; cy?: number; zoom?: number; w?: number; h?: number; fit?: boolean };

/**
 * View math: the client's viewport (w x h CSS px) centred on world point (cx, cy) at `zoom`
 * (screen px per world unit). Output is that view at up to 2x density, capped at 1600 px.
 */
export async function snapshotPng(q: SnapshotParams, host: string): Promise<{ png: Buffer; hit: boolean; key: string; width: number; height: number }> {
  const rooms = await listShareRooms();
  const w = clamp(q.w ?? 1200, 120, 4000);
  const h = clamp(q.h ?? 800, 120, 4000);
  let view: View;
  if (q.fit || q.cx == null || q.cy == null || !q.zoom) {
    // whole world, padded to the requested aspect
    const b = worldBounds(rooms);
    const pad = 60;
    const bw = b.w + pad * 2;
    const bh = b.h + pad * 2;
    const ar = w / h;
    const vw = Math.max(bw, bh * ar);
    const vh = vw / ar;
    view = { x: b.x + b.w / 2 - vw / 2, y: b.y + b.h / 2 - vh / 2, w: vw, h: vh };
  } else {
    const zoom = clamp(q.zoom, 0.05, 8);
    view = { x: q.cx - w / zoom / 2, y: q.cy - h / zoom / 2, w: w / zoom, h: h / zoom };
  }
  const density = Math.min(2, SNAPSHOT_MAX_W / w, SNAPSHOT_MAX_H / h);
  const outW = Math.round(w * density);
  const outH = Math.round(h * density);
  const r = (n: number) => Math.round(n);
  const key = cacheKey("snap", worldSignature(rooms), r(view.x), r(view.y), r(view.w), r(view.h), outW, outH, host);
  const { png, hit } = await cachedPng(key, async () => {
    const t0 = Date.now();
    const rss0 = process.memoryUsage().rss;
    const visible = roomsInView(rooms, view);
    const art = await loadArt(visible.map((v) => v.versionId));
    const svg = await snapshotSvg(rooms, art, view, outW, outH, host);
    art.clear();
    const out = await optimizePng(await svgToPng(svg), 3);
    memLog(`snapshot ${outW}x${outH} ${visible.length} rooms (${out.length}B)`, t0, rss0);
    return out;
  });
  return { png, hit, key, width: outW, height: outH };
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

/** Transparent room-on-slab PNG (poster hero). */
export async function roomHeroPng(slug: string): Promise<ImageResult> {
  const room = await getShareRoom(slug);
  if (!room) return null;
  const key = cacheKey("hero", room.versionId, room.tiles);
  const { png, hit } = await cachedPng(key, async () => {
    const t0 = Date.now();
    const rss0 = process.memoryUsage().rss;
    const art = (await loadArt([room.versionId])).get(room.versionId);
    const out = await optimizePng(await svgToPng(await roomHeroSvg(room, art, 1024)), 7);
    memLog(`hero render ${slug} (${out.length}B)`, t0, rss0);
    return out;
  });
  return { png, hit, key };
}
