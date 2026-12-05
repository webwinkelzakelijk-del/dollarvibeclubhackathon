"use client";
/**
 * Lane G always-on slots, kept deliberately tiny. Everything visual is code-split:
 *  - the countdown sign chunk loads only when some room has an upcoming/live launch,
 *  - the fireworks chunk loads only while a show runs,
 *  - billboard + districts load after first paint.
 */
import { useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps, WorldApi } from "@/extensions/types";
import { cellCenter, cellTop } from "@/lib/iso";
import { FIREWORKS_AFTER_START_MS, PALETTE } from "../types";
import { activeLaunchFor, useLaunchEvents, useNow, usePreviews, useWorldLaunches } from "./store";
import { brandOf } from "./brand";
import type { FireworksTarget } from "./Fireworks";

const Badge = dynamic(() => import("./TileBadge"), { ssr: false });
const FireworksLayer = dynamic(() => import("./Fireworks"), { ssr: false });
const PlazaBillboard = dynamic(() => import("./Billboard"), { ssr: false });
const DistrictsLayer = dynamic(() => import("./Districts"), { ssr: false });

/* ------------------------------------------------------- motion pausing */

let pauseRefs = 0;
let pauseCleanup: (() => void) | null = null;

/** One listener for all of Lane G: pause CSS animations when the tab is hidden or zoomed far out. */
function useMotionPause(world: WorldApi) {
  const { camera, quality = "high" } = world;
  // Expose the host's quality tier to Lane G's CSS (low = static, medium = light).
  useEffect(() => {
    document.documentElement.setAttribute("data-vtl-q", quality);
  }, [quality]);
  useEffect(() => {
    pauseRefs++;
    if (!pauseCleanup) {
      const root = document.documentElement;
      let zoom = camera.get().zoom;
      const apply = () => {
        if (document.hidden || zoom < 0.3) root.setAttribute("data-vtl-paused", "");
        else root.removeAttribute("data-vtl-paused");
      };
      const offCam = camera.onChange((c) => {
        const was = zoom < 0.3;
        zoom = c.zoom;
        if (was !== zoom < 0.3) apply();
      });
      document.addEventListener("visibilitychange", apply);
      apply();
      pauseCleanup = () => {
        offCam();
        document.removeEventListener("visibilitychange", apply);
        root.removeAttribute("data-vtl-paused");
      };
    }
    return () => {
      pauseRefs--;
      if (pauseRefs <= 0 && pauseCleanup) {
        pauseCleanup();
        pauseCleanup = null;
      }
    };
  }, [camera]);
}

/* ------------------------------------------------------------ TileOverlay */

/** Renders nothing (and loads nothing) unless this room has an upcoming or live launch. Shares one minute ticker. */
export function TileSlot({ room }: RoomProps) {
  const world = useWorld();
  useLaunchEvents(world);
  const { launches } = useWorldLaunches();
  const coarse = useNow(60_000);
  const launch = activeLaunchFor(launches, room.id, coarse);
  if (!launch) return null;
  return <Badge room={room} launchId={launch.id} />;
}

/* --------------------------------------------------------------- SkyLayer */

export function SkySlot() {
  const world = useWorld();
  useLaunchEvents(world);
  useMotionPause(world);
  const { launches } = useWorldLaunches();
  const previews = usePreviews();
  const coarse = useNow(60_000);
  const hot = launches.some((l) => {
    const s = Date.parse(l.startsAt);
    return !l.cancelled && coarse > s - 12 * 60_000 && coarse < s + FIREWORKS_AFTER_START_MS + 60_000;
  });
  const fine = useNow(hot || previews.length ? 1000 : 60_000);
  const now = hot || previews.length ? fine : coarse;

  // Toast when a launch goes live while the page is open.
  const phases = useRef(new Map<string, boolean>());
  useEffect(() => {
    for (const l of launches) {
      if (l.cancelled) continue;
      const s = Date.parse(l.startsAt);
      const live = now >= s && now < s + l.durationMinutes * 60_000;
      if (phases.current.get(l.id) === false && live) world.toast(`${l.roomName} is live now: ${l.title}`, { tone: "celebrate", durationMs: 6000 });
      phases.current.set(l.id, live);
    }
  }, [now, launches, world]);

  const quality = world.quality ?? "high";
  const targets = useMemo(() => {
    const out: FireworksTarget[] = [];
    const seen = new Set<string>();
    const add = (key: string, slug: string | null) => {
      const id = slug ?? "__plaza";
      if (seen.has(id)) return;
      if (slug) {
        const room = world.roomBySlug(slug);
        if (!room) return;
        const c = cellCenter(room.x, room.y);
        out.push({ key, x: c.x, y: c.y - 24, colors: brandOf(room).light });
      } else {
        const c = cellTop(1, 1); // centre of the 2x2 Tribe Center plaza
        out.push({ key, x: c.x, y: c.y, colors: [PALETTE.sign, PALETTE.screen] });
      }
      seen.add(id);
    };
    for (const p of previews) if (p.until > now) add(`p-${p.key}`, p.slug);
    for (const l of launches) {
      if (l.cancelled) continue;
      const s = Date.parse(l.startsAt);
      if (now >= s && now < s + Math.min(FIREWORKS_AFTER_START_MS, l.durationMinutes * 60_000)) add(`l-${l.id}`, l.roomSlug);
    }
    return out;
  }, [previews, launches, now, world]);

  return (
    <>
      <PlazaBillboard />
      {/* low tier: no particles at all; medium: a lighter show */}
      {targets.length > 0 && quality !== "low" && <FireworksLayer targets={targets} maxShells={quality === "medium" ? 2 : 4} />}
    </>
  );
}

/* ------------------------------------------------------------ GroundLayer */

export function GroundSlot() {
  return <DistrictsLayer />;
}
