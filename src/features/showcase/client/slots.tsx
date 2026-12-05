"use client";
/**
 * Lane L always-on slot, deliberately tiny: reads the shared map store (ONE request for the whole
 * map) and renders nothing — and loads nothing — unless this room shows availability or an audio intro.
 */
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { useMapShowcase, useShowcaseBridge } from "./store";

const Pill = dynamic(() => import("./Pill"), { ssr: false });

export function TileSlot({ room }: RoomProps) {
  const world = useWorld();
  useShowcaseBridge(world);
  const map = useMapShowcase();
  const a = map?.availability[room.slug];
  const audio = !!map?.audio.includes(room.slug);
  if (!a && !audio) return null;
  return <Pill room={room} status={a?.s ?? null} until={a?.until ?? null} audio={audio} quality={world.quality ?? "high"} />;
}
