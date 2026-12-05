/* eslint-disable @next/next/no-img-element -- static brand SVG from /public/brand */
import { cx } from "./cx";

/**
 * The Vibe Tribe logo (code-drawn SVG in public/brand/): isometric plaza tile + golden arch + signal.
 * The wordmark is set in HTML with the page's Geist font so it matches public/brand/vibe-tribe-logo.svg exactly.
 */
export function LogoMark({ className }: { className?: string }) {
  return <img src="/brand/vibe-tribe-mark.svg" alt="" width={32} height={32} className={cx("h-8 w-8 shrink-0", className)} aria-hidden />;
}

export function Wordmark({ className, tagline = true }: { className?: string; tagline?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-[#F4F1E9]", className)}>
      <LogoMark />
      <span className="flex flex-col leading-none max-[359px]:hidden">
        <span className="text-[17px] font-bold tracking-tight">
          Vibe{" "}
          <span className="bg-gradient-to-br from-[#FFE3A3] via-[#F2C06B] to-[#D89A3A] bg-clip-text text-transparent">Tribe</span>
        </span>
        {tagline && <span className="mt-[3px] hidden text-[7.5px] font-semibold uppercase tracking-[0.32em] text-[#72C6BD] sm:block">The business district</span>}
      </span>
    </span>
  );
}
