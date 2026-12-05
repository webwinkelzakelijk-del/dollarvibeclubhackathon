import { HoloLogo, HoloMark } from "@/features/holo/ui/logo";
import { cx } from "./cx";

/** H-1's pixel arch mark, glowing. */
export function LogoMark({ className }: { className?: string }) {
  return <HoloMark title="" className={cx("h-7 w-7 shrink-0 text-[#5FB6FF] [filter:drop-shadow(0_0_5px_rgba(47,139,255,0.8))]", className)} />;
}

/** H-1's VIBE TRIBE pixel logotype + a mono district tag. */
export function Wordmark({ className, tagline = true }: { className?: string; tagline?: boolean }) {
  return (
    <span className={cx("inline-flex flex-col justify-center gap-[5px] leading-none text-[#DCE6FF]", className)}>
      <HoloLogo title="Vibe Tribe" className="h-[15px] w-auto [filter:drop-shadow(0_0_6px_rgba(47,139,255,0.55))] sm:h-[17px]" />
      {tagline && <span className="hp-mono hidden text-[8px] font-medium uppercase tracking-[0.3em] text-[#6E7FA6] sm:block">Business district</span>}
    </span>
  );
}
