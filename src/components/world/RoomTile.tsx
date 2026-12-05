import { memo, useState, type ComponentType } from "react";
import type { RoomProps } from "@/extensions/types";
import { SlotBoundary } from "./SlotBoundary";
import type { LiveRoom } from "./types";
import { PLOT_OFFSET, PLOT_SCALE, roomArtBox, SLAB_H, towerTiles, zIndexOf } from "./iso";
import { brandOf } from "./daylight";

/** Thickness (canvas px) of the base plinth under every room. Tower segments are SLAB_H each. */
export const BASE_H = 56;

/**
 * Plinth body under a 512-canvas floor diamond. Colours come from CSS variables driven by daylight:
 * night = dark glass with a thin light edge (concept 17), day = slate sides under a warm-white edge (concept 16).
 * The edge picks up the brand colour on hover / selection.
 */
function PlinthSvg({ h }: { h: number }) {
  return (
    <>
      <polygon className="vt-pl-l" points={`0,0 256,128 256,${128 + h} 0,${h}`} />
      <polygon className="vt-pl-r" points={`256,128 512,0 512,${h} 256,${128 + h}`} />
      <polygon className="vt-pl-sheen" points={`0,2 256,130 256,${128 + h * 0.42} 0,${h * 0.42}`} />
      <path className="vt-pl-edge-b" d={`M0 ${h} L256 ${128 + h} L512 ${h}`} />
      <path className="vt-pl-corner" d={`M256 128 L256 ${128 + h}`} />
      <path className="vt-pl-edge" d="M0 0.5 L256 128.5 L512 0.5" />
    </>
  );
}

/** Plinth assets from Lane E (public/world/*.webp), feature-detected on the server; crossfaded by daylight. */
export type SlabAssets = { baseNight: string | null; baseDay: string | null; segNight: string | null; segDay: string | null };

const x2 = (src: string) => src.replace(/\.webp$/, "@2x.webp");

function Slab({ index, total, assets, hiDpi }: { index: number; total: number; assets: SlabAssets; hiDpi?: boolean }) {
  const isBase = index === total - 1;
  const top = 384 + index * SLAB_H;
  const h = isBase ? BASE_H : SLAB_H;
  const cls = `vt-slab${isBase ? " vt-slab-base" : " vt-slab-stack"}`;
  const night = isBase ? assets.baseNight : assets.segNight;
  const day = isBase ? assets.baseDay : assets.segDay;
  if (night && day) {
    // Lane E art (public/world/README.md): 512x512 canvas whose diamond top vertex is (256, 0),
    // i.e. it hangs from the floor diamond's top vertex at room-canvas y = 256 (+ one SLAB_H per segment above it).
    return (
      <div className={`${cls} vt-slab-img`} style={{ top: 256 + index * SLAB_H, zIndex: total - index }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="vt-night-img" src={night} srcSet={hiDpi ? `${night} 1x, ${x2(night)} 2x` : undefined} alt="" width={512} height={512} decoding="async" draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="vt-day-img" src={day} srcSet={hiDpi ? `${day} 1x, ${x2(day)} 2x` : undefined} alt="" width={512} height={512} decoding="async" draggable={false} />
        {index === 0 && (
          <svg className="vt-slab-brandedge" width={512} height={260} viewBox="0 0 512 260" aria-hidden>
            <path className="vt-pl-edge" d="M0 128 L256 256 L512 128" />
          </svg>
        )}
      </div>
    );
  }
  return (
    <svg className={cls} style={{ top, zIndex: total - index }} width={512} height={128 + h + 2} viewBox={`0 -1 512 ${128 + h + 3}`} aria-hidden>
      <PlinthSvg h={h} />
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
  /** fetchpriority=high for the rooms nearest the centre */
  priority: boolean;
  /** 0 = 256px thumb, 1 = 512px thumb, 2 = full SVG art */
  lod: 0 | 1 | 2;
  revealDelay: number;
  assets: SlabAssets;
  /** CITY MODE: the plugin's building, drawn instead of plinth + art while the room is not entered. */
  Exterior?: ComponentType<RoomProps & { zoom: number; hovered: boolean; selected: boolean }> | null;
  /** quantised camera zoom for the exterior's level of detail */
  zoom: number;
  /** quality "high": 2x sprites */
  hiDpi?: boolean;
  /** move the interior from its iso cell onto its unit (terrace storefront), in stage px */
  shift?: { x: number; y: number };
};

export type ExteriorComponent = NonNullable<RoomTileProps["Exterior"]>;

/**
 * A room on the map: slab/tower + art, positioned so the art's floor diamond sits exactly on its cell.
 * The whole tile is one absolutely-positioned box in the depth layer (z-index = painter's order).
 */
export const RoomTile = memo(function RoomTile({ room, hovered, focused, dimmed, building, growing, highlighted, eager, priority, lod, revealDelay, assets, Exterior, zoom, hiDpi, shift }: RoomTileProps) {
  const [exteriorFailed, setExteriorFailed] = useState(false);
  const city = !!Exterior && !exteriorFailed;
  // city mode: the interior (plinth + room art) only shows when the room is entered or being built
  const showInterior = !city || focused || building;
  const box = roomArtBox(room.x, room.y);
  const brand = brandOf(room.profile);
  const tiles = towerTiles(room.netVotes);
  const cls = ["vt-room", city && "is-city", city && showInterior && "is-interior", hovered && "is-hover", focused && "is-focused", dimmed && "is-dimmed", building && "is-building", growing && "is-growing", highlighted && "is-highlight"]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={cls}
      data-slug={room.slug}
      style={{
        left: box.left + (shift?.x ?? 0),
        top: box.top + (shift?.y ?? 0),
        width: box.width,
        height: box.height,
        zIndex: zIndexOf(room.x, room.y),
        ["--raise" as string]: `${(tiles - 1) * SLAB_H}px`,
        ["--reveal" as string]: `${revealDelay}ms`,
        ["--brand" as string]: brand,
      }}
    >
      {city && Exterior && (
        <div className={`vt-exterior${showInterior ? " is-hidden" : ""}`}>
          <SlotBoundary name="RoomExterior" onError={() => setExteriorFailed(true)}>
            <Exterior room={room} zoom={zoom} hovered={hovered} selected={focused} />
          </SlotBoundary>
        </div>
      )}
      {showInterior && (
      <div className="vt-room-canvas" style={{ transform: `translate(${PLOT_OFFSET.x}px, ${PLOT_OFFSET.y}px) scale(${PLOT_SCALE})` }}>
      <div className="vt-room-shadow" />
      <div className="vt-room-glow" />
      {building && <div className="vt-build-beam" />}
      {building && <Construction name={room.profile.name} />}
      <div className="vt-room-lift">
        <div className="vt-room-tower">
          {Array.from({ length: tiles }, (_, i) => (
            <Slab key={i === tiles - 1 ? "base" : `seg${i}`} index={i} total={tiles} assets={assets} hiDpi={hiDpi} />
          ))}
          {/* plinth top in the theme colour, under the art (keeps flat / missing art readable) */}
          <svg className="vt-pl-topsvg" width={512} height={512} viewBox="0 0 512 512" aria-hidden>
            <polygon className="vt-pl-top" points="256,256 512,384 256,512 0,384" />
          </svg>
          {/* Room art is untrusted member content: always an <img>, never inline SVG.
              Level of detail: 256px thumbnail on the map, 512px when zoomed in, full animated SVG up close / inside. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={room.versionId}
            className="vt-art"
            src={room.thumbUrl ?? room.artUrl}
            alt={`${room.profile.name} — ${room.profile.tagline}`}
            width={512}
            height={512}
            decoding="async"
            loading={eager ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            draggable={false}
          />
          {lod > 0 && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${room.versionId}:${lod}`}
              className="vt-art vt-art-hi"
              src={lod === 1 ? (room.thumbUrl2x ?? room.artUrl) : room.artUrl}
              alt=""
              width={512}
              height={512}
              decoding="async"
              draggable={false}
              onLoad={(e) => e.currentTarget.classList.add("is-loaded")}
            />
          )}
        </div>
      </div>
      </div>
      )}
    </div>
  );
});

/**
 * Live construction (storyboard 09): glowing dashed lot pulses -> blueprint wireframe + scaffolding draw in
 * -> light beam, slab drops with dust puffs (+ camera shake from the host) -> art rises with sparkles
 * -> gold ribbon "New neighbor moved in!". ~3.5 s; all CSS/SVG.
 */
function Construction({ name }: { name: string }) {
  const H = 250; // wireframe height (canvas px)
  const corners: [number, number][] = [
    [0, 384],
    [256, 256],
    [512, 384],
    [256, 512],
  ];
  const ring = (dy: number) => corners.map(([x, y]) => `${x},${y - dy}`).join(" ") + ` ${corners[0][0]},${corners[0][1] - dy}`;
  const puffs: [number, number, number][] = [
    [-10, 384 + BASE_H, -1],
    [60, 430 + BASE_H, -1],
    [150, 480 + BASE_H, -0.5],
    [256, 512 + BASE_H, 0],
    [362, 480 + BASE_H, 0.5],
    [452, 430 + BASE_H, 1],
    [522, 384 + BASE_H, 1],
  ];
  return (
    <>
      <svg className="vt-build" width={512} height={640} viewBox="0 0 512 640" aria-hidden>
        <defs>
          <filter id="vtGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g className="vt-build-ghost">
          <polygon points="256,256 512,384 256,512 0,384" fill="var(--brand)" fillOpacity={0.1} />
          <polygon points="256,256 512,384 256,512 0,384" fill="none" stroke="var(--brand)" strokeWidth={4} strokeDasharray="22 14" filter="url(#vtGlow)" className="vt-build-ghost-dash" />
        </g>
        <g className="vt-build-blueprint" stroke="#72C6BD" strokeWidth={2.5} fill="none" strokeLinejoin="round" filter="url(#vtGlow)">
          <polygon points="256,256 512,384 256,512 0,384" fill="rgba(114,198,189,0.10)" pathLength={1} style={{ animationDelay: "0.35s" }} />
          {corners.map(([x, y], i) => (
            <line key={i} x1={x} y1={y} x2={x} y2={y - H} pathLength={1} style={{ animationDelay: `${0.45 + i * 0.06}s` }} />
          ))}
          <polyline points={ring(H)} pathLength={1} style={{ animationDelay: "0.7s" }} />
          <polyline points={ring(H / 2)} pathLength={1} strokeDasharray="1" opacity={0.6} style={{ animationDelay: "0.8s" }} />
          <path d="M128 320 L128 200 L200 164 M384 320 L384 200 L312 164 M256 512 L256 300" pathLength={1} opacity={0.7} style={{ animationDelay: "0.9s" }} />
        </g>
        <g className="vt-build-scaffold" stroke="#F4F1E9" strokeOpacity={0.85} strokeWidth={3.5} strokeLinecap="round" fill="none">
          {corners.map(([x, y], i) => (
            <line key={i} x1={x + (i === 0 ? -8 : i === 2 ? 8 : 0)} y1={y + 6} x2={x + (i === 0 ? -8 : i === 2 ? 8 : 0)} y2={y - H - 14} pathLength={1} style={{ animationDelay: `${0.55 + i * 0.07}s` }} />
          ))}
          <polyline points={ring(H * 0.72).split(" ").slice(0, 3).join(" ")} pathLength={1} style={{ animationDelay: "0.95s" }} />
          <line x1={-8} y1={384 - 60} x2={256} y2={256 - H * 0.72} pathLength={1} style={{ animationDelay: "1.05s" }} />
          <line x1={520} y1={384 - 60} x2={256} y2={512 - H * 0.72} pathLength={1} style={{ animationDelay: "1.1s" }} />
        </g>
        <ellipse className="vt-build-wave" cx={256} cy={384 + BASE_H} rx={256} ry={128} stroke="var(--brand)" />
        <g className="vt-build-dust">
          {puffs.map(([x, y, dir], i) => (
            <circle key={i} cx={x} cy={y} r={30 + (i % 3) * 10} fill="#F4F1E9" style={{ ["--dx" as string]: `${dir * 60}px`, animationDelay: `${1.95 + (i % 3) * 0.04}s` }} />
          ))}
        </g>
        <g className="vt-build-sparkle" transform="translate(256 300)">
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const r = 150 + (i % 3) * 50;
            return (
              <path
                key={i}
                d="M0 -14 L3.5 -3.5 L14 0 L3.5 3.5 L0 14 L-3.5 3.5 L-14 0 L-3.5 -3.5 Z"
                fill={i % 3 === 0 ? "#72C6BD" : "#F2C06B"}
                style={{ ["--dx" as string]: `${Math.round(Math.cos(a) * r)}px`, ["--dy" as string]: `${Math.round(Math.sin(a) * r * 0.6 - 60)}px`, animationDelay: `${2.45 + (i % 5) * 0.05}s` }}
              />
            );
          })}
        </g>
      </svg>
      <div className="vt-build-ribbon">
        <i className="vt-build-ribbon-dot" />
        <span>
          <em>New neighbour moved in</em>
          <b>{name}</b>
        </span>
      </div>
    </>
  );
}
