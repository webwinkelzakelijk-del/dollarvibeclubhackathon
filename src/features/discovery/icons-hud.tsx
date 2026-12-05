/** First-paint line-art icons (HUD bar) (24px grid, round caps) in the Vibe Tribe outline style. */
export type P = { size?: number; className?: string };
export const base = (size = 20) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const IconSearch = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5 20 20" />
  </svg>
);
export const IconDice = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 2.8 20.2 7.4v9.2L12 21.2 3.8 16.6V7.4Z" />
    <path d="M3.8 7.4 12 12l8.2-4.6M12 12v9.2" />
    <circle cx="12" cy="7.2" r=".9" fill="currentColor" />
    <circle cx="7.4" cy="13.4" r=".9" fill="currentColor" />
    <circle cx="8.6" cy="16.6" r=".9" fill="currentColor" />
    <circle cx="16.4" cy="13" r=".9" fill="currentColor" />
    <circle cx="15.6" cy="17" r=".9" fill="currentColor" />
  </svg>
);
export const IconTour = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M4 18c3-1 4-5 8-5s5 4 8 5" />
    <circle cx="12" cy="6.5" r="2.5" />
    <path d="M12 9v4" />
    <path d="M4 18h.01M20 18h.01" />
  </svg>
);
export const IconClose = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const IconSpark = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2Z" />
    <path d="M19 3.5v3M17.5 5h3" />
  </svg>
);
export const IconBookmark = ({ size, className, filled }: P & { filled?: boolean }) => (
  <svg {...base(size)} className={className}>
    <path d="M6.5 3.8h11v16.6L12 16.4l-5.5 4Z" fill={filled ? "currentColor" : "none"} />
  </svg>
);
export const IconMap = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5-5.5 2.5Z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </svg>
);
