import { cx } from "./cx";

/** Line-art isometric tile mark: the Tribe Center plaza seen from above. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("h-7 w-7", className)} aria-hidden>
      <path d="M16 5 29 11.5 16 18 3 11.5Z" fill="#F2C06B" fillOpacity="0.16" stroke="#F4F1E9" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M3 11.5V19L16 25.5 29 19V11.5" fill="none" stroke="#F4F1E9" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 18v7.5" stroke="#566675" strokeWidth="1.6" />
      <path d="M9.5 8.25 22.5 14.75M22.5 8.25 9.5 14.75" stroke="#F2C06B" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="16" cy="11.5" r="1.6" fill="#72C6BD" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold tracking-tight text-[#F4F1E9]", className)}>
      <LogoMark />
      <span className="text-[17px] max-[359px]:hidden">
        Vibe <span className="text-[#F2C06B]">Tribe</span>
      </span>
    </span>
  );
}
