import "./ui.css";
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export function Card({ className, strong, children, ...rest }: HTMLAttributes<HTMLDivElement> & { strong?: boolean }) {
  return (
    <div className={cx("rounded-2xl bg-[#151C26]", strong ? "vt-ink-strong" : "vt-ink", className)} {...rest}>
      {children}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]", className)}>{children}</p>;
}
