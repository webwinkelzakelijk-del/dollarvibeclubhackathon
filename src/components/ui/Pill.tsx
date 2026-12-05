import type { ReactNode } from "react";
import type { VersionStatus } from "@/db/schema";
import { cx } from "./cx";

export type PillTone = "neutral" | "amber" | "teal" | "coral" | "muted";

const TONE: Record<PillTone, string> = {
  neutral: "border-[#F4F1E9]/25 text-[#F4F1E9]/85 bg-[#F4F1E9]/[0.04]",
  amber: "border-[#9FD8D1]/50 text-[#9FD8D1] bg-[#72C6BD]/10",
  teal: "border-[#72C6BD]/50 text-[#72C6BD] bg-[#72C6BD]/10",
  coral: "border-[#F08A7E]/50 text-[#F08A7E] bg-[#F08A7E]/10",
  muted: "border-[#8593A1]/50 text-[#8E9DC0] bg-[#8593A1]/10",
};

/** HUD tag: square bullet + uppercase mono label. */
export function Pill({ tone = "neutral", children, dot, className }: { tone?: PillTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cx("hp-mono inline-flex items-center gap-1.5 whitespace-nowrap border px-2 py-[3px] text-[10px] font-medium hp-mono uppercase tracking-[0.12em]", TONE[tone], className)}>
      {dot && <span className="hp-sq !h-[5px] !w-[5px]" aria-hidden />}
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
