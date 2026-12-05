import { memo } from "react";
import type { LiveRoom } from "./types";
import { ART_SCALE, roomArtBox, SLAB_H, towerTiles, zIndexOf } from "./iso";

/** One slab tile under a floor diamond: left face darker, right face mid tone, outline. */
function SlabSegment({ index, total }: { index: number; total: number }) {
  const top = 384 + index * SLAB_H;
  const isBase = index === total - 1;
  return (
    <svg
      className={`vt-slab${index > 0 ? " vt-slab-stack" : ""}`}
      style={{ top, zIndex: total - index, ["--i" as string]: index }}
      width={512}
      height={128 + SLAB_H + 3}
      viewBox={`0 0 512 ${128 + SLAB_H + 3}`}
      aria-hidden
    >
      <polygon points={`1.5,0 256,128 256,${128 + SLAB_H} 1.5,${SLAB_H}`} fill={isBase ? "#0A0E14" : "#0D131B"} />
      <polygon points={`256,128 510.5,0 510.5,${SLAB_H} 256,${128 + SLAB_H}`} fill={isBase ? "#1B2430" : "#202B39"} />
      {index > 0 && <path d={`M14 ${SLAB_H * 0.5 + 6} L256 ${128 + SLAB_H * 0.5} L498 ${SLAB_H * 0.5 + 6}`} stroke="#F2C06B" strokeWidth={2} strokeDasharray="3 9" opacity={0.6} fill="none" />}
      <path
        d={`M1.5 0 L1.5 ${SLAB_H} L256 ${128 + SLAB_H} L510.5 ${SLAB_H} L510.5 0 M256 128 L256 ${128 + SLAB_H}`}
        fill="none"
        stroke="#F4F1E9"
        strokeWidth={3}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type RoomTileProps = {
  room: LiveRoom;
  hovered: boolean;
  focused: boolean;
  dimmed: boolean;
  building: boolean;
  growing: boolean;
  highlighted: boolean;
  eager: boolean;
  revealDelay: number;
};

/**
 * A room on the map: slab/tower + art, positioned so the art's floor diamond sits exactly on its cell.
 * The whole tile is one absolutely-positioned box in the depth layer (z-index = painter's order).
 */
export const RoomTile = memo(function RoomTile({ room, hovered, focused, dimmed, building, growing, highlighted, eager, revealDelay }: RoomTileProps) {
  const box = roomArtBox(room.x, room.y);
  const tiles = towerTiles(room.netVotes);
  const cls = ["vt-room", hovered && "is-hover", focused && "is-focused", dimmed && "is-dimmed", building && "is-building", growing && "is-growing", highlighted && "is-highlight"]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={cls}
      data-slug={room.slug}
      style={{
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        zIndex: zIndexOf(room.x, room.y),
        ["--raise" as string]: `${(tiles - 1) * SLAB_H}px`,
        ["--reveal" as string]: `${revealDelay}ms`,
      }}
    >
      <div className="vt-room-canvas" style={{ transform: `scale(${ART_SCALE})` }}>
      <div className="vt-room-shadow" />
      {building && <div className="vt-build-beam" />}
      {building && <Construction />}
      <div className="vt-room-lift">
        <div className="vt-room-tower">
          {Array.from({ length: tiles }, (_, i) => (
            <SlabSegment key={i} index={i} total={tiles} />
          ))}
          {/* Room art is untrusted member content: always an <img>, never inline SVG. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={room.versionId}
            className="vt-art"
            src={room.artUrl}
            alt={`${room.profile.name} — ${room.profile.tagline}`}
            width={512}
            height={512}
            decoding="async"
            loading={eager ? "eager" : "lazy"}
            draggable={false}
          />
        </div>
      </div>
      </div>
    </div>
  );
});

/** Construction sequence: dashed ghost lot -> scaffold draws in -> (slab drops, art fades up via CSS) -> sparkle. */
function Construction() {
  const poles = [
    [0, 384],
    [256, 256],
    [512, 384],
    [256, 512],
  ];
  return (
    <svg className="vt-build" width={512} height={560} viewBox="0 0 512 560" aria-hidden>
      <polygon className="vt-build-ghost" points="256,256 512,384 256,512 0,384" fill="rgba(242,192,107,0.06)" stroke="#F2C06B" strokeWidth={3} strokeDasharray="14 10" />
      <g className="vt-build-scaffold" stroke="#F2C06B" strokeWidth={3} strokeLinecap="round" fill="none">
        {poles.map(([x, y], i) => (
          <line key={i} x1={x} y1={y} x2={x} y2={y - 230} pathLength={1} style={{ animationDelay: `${0.45 + i * 0.08}s` }} />
        ))}
        <polyline points="0,214 256,86 512,214 256,342 0,214" pathLength={1} style={{ animationDelay: "0.85s" }} />
        <polyline points="0,300 256,172 512,300 256,428 0,300" pathLength={1} style={{ animationDelay: "0.95s" }} />
        <line x1={0} y1={384} x2={256} y2={86} pathLength={1} style={{ animationDelay: "1.05s" }} />
        <line x1={512} y1={384} x2={256} y2={86} pathLength={1} style={{ animationDelay: "1.1s" }} />
      </g>
      <ellipse className="vt-build-wave" cx={256} cy={384} rx={256} ry={128} />
      <g className="vt-build-sparkle" transform="translate(256 330)">
        {Array.from({ length: 14 }, (_, i) => {
          const a = (i / 14) * Math.PI * 2;
          const r = 150 + (i % 3) * 40;
          return (
            <path
              key={i}
              d="M0 -12 L3 -3 L12 0 L3 3 L0 12 L-3 3 L-12 0 L-3 -3 Z"
              fill={i % 3 === 0 ? "#72C6BD" : "#F2C06B"}
              style={{ ["--dx" as string]: `${Math.cos(a) * r}px`, ["--dy" as string]: `${Math.sin(a) * r * 0.6 - 60}px`, animationDelay: `${2.5 + (i % 5) * 0.05}s` }}
            />
          );
        })}
      </g>
    </svg>
  );
}
