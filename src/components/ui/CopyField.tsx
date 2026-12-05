"use client";
import { useState } from "react";
import { cx } from "./cx";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({ value, className, label = "Copy", onCopy }: { value: string; className?: string; label?: string; onCopy?: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(value)) {
          onCopy?.();
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        }
      }}
      className={cx(
        "shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors",
        done ? "border-[#72C6BD] bg-[#72C6BD]/15 text-[#72C6BD]" : "border-[#DCE6FF]/25 text-[#DCE6FF]/85 hover:border-[#DCE6FF]/60 hover:text-[#DCE6FF]",
        className,
      )}
      aria-label={done ? "Copied" : `${label} to clipboard`}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

/** One-line (or wrapping, for commands) monospace value with a copy button. */
export function CopyField({
  value,
  label,
  multiline,
  className,
  mask,
  onCopy,
}: {
  value: string;
  label?: string;
  multiline?: boolean;
  className?: string;
  mask?: boolean;
  onCopy?: () => void;
}) {
  return (
    <div className={cx("min-w-0", className)}>
      {label && <p className="mb-1.5 text-xs font-medium text-[#DCE6FF]/60">{label}</p>}
      <div className="flex min-w-0 items-start gap-2 rounded-[2px] border border-[#DCE6FF]/15 bg-[#030B1C] py-2 pl-3 pr-2">
        <code
          className={cx(
            "min-w-0 flex-1 font-mono text-[12.5px] leading-6 text-[#DCE6FF]",
            multiline ? "whitespace-pre-wrap break-all" : "overflow-x-auto whitespace-nowrap [scrollbar-width:none]",
          )}
        >
          {mask ? value.slice(0, 12) + "•".repeat(Math.max(0, Math.min(24, value.length - 12))) : value}
        </code>
        <CopyButton value={value} onCopy={onCopy} />
      </div>
    </div>
  );
}
