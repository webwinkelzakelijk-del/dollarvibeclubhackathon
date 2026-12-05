"use client";
import type { WorldApi } from "@/extensions/types";
import { cellTop } from "@/lib/iso";
import type { LiveRoom } from "@/lib/rooms";
import { prefetchTour, recentlyVisited, tourStore, writeLocal } from "./store";

/** Who currently owns the host highlight, so clearing search doesn't wipe a tour or a collection. */
let highlightOwner: string | null = null;
export function setHighlight(world: WorldApi, owner: string, slugs: string[] | null) {
  if (!slugs || slugs.length === 0) {
    if (highlightOwner === owner) {
      highlightOwner = null;
      world.highlight(null);
    }
    return;
  }
  highlightOwner = owner;
  world.highlight(slugs);
}

/** Fly the camera to a room. `lift` keeps it clear of a bottom card (px of screen). */
export function flyTo(world: WorldApi, room: Pick<LiveRoom, "x" | "y">, opts: { zoom?: number; lift?: number } = {}) {
  const cur = world.camera.get();
  const zoom = opts.zoom ?? Math.max(cur.zoom || 1, 0.9);
  if (opts.lift) {
    // the art box is centred on the cell's top vertex (props rise above the floor)
    const centre = cellTop(room.x, room.y);
    world.camera.panTo(centre.x, centre.y + opts.lift / zoom, { zoom, animate: true });
  } else world.camera.focusCell(room.x, room.y, { zoom, animate: true });
}

export function pickRandomRoom(rooms: LiveRoom[], current: string | null): LiveRoom | null {
  if (!rooms.length) return null;
  const recent = new Set(recentlyVisited().slice(0, Math.min(8, Math.max(0, rooms.length - 2))));
  let pool = rooms.filter((r) => r.slug !== current && !recent.has(r.slug));
  if (!pool.length) pool = rooms.filter((r) => r.slug !== current);
  if (!pool.length) pool = rooms;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function goRandom(world: WorldApi): LiveRoom | null {
  const r = pickRandomRoom(world.rooms, world.enteredSlug);
  if (!r) return null;
  setHighlight(world, "random", [r.slug]);
  flyTo(world, r);
  window.setTimeout(() => {
    world.enterRoom(r.slug);
    window.setTimeout(() => setHighlight(world, "random", null), 2500);
  }, 650);
  return r;
}

/* ------------------------------------- tour ----------------------------------- */

/** Start the guided tour. MUST be called from a click: we unlock speech synthesis synchronously (iOS). */
export async function startTour(world: WorldApi) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (synth && !tourStore.get().muted) {
    try {
      synth.cancel();
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      synth.speak(u);
    } catch {}
  }
  world.closeProfile();
  tourStore.set((s) => ({ ...s, status: "loading", index: 0 }));
  try {
    const script = await prefetchTour();
    if (!script.stops.length) {
      world.toast("No rooms to tour yet.", { tone: "info" });
      tourStore.set((s) => ({ ...s, status: "idle" }));
      return;
    }
    tourStore.set((s) => ({ ...s, status: "playing", script, index: 0 }));
  } catch {
    world.toast("Couldn't load the tour. Try again in a moment.", { tone: "info" });
    tourStore.set((s) => ({ ...s, status: "idle" }));
  }
}

export function setMuted(muted: boolean) {
  writeLocal("vt.discovery.muted", muted ? "1" : "0");
  tourStore.set((s) => ({ ...s, muted }));
  if (muted) window.speechSynthesis?.cancel();
}
