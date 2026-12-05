"use client";
import { useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { closePanel } from "./store";

/**
 * Popover anchored under the Hud buttons (desktop) / full-height sheet (phone).
 * Portaled to <body> so it stacks above the profile panel and works in 2D and 3D modes alike.
 */
export function PanelShell({ anchor, label, children, wide = false }: { anchor: RefObject<HTMLDivElement | null>; label: string; children: React.ReactNode; wide?: boolean }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (r) setPos({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - r.right)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  // outside click closes (but not clicks on the Hud buttons themselves)
  useLayoutEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchor.current?.contains(t)) return;
      if ((t as Element).closest?.(".vtm-panel, .vtm-modal")) return;
      closePanel();
    };
    const id = window.setTimeout(() => window.addEventListener("pointerdown", onDown), 0);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [anchor]);

  if (typeof document === "undefined" || !pos) return null;
  const quality = anchor.current?.className.match(/vtm-q-(\w+)/)?.[1] ?? "high";
  return createPortal(
    <div
      className={`vtm-root vtm-panel vtm-q-${quality}${wide ? " is-wide" : ""}`}
      role="dialog"
      aria-label={label}
      style={{ "--vtm-top": `${pos.top}px`, "--vtm-right": `${pos.right}px` } as React.CSSProperties}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
