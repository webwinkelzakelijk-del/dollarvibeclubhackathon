"use client";

import { useState } from "react";

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = value;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      className="shrink-0 rounded-[2px] border border-[#F4F1E9]/15 bg-[#171D26] px-2.5 shadow-[0_0_0_4px_#0C1017] py-1 text-xs font-medium text-[#F4F1E9]/75 transition hover:border-[#72C6BD]/60 hover:text-[#F4F1E9] focus-visible:outline-2 focus-visible:outline-[#72C6BD]"
      aria-label={`${label} to clipboard`}
    >
      {done ? <span className="text-[#72C6BD]">Copied</span> : label}
    </button>
  );
}
