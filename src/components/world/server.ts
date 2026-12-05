import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cookies, headers } from "next/headers";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";
import type { DecorSheet, WorldAssets } from "./types";
import { bootScript, daylightOf } from "./boot";
import { DEFAULT_ENGINE } from "./engine3d/mode";

/** Daylight on the district clock (Europe/Brussels): the server's best guess for which plaza variant to fetch first. */
export function likelyDaylight(): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 12) % 24;
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return daylightOf(h + m / 60);
  } catch {
    return 1;
  }
}
import { PLOT_OFFSET, PLOT_SCALE, roomArtBox, towerRaise, worldBounds } from "./iso";
import { worldToStagePx } from "@/lib/city3d";
import { terraceFrame } from "@/lib/terraces";

/** stage-px box of the terrace mall default frame (same projection as the 3D camera) */
function terraceStageFrame(rooms: LiveRoom[]) {
  const f = terraceFrame(rooms);
  const pts: { x: number; y: number }[] = [];
  for (const x of [f.min.x, f.max.x]) for (const y of [f.min.y, f.max.y]) for (const z of [f.min.z, f.max.z]) pts.push(worldToStagePx(x, y, z));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** Inline boot script for the world page (camera + daylight before first paint). */
export function worldBootScript(rooms: LiveRoom[], slug?: string | null, engine3d = false): string {
  const r = slug ? rooms.find((x) => x.slug === slug) : undefined;
  const b = worldBounds(rooms);
  return bootScript({
    bounds: { cx: b.cx, cy: b.cy, w: b.w, h: b.h },
    bounds3d: terraceStageFrame(rooms),
    room: r
      ? (() => {
          const b = roomArtBox(r.x, r.y);
          return { box: { left: b.left + PLOT_OFFSET.x, top: b.top + PLOT_OFFSET.y }, raise: towerRaise(r.netVotes) * PLOT_SCALE, s: PLOT_SCALE };
        })()
      : null,
    e3d: engine3d,
    rooms: rooms.map((x) => ({
      slug: x.slug,
      x: x.x,
      y: x.y,
      netVotes: x.netVotes,
      floors: (x.profile as { building?: { floors?: number } }).building?.floors ?? 2,
      brand: x.profile.brand?.primary ?? "#F2C06B",
    })),
  });
}

/** Server-side data for the world page: live rooms + the plaza art URL if Lane E shipped one. */

function readDecor(): DecorSheet | null {
  try {
    const j = JSON.parse(readFileSync(join(process.cwd(), "public", "world", "decor.json"), "utf8"));
    return { width: j.width, height: j.height, sprites: j.sprites };
  } catch {
    return null;
  }
}

const asset = (file: string) => (existsSync(join(process.cwd(), "public", "world", file)) ? `/world/${file}` : null);

export async function loadWorld(): Promise<{ rooms: LiveRoom[]; assets: WorldAssets }> {
  let rooms: LiveRoom[] = [];
  try {
    rooms = await listLiveRooms();
  } catch (e) {
    console.error("[world] failed to load rooms", e);
  }
  return {
    rooms,
    assets: {
      plazaNight: asset("plaza-night.svg") ?? asset("plaza-night.webp"),
      plazaDay: asset("plaza-day.svg") ?? asset("plaza-day.webp"),
      plaza: asset("plaza.svg"),
      plinthNight: asset("plinth-night.webp"),
      plinthDay: asset("plinth-day.webp"),
      segmentNight: asset("segment-night.webp"),
      segmentDay: asset("segment-day.webp"),
      lot: asset("lot-empty.svg") ?? asset("lot-empty.webp"),
      groundNight: asset("ground-night.webp"),
      groundDay: asset("ground-day.webp"),
      decor: asset("decor.webp") ? readDecor() : null,
    },
  };
}

/** Absolute origin of this request (for absolute OG image URLs behind the proxy). */
export async function siteOrigin(): Promise<URL> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  try {
    return new URL(`${proto.split(",")[0]}://${host.split(",")[0]}`);
  } catch {
    return new URL("http://localhost:3000");
  }
}

/** engine=3d hint for server rendering (cookie set by the client switch, or ?engine=3d): skip 2D art downloads. */
export async function engine3dHint(searchParams?: Record<string, string | string[] | undefined>): Promise<boolean> {
  const q = searchParams?.engine;
  if (q === "3d") return true;
  if (q === "2d") return false;
  try {
    const c = (await cookies()).get("vt_engine")?.value;
    return c ? c === "3d" : DEFAULT_ENGINE === "3d";
  } catch {
    return false;
  }
}

/**
 * HOLO world (H-5): the new holographic map host (components/world/holo). Behind `?world=holo` (remembered in the
 * `vt_world` cookie) until it passes the judge e2e; then flip HOLO_DEFAULT (or NEXT_PUBLIC_DEFAULT_WORLD=holo).
 * `?world=classic` always opts out.
 */
const HOLO_DEFAULT = process.env.NEXT_PUBLIC_DEFAULT_WORLD ? process.env.NEXT_PUBLIC_DEFAULT_WORLD === "holo" : false;
export async function holoWorld(searchParams?: Record<string, string | string[] | undefined>): Promise<boolean> {
  const q = searchParams?.world;
  if (q === "holo") return true;
  if (q === "classic") return false;
  try {
    const c = (await cookies()).get("vt_world")?.value;
    return c ? c === "holo" : HOLO_DEFAULT;
  } catch {
    return HOLO_DEFAULT;
  }
}
