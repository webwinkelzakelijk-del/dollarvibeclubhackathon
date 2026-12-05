import { memo } from "react";
import { SLAB_H } from "./iso";

/**
 * Tribe Center — the 2x2 plaza with its arch landmark.
 * Canvas: 1024 x 1024 whose plaza diamond is top (512,512) right (1024,768) bottom (512,1024) left (0,768).
 * If Lane E ships /world/plaza.svg (same canvas), we render that with <img>; this SVG is the fallback.
 */
const O = "#F4F1E9";
const SIGN = "#F2C06B";
const SCREEN = "#72C6BD";
const SH = "#566675";

function pillar(cx: number, cy: number, h: number, key: string) {
  const w = 30;
  const d = 15;
  return (
    <g key={key} strokeLinejoin="round" strokeWidth={3} stroke={O}>
      <polygon points={`${cx - w},${cy} ${cx},${cy + d} ${cx},${cy + d - h} ${cx - w},${cy - h}`} fill="#1B2431" />
      <polygon points={`${cx},${cy + d} ${cx + w},${cy} ${cx + w},${cy - h} ${cx},${cy + d - h}`} fill="#2A3545" />
      <polygon points={`${cx - w},${cy - h} ${cx},${cy - d - h} ${cx + w},${cy - h} ${cx},${cy + d - h}`} fill="#3A4757" />
      {/* carved bands */}
      <path d={`M${cx - w} ${cy - h * 0.25} L${cx} ${cy + d - h * 0.25} L${cx + w} ${cy - h * 0.25}`} fill="none" strokeWidth={2} opacity={0.55} />
      <path d={`M${cx - w} ${cy - h * 0.72} L${cx} ${cy + d - h * 0.72} L${cx + w} ${cy - h * 0.72}`} fill="none" strokeWidth={2} opacity={0.55} />
    </g>
  );
}

function lamp(x: number, y: number, key: string, delay: string) {
  return (
    <g key={key}>
      <ellipse cx={x} cy={y} rx={34} ry={17} fill={SIGN} opacity={0.08} className="vt-lamp-pool" style={{ animationDelay: delay }} />
      <line x1={x} y1={y} x2={x} y2={y - 92} stroke={O} strokeWidth={3} strokeLinecap="round" />
      <circle cx={x} cy={y - 100} r={10} fill={SIGN} stroke={O} strokeWidth={2.5} className="vt-lamp" style={{ animationDelay: delay }} />
      <circle cx={x} cy={y - 100} r={26} fill="url(#vtLampGlow)" className="vt-lamp" style={{ animationDelay: delay }} />
    </g>
  );
}

function tree(x: number, y: number, key: string) {
  return (
    <g key={key} stroke={O} strokeWidth={2.5} strokeLinejoin="round">
      <ellipse cx={x + 10} cy={y + 2} rx={22} ry={10} fill={SH} opacity={0.35} stroke="none" />
      <polygon points={`${x - 18},${y} ${x},${y + 9} ${x + 18},${y} ${x},${y - 9}`} fill="#1B2431" />
      <line x1={x} y1={y} x2={x} y2={y - 30} />
      <circle cx={x} cy={y - 52} r={26} fill="#22343A" />
      <path d={`M${x - 12} ${y - 58} q8 -10 18 -4`} fill="none" stroke={SCREEN} strokeWidth={2} opacity={0.7} />
    </g>
  );
}

export const PlazaArt = memo(function PlazaArt() {
  const cx = 512;
  const cy = 768;
  const H = 270;
  const lx = 352;
  const rx = 672;
  return (
    <svg className="vt-plaza-svg" width={1024} height={1024} viewBox="0 0 1024 1024" aria-hidden>
      <defs>
        <radialGradient id="vtPortal" cx="50%" cy="60%" r="60%">
          <stop offset="0%" stopColor={SCREEN} stopOpacity={0.55} />
          <stop offset="60%" stopColor={SCREEN} stopOpacity={0.12} />
          <stop offset="100%" stopColor={SCREEN} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="vtFloorGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={SIGN} stopOpacity={0.22} />
          <stop offset="100%" stopColor={SIGN} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="vtLampGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={SIGN} stopOpacity={0.5} />
          <stop offset="100%" stopColor={SIGN} stopOpacity={0} />
        </radialGradient>
        <clipPath id="vtPlazaClip">
          <polygon points="512,512 1024,768 512,1024 0,768" />
        </clipPath>
      </defs>

      {/* floor */}
      <polygon points="512,512 1024,768 512,1024 0,768" fill="#161E29" />
      <g clipPath="url(#vtPlazaClip)" stroke={SH} strokeWidth={1.5} opacity={0.55}>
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
      <ellipse cx={cx} cy={cy} rx={300} ry={150} fill="url(#vtFloorGlow)" className="vt-floor-glow" />
      <ellipse cx={cx} cy={cy} rx={236} ry={118} fill="none" stroke={SIGN} strokeWidth={2.5} strokeDasharray="10 12" opacity={0.6} className="vt-ring" />
      <ellipse cx={cx} cy={cy} rx={190} ry={95} fill="none" stroke={O} strokeWidth={2} opacity={0.35} />
      <polygon points="512,512 1024,768 512,1024 0,768" fill="none" stroke={O} strokeWidth={3} strokeLinejoin="round" />

      {/* trees + lamps around the square (back ones first) */}
      {tree(512, 600, "t1")}
      {lamp(300, 700, "l1", "0s")}
      {lamp(724, 700, "l2", "-1.3s")}
      {tree(200, 780, "t2")}
      {tree(824, 780, "t3")}

      {/* the arch — its plane runs along the plaza's horizontal diagonal, so it faces the viewer */}
      <ellipse cx={cx} cy={cy + 6} rx={200} ry={46} fill={SH} opacity={0.35} />
      <path d={`M${lx + 30} ${cy - H + 10} A ${(rx - lx) / 2 - 30} 150 0 0 1 ${rx - 30} ${cy - H + 10} L ${rx - 30} ${cy} L ${lx + 30} ${cy} Z`} fill="url(#vtPortal)" className="vt-portal" />
      {pillar(lx, cy, H, "pl")}
      {pillar(rx, cy, H, "pr")}
      <path
        d={`M${lx - 34} ${cy - H} A ${(rx - lx) / 2 + 34} 175 0 0 1 ${rx + 34} ${cy - H} L ${rx + 4} ${cy - H} A ${(rx - lx) / 2 - 4} 140 0 0 0 ${lx - 4} ${cy - H} Z`}
        fill="#222C3A"
        stroke={O}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path d={`M${lx - 18} ${cy - H - 10} A ${(rx - lx) / 2 + 18} 160 0 0 1 ${rx + 18} ${cy - H - 10}`} fill="none" stroke={SIGN} strokeWidth={2.5} strokeDasharray="2 14" strokeLinecap="round" className="vt-arch-lights" />
      {/* sign plate */}
      <g transform={`translate(${cx} ${cy - H - 168})`}>
        <rect x={-118} y={-26} width={236} height={52} rx={10} fill="#10151D" stroke={O} strokeWidth={3} />
        <rect x={-110} y={-18} width={220} height={36} rx={6} fill="none" stroke={SIGN} strokeWidth={1.5} opacity={0.5} />
        <text x={0} y={9} textAnchor="middle" fontFamily="var(--font-geist-sans), system-ui, sans-serif" fontWeight={700} fontSize={25} letterSpacing={4} fill={SIGN} className="vt-sign-text">
          TRIBE CENTER
        </text>
      </g>
      {/* keystone gem */}
      <polygon points={`${cx},${cy - H - 128} ${cx + 14},${cy - H - 112} ${cx},${cy - H - 96} ${cx - 14},${cy - H - 112}`} fill={SCREEN} stroke={O} strokeWidth={2.5} className="vt-gem" />

      {/* front decorations */}
      {lamp(512, 930, "l3", "-0.6s")}
      {tree(130, 800 + 30, "t4")}
    </svg>
  );
});

/** The plaza's 2x2 slab (left face darker, right face mid tone). */
export function PlazaSlab() {
  return (
    <svg className="vt-plaza-slab" width={1024} height={256 + SLAB_H + 4} viewBox={`0 768 1024 ${256 + SLAB_H + 4}`} aria-hidden>
      <polygon points={`0,768 512,1024 512,${1024 + SLAB_H} 0,${768 + SLAB_H}`} fill="#0B1017" stroke={O} strokeWidth={3} strokeLinejoin="round" />
      <polygon points={`512,1024 1024,768 1024,${768 + SLAB_H} 512,${1024 + SLAB_H}`} fill="#1E2734" stroke={O} strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}
