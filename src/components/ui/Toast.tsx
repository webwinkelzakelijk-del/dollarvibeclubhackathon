"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { cx } from "./cx";

export type ToastMsg = { id: number; tone: "teal" | "amber" | "coral"; body: ReactNode };

/** Tiny toast stack. `const { toasts, push } = useToasts(); <Toasts toasts={toasts} />` */
export function useToasts() {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const push = useCallback((body: ReactNode, tone: ToastMsg["tone"] = "teal", ms = 4200) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, body }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  return { toasts, push };
}

export function Toasts({ toasts }: { toasts: ToastMsg[] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            "vt-fade-up vt-ink-strong pointer-events-auto max-w-md rounded-xl bg-[#151C26] px-4 py-3 text-sm",
            t.tone === "teal" && "border-l-4 !border-l-[#72C6BD]",
            t.tone === "amber" && "border-l-4 !border-l-[#F2C06B]",
            t.tone === "coral" && "border-l-4 !border-l-[#F08A7E]",
          )}
        >
          {t.body}
        </div>
      ))}
    </div>
  );
}
