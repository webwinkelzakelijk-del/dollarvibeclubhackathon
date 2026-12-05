import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cookies, headers } from "next/headers";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";
import type { DecorSheet, WorldAssets } from "./types";
import { bootScript, daylightOf } from "./boot";
import { DEFAULT_ENGINE, type EngineMode } from "./engine3d/mode";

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

/** Inline boot script for the world page (camera + daylight before first paint). */
export function worldBootScript(rooms: LiveRoom[], slug?: string | null, engine3d = false): string {
  const r = slug ? rooms.find((x) => x.slug === slug) : undefined;
  const b = worldBounds(rooms);
  return bootScript({
    bounds: { cx: b.cx, cy: b.cy, w: b.w, h: b.h },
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

/** Engine hint for server rendering (cookie set by the client policy, or ?engine=): which engine to start in. */
export async function engineHint(searchParams?: Record<string, string | string[] | undefined>): Promise<EngineMode> {
  const q = searchParams?.engine;
  if (q === "3d" || q === "2d" || q === "mall") return q;
  try {
    const c = (await cookies()).get("vt_engine")?.value;
    return c === "3d" || c === "2d" || c === "mall" ? c : DEFAULT_ENGINE;
  } catch {
    return "2d";
  }
}

/** @deprecated: true when the page starts in a WebGL engine (skip 2D art). */
export async function engine3dHint(searchParams?: Record<string, string | string[] | undefined>): Promise<boolean> {
  return (await engineHint(searchParams)) !== "2d";
}
