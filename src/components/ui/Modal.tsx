"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="presentation">
      <div className="vt-fade-up absolute inset-0 bg-[#05070A]/75 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={cx(
          "vt-fade-up vt-ink-strong relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[3px] bg-[#0A1733] outline-none sm:max-w-md sm:rounded-[3px]",
          className,
        )}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full text-[#DCE6FF]/60 hover:bg-[#DCE6FF]/10 hover:text-[#DCE6FF]"
          aria-label="Close"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        {title && (
          <div className="px-6 pt-6" id={labelledBy}>
            {title}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
