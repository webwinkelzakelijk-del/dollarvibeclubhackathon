"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cx } from "./cx";

export function SignOutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        router.replace("/login");
        router.refresh();
      }}
      className={cx("hp-mono inline-flex items-center px-1.5 sm:px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[#DCE6FF]/60 transition-colors hover:text-[#DCE6FF] disabled:opacity-50", className)}
    >
      <svg viewBox="0 0 16 16" className="h-4 w-4 sm:hidden" aria-hidden>
        <path d="M6 3H3.5v10H6M10 5l3 3-3 3M13 8H6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only sm:not-sr-only">{busy ? "Signing out…" : "Sign out"}</span>
    </button>
  );
}
