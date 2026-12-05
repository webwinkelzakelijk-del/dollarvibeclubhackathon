/** Line-art icons (24px grid, round caps) in the Vibe Tribe outline style. */
type P = { size?: number; className?: string };
const base = (size = 20) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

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
export const IconPlay = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M7 4.8v14.4L19 12Z" fill="currentColor" />
  </svg>
);
export const IconPause = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M8 5v14M16 5v14" strokeWidth={3} />
  </svg>
);
export const IconNext = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 5v14l10-7Z" fill="currentColor" />
    <path d="M18.5 5v14" strokeWidth={2.4} />
  </svg>
);
export const IconPrev = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M18 5v14L8 12Z" fill="currentColor" />
    <path d="M5.5 5v14" strokeWidth={2.4} />
  </svg>
);
export const IconClose = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const IconSound = ({ size, className, muted }: P & { muted?: boolean }) => (
  <svg {...base(size)} className={className}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" />
    {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11" />}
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
export const IconHandshake = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M2.8 11.5 6.5 7.8l3 1.2 2.6-1.6a2 2 0 0 1 2 0l6.1 3.6" />
    <path d="m21.2 11-3.6 3.6M6.5 7.8l-3.7 3.7 5.6 5.6a1.6 1.6 0 0 0 2.3 0l.6-.6" />
    <path d="m10.8 12.4 3.6 3.6a1.6 1.6 0 0 1-2.3 2.3l-1-1M12.8 10.6l4 4a1.6 1.6 0 0 1-2.3 2.3l-.6-.6" />
  </svg>
);
export const IconWalk = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="13" cy="4.5" r="1.8" />
    <path d="m9 21 2.4-6.2L14 17v4M8.5 11.5l2.6-3.3 3.4.8 2 3.2 2.5.8M11.1 8.2 10 14" />
  </svg>
);
export const IconPlus = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const IconLink = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M10 14a4.5 4.5 0 0 0 6.4.2l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.3 1.3" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4-.2l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.3-1.3" />
  </svg>
);
export const IconMap = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5-5.5 2.5Z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </svg>
);
export const IconCollection = ({ size, className }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="3.5" y="7.5" width="17" height="12.5" rx="2.5" />
    <path d="M6 7.5V5.8A1.8 1.8 0 0 1 7.8 4h8.4A1.8 1.8 0 0 1 18 5.8v1.7" />
    <path d="M12 11v6M9 14h6" />
  </svg>
);
