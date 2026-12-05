import type { UpdateKind } from "../types";

type P = { size?: number; className?: string };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export function MegaphoneIcon({ size = 16, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1Z" />
      <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}
export function FlagIcon({ size = 16, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}
export function RocketIcon({ size = 16, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M14 4c3-1 5.5-.5 6 0s1 3 0 6l-6 6-6-6 6-6Z" />
      <path d="m8 10-3-.5 2.5-2.5 3.5.2M14 16l.5 3 2.5-2.5-.2-3.5M7 17c-1 1-1.5 3-1.5 3s2-.5 3-1.5" />
      <circle cx="15.5" cy="8.5" r="1.3" />
    </svg>
  );
}
export function CalendarIcon({ size = 16, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  );
}
export function RepostIcon({ size = 14, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1" />
    </svg>
  );
}
export function CheckIcon({ size = 14, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export const KIND_META: Record<UpdateKind, { label: string; color: string; Icon: (p: P) => React.ReactElement }> = {
  launch: { label: "Launch", color: "#F2C06B", Icon: RocketIcon },
  milestone: { label: "Milestone", color: "#72C6BD", Icon: FlagIcon },
  update: { label: "Update", color: "#F4F1E9", Icon: MegaphoneIcon },
};

export function RocketGlyph({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2.5c2.2-.6 3.6-.4 4 0 .4.4.6 1.8 0 4L9 11 5 7l4.5-4.5Z" />
      <path d="M5 7 2.8 6.6 4.6 4.8l3 .2M9 11l.4 2.2 1.8-1.8-.2-3" />
      <path d="M4.6 11.4c-.8.8-1.1 2.1-1.1 2.1s1.3-.3 2.1-1.1" />
    </svg>
  );
}
