"use client";
import { memo, useMemo, useState } from "react";
import type { RoomProps } from "@/extensions/types";
import { buildingSvg, resolveBuilding } from "../building-svg";

type Props = RoomProps & { zoom: number; hovered: boolean; selected: boolean };

/** Zoom below which signs, logos and rooftop props are dropped (level of detail). */
export const DETAIL_ZOOM = 0.5;

/**
 * The brand's building on its plot (host draws it instead of the room art, inside roomArtBox).
 * The SVG string is memoised: it only changes when the spec, vote floors or LOD band change,
 * so panning/zooming never re-renders buildings.
 */
function Exterior({ room, zoom, hovered, selected }: Props) {
  const detail = zoom >= DETAIL_ZOOM;
  const b = useMemo(() => resolveBuilding(room.profile, room.netVotes), [room.profile, room.netVotes]);
  // floors animate in when votes push the building past a threshold (brief p.16)
  const [shown, setShown] = useState<{ floors: number; growFrom?: number }>({ floors: b.floors });
  if (shown.floors !== b.floors) setShown({ floors: b.floors, growFrom: b.floors > shown.floors ? shown.floors : undefined });
  const growFrom = shown.growFrom;
  const html = useMemo(() => buildingSvg(b, { id: `vtk-${room.slug}`, detail, growFrom }), [b, detail, room.slug, growFrom]);
  return (
    <div
      className={`vtk-building${hovered ? " is-hover" : ""}${selected ? " is-selected" : ""}`}
      style={{ ["--brand" as string]: b.facade }}
      data-floors={b.floors}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export const RoomExterior = memo(Exterior, (a, b) => a.room === b.room && a.hovered === b.hovered && a.selected === b.selected && a.zoom >= DETAIL_ZOOM === b.zoom >= DETAIL_ZOOM);
