import { memo } from "react";
import type { LiveRoom } from "./types";
import { ART_SCALE, roomArtBox, SLAB_H, towerTiles, zIndexOf } from "./iso";

/** Thickness (canvas px) of the base slab under every room. Tower segments are SLAB_H each. */
export const BASE_H = 64;

type Band = { h: number; left: string; right: string; kind: "pave" | "stone" | "earth" };
const BASE_BANDS: Band[] = [
  { h: 12, left: "#E9E0CD", right: "#C7BBA3", kind: "pave" },
  { h: 20, left: "#8B9BAC", right: "#64768A", kind: "stone" },
  { h: 32, left: "#8D6642", right: "#674A2F", kind: "earth" },
];
const SEG_BANDS: Band[] = [
  { h: 6, left: "#E9E0CD", right: "#C7BBA3", kind: "pave" },
  { h: 10, left: "#8B9BAC", right: "#64768A", kind: "stone" },
  { h: 12, left: "#8D6642", right: "#674A2F", kind: "earth" },
];

/**
 * Concept-10 slab body under a 512-canvas floor diamond: cream paver edge, blue-grey stone band,
 * brown earth layer. Key light upper-left, so the left face is lighter and the right face darker.
 */
function SlabSvg({ bands, seed }: { bands: Band[]; seed: number }) {
  const total = bands.reduce((a, b) => a + b.h, 0);
  let y = 0;
  const parts: React.ReactNode[] = [];
  bands.forEach((b, bi) => {
    const a = y;
    const z = y + b.h;
    parts.push(
      <polygon key={`l${bi}`} points={`0,${a} 256,${128 + a} 256,${128 + z} 0,${z}`} fill={b.left} />,
      <polygon key={`r${bi}`} points={`256,${128 + a} 512,${a} 512,${z} 256,${128 + z}`} fill={b.right} />,
    );
    if (b.kind === "stone") {
      // staggered stone blocks
      for (let i = 1; i < 8; i++) {
        const x = i * 32 + (seed % 2 ? 10 : 0);
        if (x >= 252) break;
        parts.push(<line key={`sl${bi}${i}`} x1={x} y1={x / 2 + a + 1} x2={x} y2={x / 2 + z - 1} stroke="#4C5A69" strokeWidth={2} />);
        const xr = 512 - x;
        parts.push(<line key={`sr${bi}${i}`} x1={xr} y1={(512 - xr) / 2 + a + 1} x2={xr} y2={(512 - xr) / 2 + z - 1} stroke="#3C4856" strokeWidth={2} />);
      }
      parts.push(
        <path key={`sh${bi}`} d={`M2 ${a + 1.5} L256 ${128 + a + 1.5} L510 ${a + 1.5}`} stroke="rgba(255,255,255,0.25)" strokeWidth={2} fill="none" />,
      );
    } else if (b.kind === "earth") {
      for (let i = 0; i < 9; i++) {
        const t = ((i * 37 + seed * 13) % 100) / 100;
        const left = i % 2 === 0;
        const x = left ? 12 + t * 230 : 268 + t * 230;
        const base = left ? x / 2 : (512 - x) / 2;
        const yy = base + a + 5 + ((i * 7 + seed) % Math.max(1, b.h - 10));
        parts.push(<ellipse key={`e${bi}${i}`} cx={x} cy={yy} rx={6 + (i % 3) * 3} ry={3 + (i % 2) * 2} fill={left ? "#A88058" : "#7E5C3C"} opacity={0.85} />);
      }
    } else {
      parts.push(<path key={`p${bi}`} d={`M0 ${a} L256 ${128 + a} L512 ${a}`} stroke="rgba(255,255,255,0.55)" strokeWidth={2.5} fill="none" />);
    }
    y = z;
  });
  return (
    <>
      {parts}
      <path d={`M0 0 L0 ${total} L256 ${128 + total} L512 ${total} L512 0 M256 128 L256 ${128 + total}`} fill="none" stroke="rgba(16,21,29,0.55)" strokeWidth={2} strokeLinejoin="round" />
    </>
  );
}

/** Slab assets from Lane E (public/world/*.webp), feature-detected on the server. */
export type SlabAssets = { base: string | null; segment: string | null };

function Slab({ index, total, assets, seed }: { index: number; total: number; assets: SlabAssets; seed: number }) {
  const isBase = index === total - 1;
  const top = 384 + index * SLAB_H;
  const h = isBase ? BASE_H : SLAB_H;
  const cls = `vt-slab${isBase ? " vt-slab-base" : " vt-slab-stack"}`;
  const src = isBase ? assets.base : assets.segment;
  if (src) {
    // Lane E art: same 512-wide alignment as the room art (floor diamond at y 256..512).
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={cls} src={src} alt="" width={512} style={{ top: index * SLAB_H, zIndex: total - index }} decoding="async" draggable={false} />;
  }
  return (
    <svg className={cls} style={{ top, zIndex: total - index }} width={512} height={128 + h + 2} viewBox={`0 0 512 ${128 + h + 2}`} aria-hidden>
      <SlabSvg bands={isBase ? BASE_BANDS : SEG_BANDS} seed={seed + index} />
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
  assets: SlabAssets;
};

/**
 * A room on the map: slab/tower + art, positioned so the art's floor diamond sits exactly on its cell.
 * The whole tile is one absolutely-positioned box in the depth layer (z-index = painter's order).
 */
export const RoomTile = memo(function RoomTile({ room, hovered, focused, dimmed, building, growing, highlighted, eager, revealDelay, assets }: RoomTileProps) {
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
      {building && <Construction name={room.profile.name} />}
      <div className="vt-room-lift">
        <div className="vt-room-tower">
          {Array.from({ length: tiles }, (_, i) => (
            <Slab key={i === tiles - 1 ? "base" : `seg${i}`} index={i} total={tiles} assets={assets} seed={Math.abs(room.x * 7 + room.y * 3)} />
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
          <polygon points="256,256 512,384 256,512 0,384" fill="rgba(242,192,107,0.12)" />
          <polygon points="256,256 512,384 256,512 0,384" fill="none" stroke="#F2C06B" strokeWidth={5} strokeDasharray="22 14" filter="url(#vtGlow)" className="vt-build-ghost-dash" />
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
        <g className="vt-build-scaffold" stroke="#C99A55" strokeWidth={6} strokeLinecap="round" fill="none">
          {corners.map(([x, y], i) => (
            <line key={i} x1={x + (i === 0 ? -8 : i === 2 ? 8 : 0)} y1={y + 6} x2={x + (i === 0 ? -8 : i === 2 ? 8 : 0)} y2={y - H - 14} pathLength={1} style={{ animationDelay: `${0.55 + i * 0.07}s` }} />
          ))}
          <polyline points={ring(H * 0.72).split(" ").slice(0, 3).join(" ")} pathLength={1} style={{ animationDelay: "0.95s" }} />
          <line x1={-8} y1={384 - 60} x2={256} y2={256 - H * 0.72} pathLength={1} style={{ animationDelay: "1.05s" }} />
          <line x1={520} y1={384 - 60} x2={256} y2={512 - H * 0.72} pathLength={1} style={{ animationDelay: "1.1s" }} />
        </g>
        <ellipse className="vt-build-wave" cx={256} cy={384 + BASE_H} rx={256} ry={128} />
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
        <span className="vt-build-ribbon-star">★</span>
        <span>
          <b>New neighbor moved in!</b>
          <i>{name}</i>
        </span>
        <span className="vt-build-ribbon-star">★</span>
      </div>
    </>
  );
}
