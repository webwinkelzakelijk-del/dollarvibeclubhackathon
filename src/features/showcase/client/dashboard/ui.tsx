"use client";
import type { ReactNode } from "react";

export const input =
  "h-11 w-full rounded-xl border border-white/10 bg-[#0F151F] px-3 text-[15px] text-[#F4F1E9] placeholder:text-[#F4F1E9]/30 focus:border-[#F2C06B]/70 focus:outline-none focus:ring-2 focus:ring-[#F2C06B]/20";
export const area = input.replace("h-11", "min-h-24 py-2.5");
export const lbl = "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/55";

export function Section({ id, title, sub, badge, children, right }: { id: string; title: string; sub?: ReactNode; badge?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section id={id} className="vt-ink scroll-mt-28 rounded-2xl bg-[#151C26] p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            {title} {badge}
          </h2>
          {sub && <p className="mt-0.5 max-w-2xl text-sm text-[#F4F1E9]/60">{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className={lbl}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[#F4F1E9]/45">{hint}</span>}
    </label>
  );
}

/** Comma / Enter separated tags. */
export function TagInput({ value, onChange, max, placeholder }: { value: string[]; onChange: (v: string[]) => void; max: number; placeholder?: string }) {
  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])].slice(0, max));
  };
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0F151F] px-2 py-1.5 focus-within:border-[#F2C06B]/70">
      {value.map((t) => (
        <span key={t} className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] pl-2.5 pr-1 text-xs font-semibold">
          {t}
          <button type="button" aria-label={`Remove ${t}`} className="grid h-5 w-5 place-items-center rounded-full text-[#F4F1E9]/60 hover:bg-white/10" onClick={() => onChange(value.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      {value.length < max && (
        <input
          className="h-7 min-w-28 flex-1 bg-transparent px-1 text-sm text-[#F4F1E9] placeholder:text-[#F4F1E9]/30 focus:outline-none"
          placeholder={value.length ? "Add…" : placeholder}
          maxLength={40}
          onKeyDown={(e) => {
            const el = e.currentTarget;
            if ((e.key === "Enter" || e.key === ",") && el.value.trim()) {
              e.preventDefault();
              add(el.value);
              el.value = "";
            } else if (e.key === "Backspace" && !el.value && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={(e) => {
            if (e.currentTarget.value.trim()) {
              add(e.currentTarget.value);
              e.currentTarget.value = "";
            }
          }}
        />
      )}
    </div>
  );
}
