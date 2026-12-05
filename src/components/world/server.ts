import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { headers } from "next/headers";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";
import type { WorldAssets } from "./types";

/** Server-side data for the world page: live rooms + the plaza art URL if Lane E shipped one. */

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
