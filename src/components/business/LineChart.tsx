"use client";
import { useMemo, useState } from "react";

type Point = { day: string; visitors: number; profileOpens: number; ctaClicks: number };
const SERIES = [
  { key: "visitors", label: "Visitors", color: "#72C6BD" },
  { key: "profileOpens", label: "Profile opens", color: "#F2C06B" },
  { key: "ctaClicks", label: "CTA clicks", color: "#A9B7FF" },
] as const;

function niceMax(v: number) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
const fmtDay = (d: string, long: boolean) => {
  const dt = new Date(d + "T00:00:00Z");
  return long ? dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
};

/** Dependency-free SVG line chart with an area under visitors and a hover readout. */
export function LineChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 12, t: 12, b: 26 };
  const max = useMemo(() => niceMax(Math.max(1, ...data.map((d) => Math.max(d.visitors, d.profileOpens, d.ctaClicks)))), [data]);
  const x = (i: number) => pad.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const path = (k: (typeof SERIES)[number]["key"]) => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[k]).toFixed(1)}`).join(" ");
  const area = `${path("visitors")} L${x(data.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`;
  const long = data.length > 10;
  const every = long ? Math.ceil(data.length / 6) : 1;
  const h = hover != null ? data[hover] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={`Daily visitors over the last ${data.length} days`}
        onMouseLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
      >
        <defs>
          <linearGradient id="vt-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#72C6BD" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#72C6BD" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="#F4F1E9" strokeOpacity={f === 0 ? 0.15 : 0.06} />
            <text x={pad.l - 8} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="#F4F1E9" fillOpacity="0.45">
              {Math.round(max * f).toLocaleString()}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          i % every === 0 || i === data.length - 1 ? (
            <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#F4F1E9" fillOpacity="0.45">
              {fmtDay(d.day, long)}
            </text>
          ) : null,
        )}
        <path d={area} fill="url(#vt-area)" />
        {SERIES.map((s) => (
          <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={s.key === "visitors" ? 2.4 : 1.6} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {!long &&
          data.map((d, i) => <circle key={d.day} cx={x(i)} cy={y(d.visitors)} r="3" fill="#10151D" stroke="#72C6BD" strokeWidth="2" />)}
        {hover != null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#F4F1E9" strokeOpacity="0.25" />
            {SERIES.map((s) => (
              <circle key={s.key} cx={x(hover)} cy={y(data[hover][s.key])} r="4" fill={s.color} stroke="#10151D" strokeWidth="1.5" />
            ))}
          </g>
        )}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#F4F1E9]/65">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} />
            {s.label}
            {h && <b className="font-semibold text-[#F4F1E9]">{h[s.key].toLocaleString()}</b>}
          </span>
        ))}
        {h && <span className="ml-auto text-[#F4F1E9]/45">{fmtDay(h.day, true)}</span>}
      </div>
    </div>
  );
}
