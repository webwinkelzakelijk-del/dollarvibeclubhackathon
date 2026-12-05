import type { ReactNode } from "react";

export function PageHead({ eyebrow, title, sub, right }: { eyebrow: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="vt-fade-up mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="hp-label flex items-center gap-2 text-[#9FD8D1]"><span className="hp-sq" aria-hidden />{eyebrow}</p>
        <h1 data-split="" className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-[#F4F1E9]/60">{sub}</p>}
      </div>
      {right}
    </header>
  );
}
