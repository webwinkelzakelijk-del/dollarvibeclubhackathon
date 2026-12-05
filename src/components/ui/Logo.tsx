import { cx } from "./cx";

/** Pixel "VT" block mark (our own drawing; H-1 owns the final logotype and may replace this). */
const PIX = [
  // V (cols 0-4)
  [0, 0], [4, 0], [0, 1], [4, 1], [1, 2], [3, 2], [1, 3], [3, 3], [2, 4],
  // T (cols 6-10)
  [6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [8, 1], [8, 2], [8, 3], [8, 4],
];

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="-1 -1 13 7" width={32} height={32} className={cx("h-8 w-8 shrink-0", className)} aria-hidden style={{ filter: "drop-shadow(0 0 4px rgba(47,139,255,0.8))" }}>
      <rect x="-1" y="-1" width="13" height="7" fill="none" stroke="#5FB6FF" strokeOpacity="0.35" strokeWidth="0.15" />
      {PIX.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + 0.08} y={y + 0.08} width="0.84" height="0.84" fill={y === 0 ? "#DCE6FF" : "#5FB6FF"} />
      ))}
    </svg>
  );
}

export function Wordmark({ className, tagline = true }: { className?: string; tagline?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5 text-[#DCE6FF]", className)}>
      <LogoMark />
      <span className="flex flex-col leading-none max-[359px]:hidden">
        <span className="hp-display text-[16px] font-extrabold uppercase tracking-[0.08em]">
          Vibe <span className="text-[#5FB6FF] [text-shadow:0_0_12px_rgba(47,139,255,0.7)]">Tribe</span>
        </span>
        {tagline && <span className="hp-mono mt-[4px] hidden text-[8px] font-medium uppercase tracking-[0.28em] text-[#6E7FA6] sm:block">Business district</span>}
      </span>
    </span>
  );
}
