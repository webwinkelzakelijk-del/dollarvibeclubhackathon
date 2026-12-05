"use client";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { worldToCell } from "@/lib/iso";
import { districtAt, type DistrictDTO } from "../sponsor-types";
import { nowMs, useSponsors } from "./store";

/** Hud chip: "AI Valley · presented by breezedeploy" while the camera is over a sponsored district. */
export default function DistrictChip() {
  const world = useWorld();
  const { data } = useSponsors();
  const [here, setHere] = useState<DistrictDTO | null>(null);
  const { camera } = world;
  const districts = data?.districts;

  useEffect(() => {
    if (!districts?.length) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const p = camera.screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
      const c = worldToCell(p.x, p.y);
      const d = districtAt(districts, Math.floor(c.x), Math.floor(c.y), nowMs());
      setHere((cur) => (cur?.id === d?.id ? cur : d));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    schedule();
    const off = camera.onChange(schedule);
    return () => {
      off();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [camera, districts]);

  if (!here) return null;
  const color = here.sponsor?.brand ?? "#F2C06B";
  const open = () => {
    if (!here.sponsor) return;
    const room = world.roomBySlug(here.sponsor.slug);
    if (room) world.camera.focusCell(room.x, room.y, { animate: true });
    world.openProfile(here.sponsor.slug);
  };
  return (
    <button
      type="button"
      onClick={open}
      className="vtl-card vtl-pop flex h-9 max-w-[min(320px,calc(100vw-24px))] items-center gap-2 px-3 text-left text-xs"
      aria-label={`You are in ${here.name}${here.sponsor ? `, presented by ${here.sponsor.name}` : ""}`}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
      <span className="truncate">
        <span className="font-semibold tracking-wide">{here.name}</span>
        {here.sponsor && <span className="text-[#F4F1E9]/60"> · presented by {here.sponsor.name}</span>}
      </span>
    </button>
  );
}
