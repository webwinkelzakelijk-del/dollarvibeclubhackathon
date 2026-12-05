"use client";
/** Line icons for share UI (tiny; safe in the initial chunk). */

/* ----------------------------------- icons ---------------------------------- */
/* Hand-drawn line icons: 24px, 1.8 stroke, round caps. */

export const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** Only the icons the always-loaded buttons need. Modal icons live in ./modal-icons.tsx. */
export const ButtonIcon = {
  share: () => (
    <svg {...base}>
      <path d="M12 3.5v11" />
      <path d="M7.5 8L12 3.5 16.5 8" />
      <path d="M8 11.5H6.5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H16" />
    </svg>
  ),
  qr: () => (
    <svg {...base}>
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.6" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.6" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.6" />
      <path d="M14 14h2.5v2.5M20.5 14v.01M14 20.5h.01M17.5 20.5h3v-3M18 17.5h.01" />
    </svg>
  ),
  code: () => (
    <svg {...base}>
      <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" />
    </svg>
  ),
  camera: ({ className }: { className?: string }) => (
    <svg {...base} width={22} height={22} className={className}>
      <path d="M4 8.5a2 2 0 0 1 2-2h2l1.4-2h5.2l1.4 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="3.6" />
      <path d="M17.2 9.6h.01" />
    </svg>
  ),
};
