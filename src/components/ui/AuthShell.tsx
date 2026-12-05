import "./ui.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./Logo";

/** Isometric line-art scene: the plaza and a few rooms rising around it. */
function MiniWorld() {
  const TW = 64;
  const TH = 32;
  const cells: { x: number; y: number; h: number; kind: "plaza" | "room" | "slot" }[] = [
    { x: 0, y: 0, h: 0, kind: "plaza" },
    { x: 1, y: 0, h: 0, kind: "plaza" },
    { x: 0, y: 1, h: 0, kind: "plaza" },
    { x: 1, y: 1, h: 0, kind: "plaza" },
    { x: -1, y: -1, h: 2, kind: "room" },
    { x: -1, y: 0, h: 1, kind: "room" },
    { x: 0, y: -1, h: 1, kind: "room" },
    { x: 2, y: 0, h: 3, kind: "room" },
    { x: -1, y: 1, h: 1, kind: "room" },
    { x: 1, y: 2, h: 2, kind: "room" },
    { x: 2, y: 1, h: 1, kind: "room" },
    { x: 0, y: 2, h: 0, kind: "slot" },
    { x: 2, y: 2, h: 0, kind: "slot" },
    { x: 1, y: -1, h: 0, kind: "slot" },
  ];
  const sorted = [...cells].sort((a, b) => a.x + a.y - (b.x + b.y));
  const ox = 220;
  const oy = 120;
  return (
    <svg viewBox="110 40 220 215" className="h-auto w-full max-w-[420px]" aria-hidden>
      {sorted.map((c, i) => {
        const sx = ox + ((c.x - c.y) * TW) / 2;
        const sy = oy + ((c.x + c.y) * TH) / 2;
        const lift = c.h * 12;
        const top = `M${sx} ${sy - lift} l${TW / 2} ${TH / 2} l${-TW / 2} ${TH / 2} l${-TW / 2} ${-TH / 2}Z`;
        if (c.kind === "slot")
          return <path key={i} d={top} fill="none" stroke="#72C6BD" strokeOpacity="0.6" strokeWidth="1.4" strokeDasharray="4 4" />;
        const base = 10 + lift;
        return (
          <g key={i} className="vt-drop" style={{ animationDelay: `${i * 70}ms` }}>
            <path d={`M${sx - TW / 2} ${sy + TH / 2 - lift} v${base} l${TW / 2} ${TH / 2} v${-base}Z`} fill="#1C2532" stroke="#F4F1E9" strokeWidth="1.4" strokeLinejoin="round" />
            <path d={`M${sx + TW / 2} ${sy + TH / 2 - lift} v${base} l${-TW / 2} ${TH / 2} v${-base}Z`} fill="#141B25" stroke="#F4F1E9" strokeWidth="1.4" strokeLinejoin="round" />
            <path d={top} fill={c.kind === "plaza" ? "#2A2418" : "#18202B"} stroke="#F4F1E9" strokeWidth="1.4" strokeLinejoin="round" />
            {c.kind === "room" && (
              <>
                <rect x={sx - 7} y={sy - lift + 4} width="14" height="9" rx="1.5" fill="#72C6BD" fillOpacity="0.85" />
                <path d={`M${sx - 12} ${sy - lift + 18} h24`} stroke="#F2C06B" strokeWidth="1.6" strokeLinecap="round" />
              </>
            )}
            {c.kind === "plaza" && <circle cx={sx} cy={sy - lift + TH / 2} r="3" fill="#F2C06B" />}
          </g>
        );
      })}
    </svg>
  );
}

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="vt-page flex min-h-[100dvh] flex-col">
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-12">
        <section className="hidden flex-col gap-6 lg:flex">
          <Link href="/" className="w-fit">
            <Wordmark />
          </Link>
          <MiniWorld />
          <div>
            <h2 className="text-3xl font-semibold leading-tight tracking-tight">
              Open a room in the <span className="text-[#F2C06B]">Tribe</span>.
            </h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#F4F1E9]/65">
              Your agent builds the room. An admin places it on the world map. Visitors walk in, tap your mainframe and meet your business.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <Link href="/" className="mb-6 inline-flex lg:hidden">
            <Wordmark />
          </Link>
          <div className="vt-fade-up vt-ink-strong rounded-2xl bg-[#151C26] p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <div className="mt-1.5 text-sm text-[#F4F1E9]/60">{subtitle}</div>
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-5">{footer}</div>}
        </section>
      </div>
    </main>
  );
}

export function Field({
  label,
  hint,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-[#F4F1E9]/70">{label}</span>
      <input
        {...input}
        className="h-11 w-full rounded-lg border-[1.5px] border-[#F4F1E9]/20 bg-[#0B0F15] px-3 text-[15px] text-[#F4F1E9] placeholder:text-[#F4F1E9]/30 transition-colors focus:border-[#72C6BD] focus:outline-none"
      />
      {hint && <span className="mt-1 block text-[11px] text-[#F4F1E9]/45">{hint}</span>}
    </label>
  );
}
