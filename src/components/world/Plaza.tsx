import { memo } from "react";

/**
 * Tribe Center — the 2x2 plaza with its arch landmark (concept-10 look: cream pavers, golden arch).
 * Canvas: 1024 x 1024 whose plaza diamond is top (512,512) right (1024,768) bottom (512,1024) left (0,768).
 * If Lane E ships /world/plaza.svg (same canvas), the host renders that with <img>; this SVG is the fallback.
 */
const INK = "#2B2119"; // tree outlines only
const GOLD = "#F2C06B";
const TEAL = "#72C6BD";
const BASE_H = 40;

function pillar(cx: number, cy: number, h: number, key: string) {
  const w = 30;
  const d = 15;
  return (
    <g key={key} strokeLinejoin="round" strokeWidth={2} className="pz-stroke">
      <polygon className="pz-arch-l" points={`${cx - w},${cy} ${cx},${cy + d} ${cx},${cy + d - h} ${cx - w},${cy - h}`} />
      <polygon className="pz-arch-r" points={`${cx},${cy + d} ${cx + w},${cy} ${cx + w},${cy - h} ${cx},${cy + d - h}`} />
      <polygon className="pz-arch-t" points={`${cx - w},${cy - h} ${cx},${cy - d - h} ${cx + w},${cy - h} ${cx},${cy + d - h}`} />
      <path className="pz-arch-edge" d={`M${cx} ${cy + d} L${cx} ${cy + d - h}`} />
      {[0.18, 0.5, 0.82].map((t) => (
        <path key={t} d={`M${cx - w} ${cy - h * t} L${cx} ${cy + d - h * t} L${cx + w} ${cy - h * t}`} fill="none" strokeWidth={1.5} opacity={0.18} />
      ))}
      {/* plinth */}
      <polygon points={`${cx - w - 10},${cy + 4} ${cx},${cy + d + 9} ${cx},${cy + d - 12} ${cx - w - 10},${cy - 17}`} className="pz-stone-l" />
      <polygon points={`${cx},${cy + d + 9} ${cx + w + 10},${cy + 4} ${cx + w + 10},${cy - 17} ${cx},${cy + d - 12}`} className="pz-stone-r" />
    </g>
  );
}

function lamp(x: number, y: number, key: string, delay: string) {
  return (
    <g key={key}>
      <ellipse cx={x} cy={y} rx={46} ry={23} fill={GOLD} className="vt-lamp-pool pz-night" style={{ animationDelay: delay }} />
      <line x1={x} y1={y} x2={x} y2={y - 92} className="pz-post" strokeWidth={4} strokeLinecap="round" />
      <circle cx={x} cy={y - 100} r={30} fill="url(#vtLampGlow)" className="vt-lamp pz-night" style={{ animationDelay: delay }} />
      <rect x={x - 8} y={y - 112} width={16} height={22} rx={4} className="pz-lamp-head" strokeWidth={2} style={{ animationDelay: delay }} />
    </g>
  );
}

function tree(x: number, y: number, key: string, s = 1) {
  return (
    <g key={key} className="pz-tree" stroke={INK} strokeWidth={2} strokeLinejoin="round">
      <ellipse cx={x + 14 * s} cy={y + 3} rx={30 * s} ry={13 * s} fill="#000" opacity={0.18} stroke="none" />
      <line x1={x} y1={y} x2={x} y2={y - 30 * s} stroke="#5A4027" strokeWidth={6 * s} />
      <circle cx={x} cy={y - 50 * s} r={27 * s} fill="#4F8B5C" />
      <circle cx={x - 12 * s} cy={y - 62 * s} r={15 * s} fill="#67A672" stroke="none" />
      <circle cx={x + 10 * s} cy={y - 40 * s} r={10 * s} fill="#3E7449" stroke="none" />
    </g>
  );
}

function bench(x: number, y: number, key: string, flip = false) {
  const k = flip ? -1 : 1;
  return (
    <g key={key} className="pz-stroke" strokeWidth={2} strokeLinejoin="round">
      <polygon points={`${x - 30 * k},${y - 15} ${x + 30 * k},${y + 15} ${x + 30 * k},${y + 7} ${x - 30 * k},${y - 23}`} className="pz-stone-r" />
      <polygon points={`${x - 30 * k},${y - 23} ${x + 30 * k},${y + 7} ${x + 30 * k},${y - 13} ${x - 30 * k},${y - 43}`} className="pz-stone-l" />
    </g>
  );
}

export const PlazaArt = memo(function PlazaArt() {
  const cx = 512;
  const cy = 768;
  const H = 280;
  const lx = 352;
  const rx = 672;
  const D = "512,512 1024,768 512,1024 0,768";
  return (
    <svg className="vt-plaza-svg" width={1024} height={1024} viewBox="0 0 1024 1024" aria-hidden>
      <defs>
        <radialGradient id="vtPortal" cx="50%" cy="65%" r="60%">
          <stop offset="0%" stopColor="#FFF6E2" stopOpacity={0.75} />
          <stop offset="45%" stopColor="#F4E2BE" stopOpacity={0.25} />
          <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="vtFloorGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE3A0" stopOpacity={0.55} />
          <stop offset="100%" stopColor="#FFE3A0" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="vtLampGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE7A8" stopOpacity={0.9} />
          <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="vtWater" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#B7EDE6" />
          <stop offset="100%" stopColor={TEAL} />
        </radialGradient>
        <linearGradient id="vtGoldL" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFD98C" />
          <stop offset="100%" stopColor="#F2C06B" />
        </linearGradient>
        <linearGradient id="vtGoldR" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#D49C47" />
          <stop offset="100%" stopColor="#B98236" />
        </linearGradient>
        <linearGradient id="vtArch" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE09A" />
          <stop offset="100%" stopColor="#E0A54E" />
        </linearGradient>
        <clipPath id="vtPlazaClip">
          <polygon points={D} />
        </clipPath>
      </defs>

      {/* cream paver floor */}
      <polygon points={D} className="pz-floor" />
      <g clipPath="url(#vtPlazaClip)">
        <g className="pz-lines" strokeWidth={2}>
          {Array.from({ length: 15 }, (_, i) => {
            const t = (i + 1) / 16;
            return (
              <g key={i}>
                <line x1={512 - 512 * t} y1={512 + 256 * t} x2={1024 - 512 * t} y2={768 + 256 * t} />
                <line x1={512 + 512 * t} y1={512 + 256 * t} x2={512 * t} y2={768 + 256 * t} />
              </g>
            );
          })}
        </g>
        {/* worn paver highlights */}
        {Array.from({ length: 26 }, (_, i) => {
          const u = ((i * 37) % 16) / 16;
          const v = ((i * 53 + 5) % 16) / 16;
          const x = 512 + (u - v) * 512 + 16;
          const y = 512 + (u + v) * 256 + 16;
          return <polygon key={i} className="pz-tile" points={`${x},${y - 12} ${x + 24},${y} ${x},${y + 12} ${x - 24},${y}`} />;
        })}
        <ellipse cx={cx} cy={cy} rx={330} ry={165} fill="url(#vtFloorGlow)" className="vt-floor-glow pz-night" />
      </g>
      {/* mosaic ring */}
      <ellipse cx={cx} cy={cy} rx={250} ry={125} fill="none" className="pz-ring" strokeWidth={8} />
      <ellipse cx={cx} cy={cy} rx={250} ry={125} fill="none" className="pz-ring-light" strokeWidth={2} />
      <polygon points={D} fill="none" className="pz-edge" strokeWidth={2.5} strokeLinejoin="round" />

      {/* back decorations */}
      {tree(512, 590, "t1", 0.9)}
      {tree(420, 620, "t1b", 0.7)}
      {tree(604, 620, "t1c", 0.7)}
      {lamp(268, 712, "l1", "0s")}
      {lamp(756, 712, "l2", "-1.3s")}
      {bench(180, 790, "b1")}
      {bench(844, 790, "b2", true)}

      {/* fountain under the arch */}
      <ellipse cx={cx} cy={cy + 8} rx={92} ry={46} className="pz-stone-r pz-stroke" strokeWidth={2} />
      <ellipse cx={cx} cy={cy} rx={92} ry={46} className="pz-stone-l pz-stroke" strokeWidth={2} />
      <ellipse cx={cx} cy={cy} rx={74} ry={36} fill="url(#vtWater)" />
      <ellipse cx={cx} cy={cy} rx={50} ry={24} fill="none" stroke="#E9FBF8" strokeWidth={2} opacity={0.8} className="vt-ripple" />
      <path d={`M${cx} ${cy - 4} C ${cx - 4} ${cy - 50}, ${cx - 30} ${cy - 56}, ${cx - 40} ${cy - 20} M${cx} ${cy - 4} C ${cx + 4} ${cy - 50}, ${cx + 30} ${cy - 56}, ${cx + 40} ${cy - 20} M${cx} ${cy - 4} L${cx} ${cy - 62}`} fill="none" stroke="#DFF8F4" strokeWidth={4} strokeLinecap="round" className="vt-spray" />

      {/* the arch — its plane runs along the plaza's horizontal diagonal, so it faces the viewer */}
      <path d={`M${lx + 30} ${cy - H + 10} A ${(rx - lx) / 2 - 30} 150 0 0 1 ${rx - 30} ${cy - H + 10} L ${rx - 30} ${cy - 30} L ${lx + 30} ${cy - 30} Z`} fill="url(#vtPortal)" className="vt-portal pz-night" />
      {pillar(lx, cy, H, "pl")}
      {pillar(rx, cy, H, "pr")}
      <path
        d={`M${lx - 34} ${cy - H} A ${(rx - lx) / 2 + 34} 175 0 0 1 ${rx + 34} ${cy - H} L ${rx + 4} ${cy - H} A ${(rx - lx) / 2 - 4} 140 0 0 0 ${lx - 4} ${cy - H} Z`}
        className="pz-arch pz-stroke"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path d={`M${lx - 34} ${cy - H} A ${(rx - lx) / 2 + 34} 175 0 0 1 ${rx + 34} ${cy - H}`} fill="none" className="vt-arch-glow pz-night" strokeWidth={16} />
      <path d={`M${lx - 33} ${cy - H} A ${(rx - lx) / 2 + 33} 174 0 0 1 ${rx + 33} ${cy - H}`} fill="none" className="pz-arch-edge" strokeWidth={2.5} />
      <path d={`M${lx + 5} ${cy - H} A ${(rx - lx) / 2 - 5} 139 0 0 1 ${rx - 5} ${cy - H}`} fill="none" className="pz-arch-edge vt-arch-sweep" strokeWidth={2} />
      {/* keystone gem */}
      <polygon points={`${cx},${cy - H - 132} ${cx + 15},${cy - H - 115} ${cx},${cy - H - 98} ${cx - 15},${cy - H - 115}`} fill={TEAL} className="vt-gem pz-night" />

      {/* sign plate in front */}
      <g transform={`translate(${cx} ${cy + 150})`}>
        <polygon points="-150,-30 150,-30 150,22 -150,22" className="pz-sign" strokeWidth={2} strokeLinejoin="round" />
        <polygon points="-150,22 150,22 150,32 -150,32" className="pz-sign-side" />
        <text x={0} y={9} textAnchor="middle" fontFamily="var(--font-geist-sans), system-ui, sans-serif" fontWeight={700} fontSize={30} letterSpacing={0.5} className="pz-sign-text">
          Tribe Center
        </text>
        <line x1={-110} y1={32} x2={-110} y2={58} className="pz-post" strokeWidth={4} />
        <line x1={110} y1={32} x2={110} y2={58} className="pz-post" strokeWidth={4} />
      </g>

      {/* front decorations */}
      {lamp(318, 880, "l3", "-0.6s")}
      {lamp(706, 880, "l4", "-2s")}
      {tree(118, 790, "t4", 0.75)}
      {tree(906, 790, "t5", 0.75)}
    </svg>
  );
});

/** The plaza's 2x2 plinth (same daylight-driven glass/slate style as the rooms). */
export function PlazaSlab() {
  const h = BASE_H;
  return (
    <svg className="vt-plaza-slab" width={1024} height={256 + h + 4} viewBox={`0 767 1024 ${256 + h + 4}`} aria-hidden>
      <polygon className="vt-pl-l" points={`0,768 512,1024 512,${1024 + h} 0,${768 + h}`} />
      <polygon className="vt-pl-r" points={`512,1024 1024,768 1024,${768 + h} 512,${1024 + h}`} />
      <polygon className="vt-pl-sheen" points={`0,770 512,1026 512,${1024 + h * 0.42} 0,${768 + h * 0.42}`} />
      <path className="vt-pl-edge-b" d={`M0 ${768 + h} L512 ${1024 + h} L1024 ${768 + h}`} />
      <path className="vt-pl-corner" d={`M512 1024 L512 ${1024 + h}`} />
      <path className="vt-pl-edge" d="M0 768.5 L512 1024.5 L1024 768.5" />
    </svg>
  );
}
