import type { ReactNode } from "react";
import type { VersionStatus } from "@/db/schema";
import { cx } from "./cx";

export type PillTone = "neutral" | "amber" | "teal" | "coral" | "muted";

const TONE: Record<PillTone, string> = {
  neutral: "border-[#F4F1E9]/30 text-[#F4F1E9]/85 bg-[#F4F1E9]/5",
  amber: "border-[#F2C06B]/50 text-[#F2C06B] bg-[#F2C06B]/10",
  teal: "border-[#72C6BD]/50 text-[#72C6BD] bg-[#72C6BD]/10",
  coral: "border-[#F08A7E]/50 text-[#F08A7E] bg-[#F08A7E]/10",
  muted: "border-[#566675]/60 text-[#9AA8B5] bg-[#566675]/15",
};

export function Pill({ tone = "neutral", children, dot, className }: { tone?: PillTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide", TONE[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

const STATUS: Record<VersionStatus, { tone: PillTone; label: string }> = {
  draft: { tone: "neutral", label: "Private draft" },
  submitted: { tone: "amber", label: "In review" },
  changes_requested: { tone: "coral", label: "Changes requested" },
  approved: { tone: "teal", label: "Live" },
  superseded: { tone: "muted", label: "Previously live" },
};

export function StatusPill({ status }: { status: VersionStatus }) {
  const s = STATUS[status];
  return (
    <Pill tone={s.tone} dot>
      {s.label}
    </Pill>
  );
}
