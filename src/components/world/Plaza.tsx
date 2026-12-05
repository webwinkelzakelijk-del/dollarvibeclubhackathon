import { memo } from "react";

/**
 * Tribe Center — the 2x2 plaza with its arch landmark (concept-10 look: cream pavers, golden arch).
 * Canvas: 1024 x 1024 whose plaza diamond is top (512,512) right (1024,768) bottom (512,1024) left (0,768).
 * If Lane E ships /world/plaza.svg (same canvas), the host renders that with <img>; this SVG is the fallback.
 */
const INK = "#2B2119";
const GOLD = "#F2C06B";
const TEAL = "#72C6BD";
const BASE_H = 64;

function pillar(cx: number, cy: number, h: number, key: string) {
  const w = 30;
  const d = 15;
  return (
    <g key={key} strokeLinejoin="round" strokeWidth={3} stroke={INK}>
      <polygon points={`${cx - w},${cy} ${cx},${cy + d} ${cx},${cy + d - h} ${cx - w},${cy - h}`} fill="url(#vtGoldL)" />
      <polygon points={`${cx},${cy + d} ${cx + w},${cy} ${cx + w},${cy - h} ${cx},${cy + d - h}`} fill="url(#vtGoldR)" />
      <polygon points={`${cx - w},${cy - h} ${cx},${cy - d - h} ${cx + w},${cy - h} ${cx},${cy + d - h}`} fill="#FBE6B2" />
      {[0.18, 0.5, 0.82].map((t) => (
        <path key={t} d={`M${cx - w} ${cy - h * t} L${cx} ${cy + d - h * t} L${cx + w} ${cy - h * t}`} fill="none" strokeWidth={2} opacity={0.35} />
      ))}
      {/* plinth */}
      <polygon points={`${cx - w - 10},${cy + 4} ${cx},${cy + d + 9} ${cx},${cy + d - 12} ${cx - w - 10},${cy - 17}`} fill="#D9CDB6" />
      <polygon points={`${cx},${cy + d + 9} ${cx + w + 10},${cy + 4} ${cx + w + 10},${cy - 17} ${cx},${cy + d - 12}`} fill="#B5A88F" />
    </g>
  );
}

function lamp(x: number, y: number, key: string, delay: string) {
  return (
    <g key={key}>
      <ellipse cx={x} cy={y} rx={46} ry={23} fill={GOLD} opacity={0.22} className="vt-lamp-pool" style={{ animationDelay: delay }} />
      <line x1={x} y1={y} x2={x} y2={y - 92} stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <circle cx={x} cy={y - 100} r={30} fill="url(#vtLampGlow)" className="vt-lamp" style={{ animationDelay: delay }} />
      <rect x={x - 8} y={y - 112} width={16} height={22} rx={4} fill="#FFE7A8" stroke={INK} strokeWidth={2.5} className="vt-lamp" style={{ animationDelay: delay }} />
    </g>
  );
}

function tree(x: number, y: number, key: string, s = 1) {
  return (
    <g key={key} stroke={INK} strokeWidth={2.5} strokeLinejoin="round">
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
    <g key={key} stroke={INK} strokeWidth={2.5} strokeLinejoin="round">
      <polygon points={`${x - 30 * k},${y - 15} ${x + 30 * k},${y + 15} ${x + 30 * k},${y + 7} ${x - 30 * k},${y - 23}`} fill="#A77A4C" />
      <polygon points={`${x - 30 * k},${y - 23} ${x + 30 * k},${y + 7} ${x + 30 * k},${y - 13} ${x - 30 * k},${y - 43}`} fill="#C18F5B" />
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
          <stop offset="0%" stopColor="#FFF3D0" stopOpacity={0.85} />
          <stop offset="45%" stopColor={GOLD} stopOpacity={0.35} />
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
      <polygon points={D} fill="#DCD0B8" />
      <g clipPath="url(#vtPlazaClip)">
        <g stroke="#B3A68D" strokeWidth={2}>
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
          return <polygon key={i} points={`${x},${y - 12} ${x + 24},${y} ${x},${y + 12} ${x - 24},${y}`} fill={i % 3 ? "#E7DDC8" : "#CBBEA4"} opacity={0.8} />;
        })}
        <ellipse cx={cx} cy={cy} rx={330} ry={165} fill="url(#vtFloorGlow)" className="vt-floor-glow" />
      </g>
      {/* mosaic ring */}
      <ellipse cx={cx} cy={cy} rx={250} ry={125} fill="none" stroke="#B89A66" strokeWidth={10} opacity={0.55} />
      <ellipse cx={cx} cy={cy} rx={250} ry={125} fill="none" stroke={GOLD} strokeWidth={3} strokeDasharray="14 12" className="vt-ring" />
      <polygon points={D} fill="none" stroke="#F4F1E9" strokeWidth={3} strokeLinejoin="round" opacity={0.9} />

      {/* back decorations */}
      {tree(512, 590, "t1", 0.9)}
      {tree(420, 620, "t1b", 0.7)}
      {tree(604, 620, "t1c", 0.7)}
      {lamp(268, 712, "l1", "0s")}
      {lamp(756, 712, "l2", "-1.3s")}
      {bench(180, 790, "b1")}
      {bench(844, 790, "b2", true)}

      {/* fountain under the arch */}
      <ellipse cx={cx} cy={cy + 8} rx={92} ry={46} fill="#B5A88F" stroke={INK} strokeWidth={3} />
      <ellipse cx={cx} cy={cy} rx={92} ry={46} fill="#E6DCC6" stroke={INK} strokeWidth={3} />
      <ellipse cx={cx} cy={cy} rx={74} ry={36} fill="url(#vtWater)" stroke={INK} strokeWidth={2} />
      <ellipse cx={cx} cy={cy} rx={50} ry={24} fill="none" stroke="#E9FBF8" strokeWidth={2} opacity={0.8} className="vt-ripple" />
      <path d={`M${cx} ${cy - 4} C ${cx - 4} ${cy - 50}, ${cx - 30} ${cy - 56}, ${cx - 40} ${cy - 20} M${cx} ${cy - 4} C ${cx + 4} ${cy - 50}, ${cx + 30} ${cy - 56}, ${cx + 40} ${cy - 20} M${cx} ${cy - 4} L${cx} ${cy - 62}`} fill="none" stroke="#DFF8F4" strokeWidth={4} strokeLinecap="round" className="vt-spray" />

      {/* the arch — its plane runs along the plaza's horizontal diagonal, so it faces the viewer */}
      <path d={`M${lx + 30} ${cy - H + 10} A ${(rx - lx) / 2 - 30} 150 0 0 1 ${rx - 30} ${cy - H + 10} L ${rx - 30} ${cy - 30} L ${lx + 30} ${cy - 30} Z`} fill="url(#vtPortal)" className="vt-portal" />
      {pillar(lx, cy, H, "pl")}
      {pillar(rx, cy, H, "pr")}
      <path
        d={`M${lx - 34} ${cy - H} A ${(rx - lx) / 2 + 34} 175 0 0 1 ${rx + 34} ${cy - H} L ${rx + 4} ${cy - H} A ${(rx - lx) / 2 - 4} 140 0 0 0 ${lx - 4} ${cy - H} Z`}
        fill="url(#vtArch)"
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path d={`M${lx - 18} ${cy - H - 8} A ${(rx - lx) / 2 + 18} 158 0 0 1 ${rx + 18} ${cy - H - 8}`} fill="none" stroke="#FFF6DC" strokeWidth={4} strokeDasharray="2 16" strokeLinecap="round" className="vt-arch-lights" />
      <path d={`M${lx - 34} ${cy - H} A ${(rx - lx) / 2 + 34} 175 0 0 1 ${rx + 34} ${cy - H}`} fill="none" stroke={GOLD} strokeWidth={14} opacity={0.35} className="vt-arch-glow" />
      {/* keystone gem */}
      <polygon points={`${cx},${cy - H - 132} ${cx + 15},${cy - H - 115} ${cx},${cy - H - 98} ${cx - 15},${cy - H - 115}`} fill={TEAL} stroke={INK} strokeWidth={2.5} className="vt-gem" />

      {/* sign plate in front */}
      <g transform={`translate(${cx} ${cy + 150})`}>
        <polygon points="-150,-30 150,-30 150,22 -150,22" fill="#10151D" stroke={GOLD} strokeWidth={3} strokeLinejoin="round" />
        <polygon points="-150,22 150,22 150,32 -150,32" fill="#070A0F" />
        <text x={0} y={9} textAnchor="middle" fontFamily="var(--font-geist-sans), system-ui, sans-serif" fontWeight={800} fontSize={30} letterSpacing={1} fill="#F4F1E9">
          Tribe Center
        </text>
        <line x1={-110} y1={32} x2={-110} y2={58} stroke={INK} strokeWidth={5} />
        <line x1={110} y1={32} x2={110} y2={58} stroke={INK} strokeWidth={5} />
      </g>

      {/* front decorations */}
      {lamp(318, 880, "l3", "-0.6s")}
      {lamp(706, 880, "l4", "-2s")}
      {tree(118, 790, "t4", 0.75)}
      {tree(906, 790, "t5", 0.75)}
    </svg>
  );
});

/** The plaza's 2x2 slab body: cream paver edge, blue-grey stone band, brown earth (left face lit). */
export function PlazaSlab() {
  const bands = [
    { h: 12, l: "#E9E0CD", r: "#C7BBA3" },
    { h: 20, l: "#8B9BAC", r: "#64768A" },
    { h: 32, l: "#8D6642", r: "#674A2F" },
  ];
  let y = 0;
  const out: React.ReactNode[] = [];
  bands.forEach((b, i) => {
    const a = y;
    const z = y + b.h;
    out.push(
      <polygon key={`l${i}`} points={`0,${768 + a} 512,${1024 + a} 512,${1024 + z} 0,${768 + z}`} fill={b.l} />,
      <polygon key={`r${i}`} points={`512,${1024 + a} 1024,${768 + a} 1024,${768 + z} 512,${1024 + z}`} fill={b.r} />,
    );
    if (i === 1)
      for (let k = 1; k < 16; k++) {
        const x = k * 32;
        out.push(<line key={`s${k}`} x1={x} y1={768 + x / 2 + a + 1} x2={x} y2={768 + x / 2 + z - 1} stroke="#4C5A69" strokeWidth={2} />);
        out.push(<line key={`t${k}`} x1={1024 - x} y1={768 + x / 2 + a + 1} x2={1024 - x} y2={768 + x / 2 + z - 1} stroke="#3C4856" strokeWidth={2} />);
      }
    if (i === 2)
      for (let k = 0; k < 14; k++) {
        const left = k % 2 === 0;
        const x = left ? 20 + ((k * 71) % 470) : 534 + ((k * 71) % 470);
        const base = left ? x / 2 : (1024 - x) / 2;
        out.push(<ellipse key={`e${k}`} cx={x} cy={768 + base + a + 8 + ((k * 7) % 18)} rx={7 + (k % 3) * 3} ry={4} fill={left ? "#A88058" : "#7E5C3C"} />);
      }
    y = z;
  });
  return (
    <svg className="vt-plaza-slab" width={1024} height={256 + BASE_H + 4} viewBox={`0 768 1024 ${256 + BASE_H + 4}`} aria-hidden>
      {out}
      <path d={`M0 768 L0 ${768 + BASE_H} L512 ${1024 + BASE_H} L1024 ${768 + BASE_H} L1024 768 M512 1024 L512 ${1024 + BASE_H}`} fill="none" stroke="rgba(16,21,29,0.55)" strokeWidth={2} />
    </svg>
  );
}
