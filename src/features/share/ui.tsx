"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./share.module.css";

export { s as styles };
export { useCanShare, useMounted, useOrigin } from "./hooks";
export { Icon } from "./modal-icons";
export { TargetGlyph } from "./glyphs";
import { useMounted } from "./hooks";
import { Icon } from "./modal-icons";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

/** Bottom sheet on phones, centred dialog on desktop. Portal to <body> (escapes camera transforms). */
export function Modal({
  open,
  onClose,
  kicker,
  title,
  wide,
  children,
}: {
  open: boolean;
  onClose: () => void;
  kicker?: string;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const mounted = useMounted();

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = requestAnimationFrame(() => ref.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea,input,select,iframe,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(t);
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;
  return createPortal(
    <div
      className={s.backdrop}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // keep map gestures from firing underneath
      onWheel={(e) => e.stopPropagation()}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={cx(s.sheet, wide && s.sheetWide)} style={{ outline: "none" }}>
        <div className={s.grabber} aria-hidden />
        <div className={s.head}>
          <div>
            {kicker && <div className={s.kicker}>{kicker}</div>}
            <div id={titleId} className={s.title}>
              {title}
            </div>
          </div>
          <button type="button" className={s.close} onClick={onClose} aria-label="Close">
            <Icon.close />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Copy helper with a 1.6 s ✓ state. Falls back to execCommand for older iOS / insecure origins. */
export function useCopy(): [(text: string, key?: string) => Promise<boolean>, string | null] {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(async (text: string, key = "default") => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {}
      ta.remove();
    }
    if (ok) {
      setCopied(key);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 1600);
    }
    return ok;
  }, []);
  return [copy, copied];
}

export function CopyButton({ text, label = "Copy", id, copy, copied, primary }: { text: string; label?: string; id: string; copy: (t: string, k?: string) => Promise<boolean>; copied: string | null; primary?: boolean }) {
  const done = copied === id;
  return (
    <button type="button" className={cx(s.btn, primary && !done && s.primary, done && s.ok)} onClick={() => copy(text, id)} aria-live="polite">
      {done ? <Icon.check /> : <Icon.copy />}
      {done ? "Copied" : label}
    </button>
  );
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
