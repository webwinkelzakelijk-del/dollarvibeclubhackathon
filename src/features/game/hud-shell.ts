/**
 * Shared by the eager placeholder and the lazy HUD so the bar's box never changes (no layout shift).
 * Phones: a slim vertical bar on the right edge (keeps clear of bottom-left panels); desktop: one row.
 */
export const HUD_BAR =
  "flex h-[162px] w-[46px] flex-col items-center gap-0.5 rounded-xl border border-[#F4F1E9]/12 bg-[#10151D]/78 p-1 shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:h-[46px] sm:w-[236px] sm:flex-row";
