"use client";
/**
 * HOLO overlays: RoomList drawer, Filters panel, MapLabel (hover chip), Toasts.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, Chip, Input, Label, Panel, Sq, Tag, cx } from "./primitives";
import { holoSound } from "./sound";
import { useHoloEntrance, holoGsap } from "./motion";
import { HOLO_MOTION, prefersReducedMotion } from "../tokens";

/* ------------------------------------------------------------------ data shape */

/** Minimal room shape the panels need (LiveRoom satisfies it). */
export type RoomLike = {
  slug: string;
  netVotes?: number;
  placedAt?: string | null;
  isSeed?: boolean;
  /** C-9: fictional demo brand (not a founding room) */
  isDemo?: boolean;
  profile: { name: string; tagline?: string; category?: string; country?: string };
};

export type RoomFilters = {
  categories: string[];
  /** "top" = 10+ net votes, "rising" = any positive votes */
  votes: "any" | "rising" | "top";
  /** "new" = placed in the last 7 days, "founding" = the seeded demo brands */
  status: "any" | "new" | "founding";
};

export const EMPTY_FILTERS: RoomFilters = { categories: [], votes: "any", status: "any" };

export function countFilters(f: RoomFilters) {
  return f.categories.length + (f.votes !== "any" ? 1 : 0) + (f.status !== "any" ? 1 : 0);
}

const WEEK = 7 * 24 * 3600 * 1000;

/** a member's room placed on the map in the last 7 days (the seeded founding brands never count) */
export function isNew(r: RoomLike, now = Date.now()) {
  return !r.isSeed && !!r.placedAt && now - Date.parse(r.placedAt) < WEEK;
}

export function applyFilters<R extends RoomLike>(rooms: R[], f: RoomFilters, now = Date.now()): R[] {
  return rooms.filter((r) => {
    if (f.categories.length && !f.categories.includes(r.profile.category ?? "Other")) return false;
    const v = r.netVotes ?? 0;
    if (f.votes === "top" && v < 10) return false;
    if (f.votes === "rising" && v <= 0) return false;
    if (f.status === "founding" && (!r.isSeed || r.isDemo)) return false;
    if (f.status === "new" && !isNew(r, now)) return false;
    return true;
  });
}

export function categoriesOf(rooms: RoomLike[]): { id: string; count: number }[] {
  const m = new Map<string, number>();
  rooms.forEach((r) => {
    const c = r.profile.category || "Other";
    m.set(c, (m.get(c) ?? 0) + 1);
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id, count]) => ({ id, count }));
}

/* ------------------------------------------------------------------ Drawer shell */

const PHONE_Q = "(max-width: 760px)";
const subPhone = (cb: () => void) => {
  const m = window.matchMedia(PHONE_Q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** true at phone widths (drawers become bottom sheets) */
export function usePhone() {
  return useSyncExternalStore(subPhone, () => window.matchMedia(PHONE_Q).matches, () => false);
}

function Drawer({
  open,
  onClose,
  side: sideProp,
  title,
  index,
  children,
  footer,
  label,
}: {
  open: boolean;
  onClose: () => void;
  side: "left" | "right" | "bottom";
  title: string;
  index?: string;
  children: ReactNode;
  footer?: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const side = phone ? "bottom" : sideProp;
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !mounted) return;
    const g = holoGsap();
    const reduce = prefersReducedMotion();
    const fromX = side === "left" ? -40 : side === "right" ? 40 : 0;
    const fromY = side === "bottom" ? 100 : 0; // bottom sheet slides up its full height
    if (open) {
      holoSound.play("open");
      g.fromTo(
        el,
        { autoAlpha: side === "bottom" ? 1 : 0, x: reduce ? 0 : fromX, yPercent: reduce ? 0 : fromY, y: 0 },
        { autoAlpha: 1, x: 0, yPercent: 0, duration: reduce ? 0.01 : HOLO_MOTION.durFast, ease: HOLO_MOTION.ease },
      );
      if (!reduce)
        g.from(el.querySelectorAll("[data-holo-row]"), {
          autoAlpha: 0,
          x: fromX * 0.4,
          y: 8,
          duration: HOLO_MOTION.durFast,
          stagger: 0.035,
          ease: HOLO_MOTION.ease,
          delay: 0.08,
          clearProps: "transform",
        });
    } else {
      holoSound.play("close");
      g.to(el, {
        autoAlpha: side === "bottom" && !reduce ? 1 : 0,
        x: reduce ? 0 : fromX,
        yPercent: reduce ? 0 : fromY,
        duration: reduce ? 0.01 : 0.35,
        ease: "power2.in",
        onComplete: () => setMounted(false),
      });
    }
  }, [open, mounted, side]);
  // bottom sheet: drag the handle down to dismiss
  const drag = useRef<{ y0: number; dy: number } | null>(null);
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { y0: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y0);
    holoGsap().set(ref.current, { y: drag.current.dy });
  };
  const onHandleUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !ref.current) return;
    if (d.dy > 70) onClose();
    else holoGsap().to(ref.current, { y: 0, duration: 0.35, ease: HOLO_MOTION.ease });
  };

  if (!mounted) return null;
  return (
    <div
      ref={ref}
      className={cx("holo holo-drawer", `holo-drawer-${side}`)}
      role="dialog"
      aria-label={label}
      aria-modal="false"
      style={{ visibility: "hidden" }}
    >
      <Panel cut={side === "left" ? "tr br" : side === "bottom" ? "tl tr" : "tl bl"} hair="strong" className="holo-drawer-panel">
        {side === "bottom" && (
          <div
            className="holo-sheet-handle"
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
            aria-hidden
          >
            <i />
          </div>
        )}
        <div className="holo-drawer-head">
          <div className="holo-drawer-title">
            {index && <span className="holo-num holo-dim">{index}</span>}
            <span className="holo-label">{title}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} sfx="close" aria-label={`Close ${label}`}>
            Close ✕
          </Button>
        </div>
        <div className="holo-drawer-body holo-scroll">{children}</div>
        {footer && <div className="holo-drawer-foot">{footer}</div>}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ RoomList */

export function RoomList<R extends RoomLike>({
  open,
  onClose,
  rooms,
  onOpenRoom,
  onHoverRoom,
  activeSlug,
}: {
  open: boolean;
  onClose: () => void;
  rooms: R[];
  onOpenRoom: (slug: string) => void;
  onHoverRoom?: (slug: string | null) => void;
  activeSlug?: string | null;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const sorted = [...rooms].sort((a, b) => (b.netVotes ?? 0) - (a.netVotes ?? 0) || a.profile.name.localeCompare(b.profile.name));
    if (!s) return sorted;
    return sorted.filter((r) =>
      [r.profile.name, r.profile.tagline, r.profile.category, r.profile.country].some((v) => v?.toLowerCase().includes(s)),
    );
  }, [rooms, q]);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="left"
      title="Room list"
      index={String(rooms.length).padStart(3, "0")}
      label="Room list"
      footer={<Label sm dim>{list.length} of {rooms.length} rooms</Label>}
    >
      <div className="holo-roomlist-search" data-holo-row>
        <Input
          type="search"
          placeholder="Search rooms, categories"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search rooms"
          icon={<SearchIcon />}
        />
      </div>
      <ul className="holo-roomlist" onPointerLeave={() => onHoverRoom?.(null)}>
        {list.map((r, i) => (
          <li key={r.slug} data-holo-row>
            <button
              type="button"
              className={cx("holo-roomrow", r.slug === activeSlug && "is-active")}
              onClick={() => onOpenRoom(r.slug)}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") holoSound.play("hover");
                onHoverRoom?.(r.slug);
              }}
              onPointerDown={() => holoSound.play("open")}
              onFocus={() => onHoverRoom?.(r.slug)}
            >
              <span className="holo-num holo-dim holo-roomrow-n">{String(i + 1).padStart(3, "0")}</span>
              <span className="holo-roomrow-main">
                <span className="holo-roomrow-name">
                  <span className="holo-live-dot" title="Live on the map" aria-hidden />
                  {r.profile.name}
                  {isNew(r) && <Tag tone="teal">New</Tag>}
                </span>
                {r.profile.tagline && <span className="holo-roomrow-tag">{r.profile.tagline}</span>}
              </span>
              <span className="holo-roomrow-meta">
                {r.profile.category && <Tag tone={r.isSeed && !r.isDemo ? "glow" : "teal"}>{r.profile.category}</Tag>}
                {r.isDemo && <Tag tone="gold">Demo</Tag>}
                <span className="holo-num holo-dim">▲ {r.netVotes ?? 0}</span>
              </span>
            </button>
          </li>
        ))}
        {!list.length && (
          <li className="holo-roomlist-empty holo-label holo-dim" data-holo-row>
            No rooms match “{q}”
          </li>
        )}
      </ul>
    </Drawer>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden>
      <rect x="1.5" y="1.5" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.5 9.5L13 13" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/* ------------------------------------------------------------------ Filters */

export function FiltersPanel({
  open,
  onClose,
  rooms,
  value,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  rooms: RoomLike[];
  value: RoomFilters;
  onChange: (f: RoomFilters) => void;
}) {
  const cats = useMemo(() => categoriesOf(rooms), [rooms]);
  const matched = useMemo(() => applyFilters(rooms, value).length, [rooms, value]);
  const toggleCat = (c: string) =>
    onChange({ ...value, categories: value.categories.includes(c) ? value.categories.filter((x) => x !== c) : [...value.categories, c] });
  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="right"
      title="Filters"
      index={`[${String(countFilters(value)).padStart(2, "0")}]`}
      label="Filters"
      footer={
        <div className="holo-filters-foot">
          <Button variant="ghost" size="sm" onClick={() => onChange(EMPTY_FILTERS)} disabled={!countFilters(value)}>
            Reset
          </Button>
          <Button variant="primary" size="sm" cut="tr" glyph onClick={onClose}>
            Show {matched} rooms
          </Button>
        </div>
      }
    >
      <section className="holo-filters-group" data-holo-row>
        <Label sm dim>
          001 / Category
        </Label>
        <div className="holo-chips">
          {cats.map((c) => (
            <Chip key={c.id} active={value.categories.includes(c.id)} count={c.count} onClick={() => toggleCat(c.id)}>
              {c.id}
            </Chip>
          ))}
        </div>
      </section>
      <section className="holo-filters-group" data-holo-row>
        <Label sm dim>
          002 / Votes
        </Label>
        <div className="holo-chips">
          {(
            [
              ["any", "Any"],
              ["rising", "Rising"],
              ["top", "Top 10+"],
            ] as const
          ).map(([k, l]) => (
            <Chip key={k} active={value.votes === k} onClick={() => onChange({ ...value, votes: k })}>
              {l}
            </Chip>
          ))}
        </div>
      </section>
      <section className="holo-filters-group" data-holo-row>
        <Label sm dim>
          003 / Status
        </Label>
        <div className="holo-chips">
          {(
            [
              ["any", "All"],
              ["new", "New this week"],
              ["founding", "Founding brands"],
            ] as const
          ).map(([k, l]) => (
            <Chip key={k} active={value.status === k} onClick={() => onChange({ ...value, status: k })}>
              {l}
            </Chip>
          ))}
        </div>
      </section>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ MapLabel (hover chip) */

/**
 * Small label chip that follows a block on hover. Position it with `setAt(x, y)` from the
 * render loop (CSS px, anchor = bottom centre) to avoid re-renders.
 */
export function MapLabel({
  name,
  category,
  votes,
  tone = "glow",
  x,
  y,
  visible = true,
}: {
  name: string;
  category?: string;
  votes?: number;
  tone?: "glow" | "gold" | "teal";
  x: number;
  y: number;
  visible?: boolean;
}) {
  return (
    <div
      className={cx("holo holo-maplabel", `is-${tone}`, visible && "is-visible")}
      style={{ transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -100%)` }}
      role="tooltip"
    >
      <div className={cx("holo-maplabel-chip holo-solid", "holo-cut holo-cut-tr holo-cut-sm holo-hair holo-hair-glow")}>
        <Sq size={5} className={tone === "gold" ? "holo-gold" : tone === "teal" ? "holo-teal" : undefined} />
        <span className="holo-maplabel-name">{name}</span>
        {category && <span className="holo-label holo-label-sm holo-dim">{category}</span>}
        {votes != null && <span className="holo-num holo-dim">▲{votes}</span>}
      </div>
      <i className="holo-maplabel-stem" aria-hidden />
    </div>
  );
}

/* ------------------------------------------------------------------ Toasts */

export type HoloToast = { id: number; title: string; body?: string; tone?: "glow" | "gold" | "teal"; action?: { label: string; onClick: () => void } };

let toastSeq = 0;
let toasts: HoloToast[] = [];
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

/** Show a toast from anywhere: holoToast({ title: "New neighbor moved in", body: "Acme opened a room" }). */
export function holoToast(t: Omit<HoloToast, "id">, ms = 5200) {
  const id = ++toastSeq;
  toasts = [...toasts.slice(-3), { ...t, id }];
  emitToasts();
  holoSound.play("toast");
  if (ms > 0) setTimeout(() => dismissToast(id), ms);
  return id;
}
export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emitToasts();
}
const subToasts = (l: () => void) => {
  toastListeners.add(l);
  return () => {
    toastListeners.delete(l);
  };
};
const EMPTY: HoloToast[] = [];

/** Mount once (the HUD does). */
export function HoloToasts() {
  const list = useSyncExternalStore(subToasts, () => toasts, () => EMPTY);
  return (
    <div className="holo holo-toasts" aria-live="polite">
      {list.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </div>
  );
}

function ToastItem({ t }: { t: HoloToast }) {
  const ref = useRef<HTMLDivElement>(null);
  useHoloEntrance(ref, { duration: 0.7 });
  return (
    <div ref={ref} data-holo-in="right">
      <Panel cut="tl br" hair={t.tone === "gold" ? "gold" : "glow"} className="holo-toast">
        <div className="holo-toast-row">
          <span className={cx("holo-live-dot", t.tone === "gold" && "is-gold")} aria-hidden />
          <span className="holo-label holo-label-sm holo-dim">Live</span>
          <button type="button" className="holo-toast-x" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            ✕
          </button>
        </div>
        <div className="holo-toast-title">{t.title}</div>
        {t.body && <div className="holo-toast-body">{t.body}</div>}
        {t.action && (
          <Button
            size="sm"
            variant="line"
            glyph
            className="holo-toast-action"
            onClick={() => {
              t.action!.onClick();
              dismissToast(t.id);
            }}
          >
            {t.action.label}
          </Button>
        )}
      </Panel>
    </div>
  );
}
