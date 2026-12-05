import "./ui.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./Logo";

/** A calm night view of the district: dark-glass plinths, thin light edges, each brand glowing in its own colour. */
function MiniWorld() {
  const TW = 64;
  const TH = 32;
  type C = { x: number; y: number; h: number; kind: "plaza" | "room" | "slot"; c?: string };
  const cells: C[] = [
    { x: 0, y: 0, h: 0, kind: "plaza" },
    { x: 1, y: 0, h: 0, kind: "plaza" },
    { x: 0, y: 1, h: 0, kind: "plaza" },
    { x: 1, y: 1, h: 0, kind: "plaza" },
    { x: -1, y: -1, h: 1, kind: "room", c: "#C8A97E" },
    { x: -1, y: 0, h: 1, kind: "room", c: "#4F8DF7" },
    { x: 0, y: -1, h: 1, kind: "room", c: "#E07A3F" },
    { x: 2, y: 0, h: 1, kind: "room", c: "#9BE15D" },
    { x: -1, y: 1, h: 1, kind: "room", c: "#72C6BD" },
    { x: 1, y: 2, h: 1, kind: "room", c: "#F28AB2" },
    { x: 2, y: 1, h: 1, kind: "room", c: "#E5322D" },
    { x: 0, y: 2, h: 0, kind: "slot" },
    { x: 2, y: 2, h: 0, kind: "slot" },
    { x: 1, y: -1, h: 0, kind: "slot" },
  ];
  const sorted = [...cells].sort((a, b) => a.x + a.y - (b.x + b.y));
  const ox = 220;
  const oy = 120;
  return (
    <svg viewBox="110 50 220 205" className="h-auto w-full max-w-[420px]" aria-hidden>
      {sorted.map((c, i) => {
        const sx = ox + ((c.x - c.y) * TW) / 2;
        const sy = oy + ((c.x + c.y) * TH) / 2;
        const top = `M${sx} ${sy} l${TW / 2} ${TH / 2} l${-TW / 2} ${TH / 2} l${-TW / 2} ${-TH / 2}Z`;
        if (c.kind === "slot") return <path key={i} d={top} fill="none" stroke="#F4F1E9" strokeOpacity="0.25" strokeWidth="0.8" strokeDasharray="3 3" />;
        const base = 6;
        const edge = c.c ?? "#F2C06B";
        const ph = 22; // pavilion height
        return (
          <g key={i} className="vt-drop" style={{ animationDelay: `${i * 60}ms` }}>
            <path d={`M${sx - TW / 2} ${sy + TH / 2} v${base} l${TW / 2} ${TH / 2} v${-base}Z`} fill="#182231" />
            <path d={`M${sx + TW / 2} ${sy + TH / 2} v${base} l${-TW / 2} ${TH / 2} v${-base}Z`} fill="#111925" />
            <path d={top} fill={c.kind === "plaza" ? "#1F2A3A" : "#1A2433"} />
            <path d={`M${sx - TW / 2} ${sy + TH / 2} l${TW / 2} ${TH / 2} l${TW / 2} ${-TH / 2}`} fill="none" stroke={edge} strokeOpacity="0.8" strokeWidth="0.9" style={{ filter: `drop-shadow(0 0 2px ${edge})` }} />
            {c.kind === "room" && (
              <g>
                {/* glass pavilion: two lit walls + brand sign */}
                <path d={`M${sx - TW / 2 + 8} ${sy + TH / 2 - 4} v${-ph} l${TW / 2 - 8} ${-(TH / 2 - 4)} v${ph}Z`} fill={edge} fillOpacity="0.16" stroke="#F4F1E9" strokeOpacity="0.35" strokeWidth="0.6" />
                <path d={`M${sx} ${sy + 4} v${-ph} l${TW / 2 - 8} ${TH / 2 - 4} v${ph}Z`} fill={edge} fillOpacity="0.28" stroke="#F4F1E9" strokeOpacity="0.35" strokeWidth="0.6" />
                <path d={`M${sx + 4} ${sy + 4 - ph + 4} l16 8`} stroke={edge} strokeWidth="2.2" strokeLinecap="round" className="vt-breathe" style={{ filter: `drop-shadow(0 0 3px ${edge})` }} />
                <ellipse cx={sx} cy={sy + TH / 2} rx="12" ry="5" fill="#FFD9A0" opacity="0.18" />
              </g>
            )}
          </g>
        );
      })}
      {/* Tribe Center arch */}
      <path d={`M${ox - 18} ${oy + 34} q18 -34 36 0`} fill="none" stroke="#F4F1E9" strokeOpacity="0.85" strokeWidth="1.4" style={{ filter: "drop-shadow(0 0 3px #F2C06B)" }} />
      <ellipse cx={ox} cy={oy + 34} rx="16" ry="5" fill="#72C6BD" opacity="0.18" />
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
              Give your business a place in the <span className="text-[#F2C06B]">district</span>.
            </h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#F4F1E9]/65">
              Your agent designs your storefront. An admin places it on the map. Visitors stop by, open your profile and meet the owner.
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
