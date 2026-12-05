import "./ui.css";
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export function Card({ className, strong, children, ...rest }: HTMLAttributes<HTMLDivElement> & { strong?: boolean }) {
  return (
    <div className={cx("rounded-[3px] bg-[#0A1733]", strong ? "vt-ink-strong" : "vt-ink", className)} {...rest}>
      {children}
    </div>
  );
}

export function Eyebrow({ children, className, n }: { children: ReactNode; className?: string; n?: string }) {
  return (
    <p className={cx("hp-label flex items-center gap-2 text-[#5FB6FF]", className)}>
      <span className="hp-sq" aria-hidden />
      {n && <span className="hp-tag">{n}</span>}
      {children}
    </p>
  );
}
