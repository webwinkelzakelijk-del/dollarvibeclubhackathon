"use client";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./share.module.css";

export { s as styles };

const noSub = () => () => {};
/** true after hydration (no setState-in-effect). */
export function useMounted(): boolean {
  return useSyncExternalStore(noSub, () => true, () => false);
}
export function useOrigin(): string {
  return useSyncExternalStore(noSub, () => window.location.origin, () => "");
}
export function useCanShare(): boolean {
  return useSyncExternalStore(noSub, () => typeof navigator.share === "function", () => false);
}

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

/* ----------------------------------- icons ---------------------------------- */
/* Hand-drawn line icons: 24px, 1.8 stroke, round caps. */

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const Icon = {
  close: () => (
    <svg {...base}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  check: () => (
    <svg {...base}>
      <path d="M5 12.5l4.2 4.2L19 7" />
    </svg>
  ),
  copy: () => (
    <svg {...base}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 5.5v-.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h.5" />
    </svg>
  ),
  share: () => (
    <svg {...base}>
      <path d="M12 3.5v11" />
      <path d="M7.5 8L12 3.5 16.5 8" />
      <path d="M8 11.5H6.5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H16" />
    </svg>
  ),
  qr: () => (
    <svg {...base}>
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.6" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.6" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.6" />
      <path d="M14 14h2.5v2.5M20.5 14v.01M14 20.5h.01M17.5 20.5h3v-3M18 17.5h.01" />
    </svg>
  ),
  code: () => (
    <svg {...base}>
      <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" />
    </svg>
  ),
  camera: ({ className }: { className?: string }) => (
    <svg {...base} width={22} height={22} className={className}>
      <path d="M4 8.5a2 2 0 0 1 2-2h2l1.4-2h5.2l1.4 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="3.6" />
      <path d="M17.2 9.6h.01" />
    </svg>
  ),
  download: () => (
    <svg {...base}>
      <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />
    </svg>
  ),
  image: () => (
    <svg {...base}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M20.5 15.5l-5-5-8.5 9" />
    </svg>
  ),
  printer: () => (
    <svg {...base}>
      <path d="M7 8.5V3.5h10v5M7 16.5H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 8.5h14a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-2" />
      <rect x="7" y="13.5" width="10" height="7" rx="1" />
    </svg>
  ),
  link: () => (
    <svg {...base}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  ),
  globe: () => (
    <svg {...base}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z" />
    </svg>
  ),
  spinner: ({ className }: { className?: string }) => (
    <svg {...base} className={className}>
      <path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5" />
    </svg>
  ),
  external: () => (
    <svg {...base} width={16} height={16}>
      <path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4" />
    </svg>
  ),
};

/** Small monochrome glyphs for share targets (drawn, not brand assets). */
export function TargetGlyph({ id }: { id: string }) {
  switch (id) {
    case "x":
      return (
        <svg {...base}>
          <path d="M5 4.5l14 15M19 4.5l-14 15" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...base}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="M8 10.5v6M8 7.5v.01M12 16.5v-6M12 13a2.5 2.5 0 0 1 5 0v3.5" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...base}>
          <path d="M14.5 20.5v-7.5h2.6l.4-3h-3v-1.8c0-.9.3-1.5 1.6-1.5h1.5V4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8V10H9v3h2.7v7.5" />
        </svg>
      );
    case "whatsapp":
      return (
        <svg {...base}>
          <path d="M4 20l1.3-4.2A8.5 8.5 0 1 1 8.4 19z" />
          <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9c-1.2-.5-2.3-1.6-2.8-2.8l.9-1-1-2z" />
        </svg>
      );
    case "telegram":
      return (
        <svg {...base}>
          <path d="M20.5 4L3.5 11l5.5 2 2 6 3-3.6 4.5 3.6z" />
          <path d="M9 13l8-6" />
        </svg>
      );
    case "reddit":
      return (
        <svg {...base}>
          <ellipse cx="12" cy="14" rx="7.5" ry="5.5" />
          <path d="M12 8.5l1.2-4.5 4 1" />
          <circle cx="18.5" cy="5.2" r="1.2" />
          <path d="M9 13.5v.01M15 13.5v.01M9.5 16.3c1.5.9 3.5.9 5 0" />
        </svg>
      );
    case "bluesky":
      return (
        <svg {...base}>
          <path d="M12 11c-1.8-3.4-5-6-7-6-1.4 0-1 3.2-.5 5 .6 2 2.7 2.6 4.6 2.3-2.8.5-4 2-2.4 3.7 2.3 2.4 4 .3 5.3-2.6 1.3 2.9 3 5 5.3 2.6 1.6-1.7.4-3.2-2.4-3.7 1.9.3 4-.3 4.6-2.3.5-1.8.9-5-.5-5-2 0-5.2 2.6-7 6z" />
        </svg>
      );
    case "email":
      return (
        <svg {...base}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="M4 7l8 6 8-6" />
        </svg>
      );
    default:
      return <Icon.share />;
  }
}
