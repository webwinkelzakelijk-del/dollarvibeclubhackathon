"use client";
import { cx } from "@/components/ui/cx";
import { plotTier, TIERS, type PlotTier } from "@/lib/business/plans";

export type Cell = [number, number];
import { cellToTerrace, terraceLabel } from "@/lib/terraces";

export type Occupied = { x: number; y: number; name: string; color?: string | null };

const TW = 34;
const TH = TW / 2;
const PLAZA: Cell[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

const top = (x: number, y: number) => ({ sx: ((x - y) * TW) / 2, sy: ((x + y) * TH) / 2 });
const diamond = (x: number, y: number, lift = 0) => {
  const { sx, sy } = top(x, y);
  return `M${sx} ${sy - lift} l${TW / 2} ${TH / 2} l${-TW / 2} ${TH / 2} l${-TW / 2} ${-TH / 2}Z`;
};

/** Mini isometric map of the world grid: plaza, placed rooms, and clickable open slots. */
export function SlotPicker({
  slots,
  occupied,
  value,
  onChange,
  className,
  requested,
  footprint = 1,
}: {
  slots: Cell[];
  occupied: Occupied[];
  value: Cell | null;
  onChange: (c: Cell) => void;
  className?: string;
  requested?: Cell | null;
  footprint?: number;
}) {
  type Item = { x: number; y: number; kind: "plaza" | "room" | "slot"; name?: string; rank?: number; color?: string | null };
  const items: Item[] = [
    ...PLAZA.map(([x, y]) => ({ x, y, kind: "plaza" as const })),
    ...occupied.map((o) => ({ x: o.x, y: o.y, kind: "room" as const, name: o.name, color: o.color })),
    ...slots.map(([x, y], i) => ({ x, y, kind: "slot" as const, rank: i })),
  ].sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const it of items) {
    const { sx, sy } = top(it.x, it.y);
    minX = Math.min(minX, sx - TW / 2);
    maxX = Math.max(maxX, sx + TW / 2);
    minY = Math.min(minY, sy - 14);
    maxY = Math.max(maxY, sy + TH + 6);
  }
  const pad = 10;
  const vb = `${minX - pad} ${minY - pad - 16} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2 + 16}`;
  const sel = value ? `${value[0]},${value[1]}` : "";

  return (
    <svg viewBox={vb} className={cx("w-full touch-manipulation", className)} role="group" aria-label="Choose a plot on the world map">
      {items.map((it) => {
        const key = `${it.kind}:${it.x},${it.y}`;
        if (it.kind === "plaza") return <path key={key} d={diamond(it.x, it.y)} fill="#F4F1E9" fillOpacity="0.08" stroke="#9FD8D1" strokeOpacity="0.6" strokeWidth="1" />;
        if (it.kind === "room") {
          const { sx, sy } = top(it.x, it.y);
          const lift = 6;
          return (
            <g key={key}>
              <title>{`${it.name} (${it.x}, ${it.y})`}</title>
              <path d={`M${sx - TW / 2} ${sy + TH / 2 - lift} v${lift} l${TW / 2} ${TH / 2} v${-lift}Z`} fill="#222A35" />
              <path d={`M${sx + TW / 2} ${sy + TH / 2 - lift} v${lift} l${-TW / 2} ${TH / 2} v${-lift}Z`} fill="#121A26" />
              <path d={diamond(it.x, it.y, lift)} fill="#222D3E" stroke={it.color ?? "#F4F1E9"} strokeOpacity={it.color ? 0.9 : 0.4} strokeWidth="1.1" />
              <rect x={sx - 5} y={sy - lift + TH / 2 - 6} width="10" height="7" rx="1.5" fill={it.color ?? "#9FD8D1"} opacity="0.85" />
            </g>
          );
        }
        const k = `${it.x},${it.y}`;
        const isSel = k === sel;
        const isReq = !!requested && requested[0] === it.x && requested[1] === it.y;
        const { sx, sy } = top(it.x, it.y);
        const tier = TIERS[plotTier(it.x, it.y)];
        return (
          <g
            key={key}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            aria-label={`${terraceLabel(cellToTerrace(it.x, it.y))} · plot (${it.x}, ${it.y})${isReq ? " · requested by the owner" : ""}`}
            onClick={() => onChange([it.x, it.y])}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onChange([it.x, it.y]);
              }
            }}
            className="cursor-pointer outline-none [&:focus-visible>path]:stroke-[#F4F1E9]"
          >
            <title>{`${terraceLabel(cellToTerrace(it.x, it.y))} · plot (${it.x}, ${it.y})`}</title>
            <path
              d={diamond(it.x, it.y)}
              fill={tier.color}
              fillOpacity={isSel ? 0.85 : 0.1}
              stroke={tier.color}
              strokeWidth={isSel ? 1.6 : 1}
              strokeDasharray={isSel ? undefined : "3 3"}
              className="transition-[fill-opacity] duration-150 hover:[fill-opacity:0.4]"
            />
            {isSel && footprint > 1 && (
              <path
                d={`M${sx} ${sy} l${TW} ${TH} l${-TW} ${TH} l${-TW} ${-TH}Z`}
                fill="none"
                stroke={tier.color}
                strokeWidth="1.2"
                strokeDasharray="2 2"
                pointerEvents="none"
              />
            )}
            {cellToTerrace(it.x, it.y).premium && (
              <text x={sx} y={sy + TH / 2 + 3} textAnchor="middle" fontSize="8" fill="#9FD8D1" pointerEvents="none">
                ★
              </text>
            )}
            {isReq && <circle cx={sx} cy={sy + TH / 2} r="3" fill="none" stroke="#F4F1E9" strokeWidth="1.2" pointerEvents="none" />}
            {isSel && (
              <g className="vt-drop" style={{ transformOrigin: `${sx}px ${sy}px` }}>
                <path d={`M${sx} ${sy + TH / 2 - 2} l-5 -9 a6 6 0 1 1 10 0 z`} fill="#9FD8D1" stroke="#10151d" strokeWidth="1" />
                <circle cx={sx} cy={sy + TH / 2 - 14.5} r="2" fill="#10151d" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Legend for plot tiers (prices are simulated). */
export function TierLegend({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cx("flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[#F4F1E9]/65", className)}>
      {(Object.keys(TIERS) as PlotTier[]).map((t) => (
        <span key={t} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] border" style={{ borderColor: TIERS[t].color, background: `${TIERS[t].color}33` }} />
          <b className="font-semibold text-[#F4F1E9]/85">{TIERS[t].label}</b> {TIERS[t].price}
          {!compact && <span className="text-[#F4F1E9]/40">· {TIERS[t].note}</span>}
        </span>
      ))}
    </div>
  );
}
