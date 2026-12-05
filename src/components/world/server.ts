import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { headers } from "next/headers";
import { listLiveRooms, type LiveRoom } from "@/lib/rooms";

/** Server-side data for the world page: live rooms + the plaza art URL if Lane E shipped one. */
export async function loadWorld(): Promise<{ rooms: LiveRoom[]; plazaUrl: string | null }> {
  let rooms: LiveRoom[] = [];
  try {
    rooms = await listLiveRooms();
  } catch (e) {
    console.error("[world] failed to load rooms", e);
  }
  const plazaUrl = existsSync(join(process.cwd(), "public", "world", "plaza.svg")) ? "/world/plaza.svg" : null;
  return { rooms, plazaUrl };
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
