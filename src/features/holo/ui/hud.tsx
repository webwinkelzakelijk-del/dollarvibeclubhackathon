"use client";
/**
 * HOLO HUD kit: HudFrame, TopBar, RegionList, ZoomScale, Minimap, Compass, SoundToggle, BottomBar,
 * and HoloHud (all of them assembled). No world layout lives here; the host feeds values in.
 *
 * Fast-changing values (heading, zoom) never go through React state: grab the handle and call
 * it from the camera loop, e.g.
 *   const compass = useRef<CompassHandle>(null);  <Compass ref={compass} />
 *   compass.current?.setHeading(deg);             // cheap, no re-render
 */
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { HoloLogo } from "./logo";
import { Button, Glyph, Sq, cx, cutClasses } from "./primitives";
import { holoSound, sfxProps, useHoloSound } from "./sound";
import { useHoloEntrance } from "./motion";
import {
  EMPTY_FILTERS,
  FiltersPanel,
  HoloToasts,
  RoomList,
  applyFilters,
  categoriesOf,
  countFilters,
  type RoomFilters,
} from "./panels";
import type { HoloCameraState, HudProps } from "@/components/world/holo/contract";

/* ------------------------------------------------------------------ HudFrame */

export type HudFrameProps = {
  top?: ReactNode;
  left?: ReactNode;
  bottomLeft?: ReactNode;
  bottomRight?: ReactNode;
  bottom?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Run the staggered entrance (default true). */
  animate?: boolean;
};

/**
 * The chamfered hairline frame around the whole viewport. Pointer-events pass through except on
 * the slotted controls. Respects phone safe areas.
 */
export function HudFrame({ top, left, bottomLeft, bottomRight, bottom, children, className, animate = true }: HudFrameProps) {
  const ref = useRef<HTMLDivElement>(null);
  useHoloEntrance(ref, { enabled: animate, stagger: 0.07, delay: 0.1 });
  return (
    <div ref={ref} className={cx("holo holo-hud", className)}>
      <div className="holo-hud-frame holo-cut holo-cut-tl holo-cut-tr holo-cut-br holo-cut-bl holo-cut-lg holo-hair" data-holo-in="fade" aria-hidden />
      <div className="holo-hud-inner">
        {top && <div className="holo-hud-top">{top}</div>}
        {left && <div className="holo-hud-left">{left}</div>}
        {bottomLeft && <div className="holo-hud-bl">{bottomLeft}</div>}
        {bottomRight && <div className="holo-hud-br">{bottomRight}</div>}
        {bottom && <div className="holo-hud-bottom">{bottom}</div>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ TopBar */

export type NavLink = { label: string; href: string };

export const DEFAULT_NAV: NavLink[] = [
  { label: "District", href: "/" },
  { label: "Pricing", href: "/pricing" },
  { label: "Connect", href: "/docs/agents" },
  { label: "Dashboard", href: "/dashboard" },
];

export type TopBarProps = {
  links?: NavLink[];
  /** Signed-in member: shows their name instead of Login/Join. */
  user?: { name: string; href?: string } | null;
  loginHref?: string;
  joinHref?: string;
  /** Logo variant: filled on the map, outline on overlays (like the how-to screen). */
  logoVariant?: "filled" | "outline";
  /** Called when MENU is pressed; default opens the built-in MenuOverlay. */
  onMenu?: () => void;
  /** C-6: extra menu content (the map puts its districts here on narrow screens); gets the close callback */
  menuExtra?: (close: () => void) => ReactNode;
};

export function TopBar({
  links = DEFAULT_NAV,
  user,
  loginHref = "/login",
  joinHref = "/signup",
  logoVariant = "filled",
  onMenu,
  menuExtra,
}: TopBarProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="holo-topbar">
        <Link href="/" className="holo-topbar-logo" data-holo-in="left" aria-label="Vibe Tribe home" {...sfxProps()}>
          <HoloLogo variant={logoVariant} title="" />
        </Link>
        <nav className="holo-topbar-nav" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="holo-label holo-navlink" data-holo-in="down" {...sfxProps()}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="holo-topbar-actions" data-holo-in="down">
          {user ? (
            <Link href={user.href ?? "/dashboard"} className={cx("holo-btn holo-btn-glass", cutClasses("tl", false))} {...sfxProps()}>
              <Sq size={5} className="holo-teal" />
              <span className="holo-topbar-user">{user.name}</span>
            </Link>
          ) : (
            <>
              <Link href={loginHref} className={cx("holo-btn holo-btn-glass holo-topbar-login", cutClasses("tl", false))} {...sfxProps()}>
                <Glyph kind="play" />
                <span>Login</span>
              </Link>
              <Link href={joinHref} className="holo-btn holo-btn-glass holo-topbar-join" {...sfxProps()}>
                <span>Join</span>
              </Link>
            </>
          )}
          <Button
            variant="primary"
            cut="tr"
            glyph="menu"
            className="holo-topbar-menu"
            aria-expanded={open}
            onClick={() => (onMenu ? onMenu() : setOpen(true))}
          >
            Menu
          </Button>
        </div>
      </div>
      {!onMenu && (
        <MenuOverlay open={open} onClose={() => setOpen(false)} links={links} user={user} loginHref={loginHref} joinHref={joinHref}>
          {menuExtra?.(() => setOpen(false))}
        </MenuOverlay>
      )}
    </>
  );
}

/** Full-screen menu (all nav links large, plus login/join). */
export function MenuOverlay({
  open,
  onClose,
  links = DEFAULT_NAV,
  user,
  loginHref = "/login",
  joinHref = "/signup",
  children,
}: {
  open: boolean;
  onClose: () => void;
  links?: NavLink[];
  user?: TopBarProps["user"];
  loginHref?: string;
  joinHref?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useHoloEntrance(ref, { enabled: open, deps: [open], stagger: 0.05 });
  useEffect(() => {
    if (!open) return;
    holoSound.play("open");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div ref={ref} className="holo holo-menu holo-glass" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="holo-menu-head">
        <HoloLogo title="" className="holo-menu-logo" />
        <Button variant="primary" cut="tr" onClick={onClose} sfx="close" className="holo-topbar-menu">
          Close ✕
        </Button>
      </div>
      <nav className="holo-menu-links">
        {links.map((l, i) => (
          <Link key={l.href} href={l.href} className="holo-menu-link" onClick={onClose} {...sfxProps()}>
            <span className="holo-num holo-dim" data-holo-in="fade">
              {String(i + 1).padStart(3, "0")}
            </span>
            <span className="holo-h" data-holo-split>
              {l.label}
            </span>
            <span className="holo-menu-arrow" aria-hidden>
              <Glyph kind="play" />
            </span>
          </Link>
        ))}
      </nav>
      {children}
      <div className="holo-menu-foot" data-holo-in="fade">
        <SoundToggle className="holo-menu-sound" />
        {user ? (
          <Link href={user.href ?? "/dashboard"} className="holo-label">
            Signed in as {user.name}
          </Link>
        ) : (
          <>
            <Link href={loginHref} className={cx("holo-btn", cutClasses("tl"))}>
              Login
            </Link>
            <Link href={joinHref} className={cx("holo-btn holo-btn-primary", cutClasses("tr", false))}>
              Join for $10
            </Link>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ RegionList */

export type RegionItem = { id: string; label: string; count?: number; tone?: "gold" | "teal" };

export function RegionList({
  items,
  activeId,
  onSelect,
  title,
}: {
  items: RegionItem[];
  activeId?: string | null;
  onSelect?: (id: string) => void;
  title?: string;
}) {
  return (
    <div className="holo-regions">
      {title && (
        <div className="holo-label holo-label-sm holo-dim holo-regions-title" data-holo-in="left">
          {title}
        </div>
      )}
      <ul>
        {items.map((it) => {
          const active = it.id === activeId;
          return (
            <li key={it.id} data-holo-in="left">
              <button
                type="button"
                className={cx("holo-region", active && "is-active", it.tone && `holo-${it.tone}`)}
                aria-current={active || undefined}
                onClick={() => onSelect?.(it.id)}
                {...sfxProps("tick")}
              >
                <i className="holo-sq holo-region-marker" />
                <span className="holo-label">{it.label}</span>
                {it.count != null && <span className="holo-num holo-region-count">{String(it.count).padStart(2, "0")}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ ZoomScale */

export type ZoomScaleHandle = {
  /** zoom factor (1 = default) and metres per CSS pixel at screen centre. */
  setScale: (zoom: number, metersPerPx: number) => void;
};

const NICE = [1, 2, 5];
function niceDistance(maxMeters: number) {
  const exp = Math.floor(Math.log10(Math.max(maxMeters, 1e-6)));
  let best = Math.pow(10, exp);
  for (const n of NICE) {
    const v = n * Math.pow(10, exp);
    if (v <= maxMeters) best = v;
  }
  return best;
}
function fmtDist(m: number) {
  return m >= 1000 ? `${+(m / 1000).toFixed(m % 1000 ? 1 : 0)}KM` : `${Math.round(m)}M`;
}

export function ZoomScale({
  ref,
  zoom = 1,
  metersPerPx = 20,
  maxBarPx = 108,
}: {
  ref?: Ref<ZoomScaleHandle>;
  zoom?: number;
  metersPerPx?: number;
  maxBarPx?: number;
}) {
  const zoomEl = useRef<HTMLSpanElement>(null);
  const distEl = useRef<HTMLSpanElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const last = useRef({ z: NaN, d: NaN, w: NaN });
  const apply = (z: number, mpp: number) => {
    const d = niceDistance(mpp * maxBarPx);
    const w = Math.round(d / mpp);
    const L = last.current;
    if (zoomEl.current && Math.abs(L.z - z) > 0.004) {
      zoomEl.current.textContent = z.toFixed(2);
      L.z = z;
    }
    if (distEl.current && L.d !== d) {
      distEl.current.textContent = fmtDist(d);
      L.d = d;
    }
    if (barEl.current && L.w !== w) {
      barEl.current.style.width = `${w}px`;
      L.w = w;
    }
  };
  useImperativeHandle(ref, () => ({ setScale: apply }));
  useEffect(() => apply(zoom, metersPerPx));
  return (
    <div className="holo-zoomscale" data-holo-in="up" style={{ width: maxBarPx }}>
      <div className="holo-zoomscale-row">
        <span className="holo-label holo-label-sm holo-dim">
          Zoom <span ref={zoomEl}>{zoom.toFixed(2)}</span>x
        </span>
        <span ref={distEl} className="holo-label holo-label-sm" />
      </div>
      <div ref={barEl} className="holo-zoomscale-bar" />
    </div>
  );
}

/* ------------------------------------------------------------------ Minimap */

export function Minimap({
  canvasRef,
  onNavigate,
  children,
  size = 108,
  label = "District minimap",
}: {
  /** H-2 draws the map texture into this canvas (sized size x size CSS px, DPR up to 2). */
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  /** Click/drag on the minimap: normalised 0..1 coords (u right, v down). */
  onNavigate?: (u: number, v: number) => void;
  children?: ReactNode;
  size?: number;
  label?: string;
}) {
  const drag = useRef(false);
  const nav = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onNavigate?.(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  };
  return (
    <div
      className={cx("holo-minimap", cutClasses("tr", "strong"))}
      style={{ width: size, height: size }}
      data-holo-in="scale"
      role={onNavigate ? "application" : "img"}
      aria-label={label}
      onPointerDown={(e) => {
        if (!onNavigate) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        nav(e);
      }}
      onPointerMove={(e) => drag.current && nav(e)}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      {canvasRef && <canvas ref={canvasRef} className="holo-minimap-canvas" width={size * 2} height={size * 2} />}
      {children}
      <span className="holo-minimap-grid" aria-hidden />
    </div>
  );
}

/* ------------------------------------------------------------------ Compass */

export type CompassHandle = { setHeading: (deg: number) => void };

const CARD = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** round SVG coords so server and client trig agree (hydration) */
const r2 = (v: number) => Math.round(v * 100) / 100;

export function Compass({
  ref,
  heading = 0,
  size = 124,
  onReset,
}: {
  ref?: Ref<CompassHandle>;
  heading?: number;
  size?: number;
  /** Clicking the compass (e.g. reset camera to north). */
  onReset?: () => void;
}) {
  const ring = useRef<SVGGElement>(null);
  const letters = useRef<(SVGTextElement | null)[]>([]);
  const big = useRef<SVGTextElement>(null);
  const deg = useRef<SVGTextElement>(null);
  const last = useRef(NaN);
  const apply = (h: number) => {
    const n = ((h % 360) + 360) % 360;
    if (Math.abs(n - last.current) < 0.05) return;
    last.current = n;
    ring.current?.setAttribute("transform", `rotate(${-n} 70 70)`);
    letters.current.forEach((t, i) => {
      if (!t) return;
      const a = i * 90;
      const r = (a * Math.PI) / 180;
      const x = 70 + Math.sin(r) * 64;
      const y = 70 - Math.cos(r) * 64;
      t.setAttribute("transform", `rotate(${n} ${x} ${y})`);
    });
    if (big.current) big.current.textContent = CARD[Math.round(n / 45) % 8];
    if (deg.current) deg.current.textContent = `${String(Math.round(n) % 360).padStart(3, "0")}°`;
  };
  useImperativeHandle(ref, () => ({ setHeading: apply }));
  useEffect(() => apply(heading));
  const ticks = [];
  for (let a = 0; a < 360; a += 15) {
    const major = a % 45 === 0;
    const r = (a * Math.PI) / 180;
    const r0 = major ? 44 : 47;
    ticks.push(
      <line
        key={a}
        x1={r2(70 + Math.sin(r) * r0)}
        y1={r2(70 - Math.cos(r) * r0)}
        x2={r2(70 + Math.sin(r) * 51)}
        y2={r2(70 - Math.cos(r) * 51)}
        stroke="currentColor"
        strokeOpacity={major ? 0.7 : 0.35}
        strokeWidth={1}
      />,
    );
  }
  return (
    <button
      type="button"
      className="holo-compass"
      style={{ width: size, height: size }}
      onClick={onReset}
      aria-label="Compass, reset to north"
      data-holo-in="scale"
      {...sfxProps()}
    >
      <svg viewBox="0 0 140 140" width={size} height={size} aria-hidden>
        <g ref={ring}>
          <circle cx="70" cy="70" r="51" fill="none" stroke="var(--holo-line-strong)" strokeWidth="1" />
          {ticks}
          <path d="M70 21 L74 27 L66 27 Z" fill="var(--holo-ice)" />
          {["N", "E", "S", "W"].map((c, i) => {
            const r = (i * 90 * Math.PI) / 180;
            return (
              <text
                key={c}
                ref={(el) => {
                  letters.current[i] = el;
                }}
                x={r2(70 + Math.sin(r) * 64)}
                y={r2(70 - Math.cos(r) * 64)}
                textAnchor="middle"
                dominantBaseline="central"
                className="holo-compass-letter"
              >
                {c}
              </text>
            );
          })}
        </g>
        <rect x="51" y="51" width="38" height="38" transform="rotate(45 70 70)" fill="rgba(16,21,29,0.85)" stroke="var(--holo-line-strong)" />
        <text ref={big} x="70" y="66" textAnchor="middle" dominantBaseline="central" className="holo-compass-big">
          N
        </text>
        <text ref={deg} x="70" y="82" textAnchor="middle" dominantBaseline="central" className="holo-compass-deg">
          000°
        </text>
      </svg>
    </button>
  );
}

/* ------------------------------------------------------------------ SoundToggle */

export function SoundToggle({ ambient = false, className }: { ambient?: boolean; className?: string }) {
  const { on, toggle } = useHoloSound();
  useEffect(() => {
    holoSound.ambient(ambient);
    return () => holoSound.ambient(false);
  }, [ambient]);
  useEffect(() => {
    // A persisted ON needs one gesture before the browser lets audio start.
    const unlock = () => holoSound.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  return (
    <button
      type="button"
      className={cx("holo-sound", on && "is-on", className)}
      aria-pressed={on}
      onClick={() => {
        toggle();
        if (!on) setTimeout(() => holoSound.play("click"), 30);
      }}
    >
      <svg viewBox="0 0 20 14" width="18" height="13" aria-hidden>
        <path d="M1 5h3l4-4v12l-4-4H1z" fill="currentColor" />
        <g className="holo-sound-waves" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="square">
          <path d="M11 4.5c1 .8 1 4.2 0 5" />
          <path d="M13.6 2.5c2.2 1.8 2.2 7.2 0 9" />
        </g>
        <path className="holo-sound-x" d="M12 4.5l5 5M17 4.5l-5 5" stroke="currentColor" strokeWidth="1.4" />
      </svg>
      <span className="holo-label holo-label-sm">Sound {on ? "on" : "off"}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ BottomBar */

export function BottomBar({
  onOpenRoomList,
  onOpenFilters,
  filterCount = 0,
  roomListLabel = "Open room list",
  ambient,
}: {
  onOpenRoomList?: () => void;
  onOpenFilters?: () => void;
  filterCount?: number;
  roomListLabel?: string;
  ambient?: boolean;
}) {
  return (
    <div className="holo-bottombar" data-holo-in="up">
      <div className="holo-bottombar-cell holo-bottombar-sound">
        <SoundToggle ambient={ambient} />
      </div>
      <button type="button" className="holo-bottombar-cell holo-bottombar-center" onClick={onOpenRoomList} {...sfxProps("open")}>
        <Glyph kind="list" />
        <span className="holo-label holo-label-sm">{roomListLabel}</span>
      </button>
      <button type="button" className="holo-bottombar-cell holo-bottombar-filters" onClick={onOpenFilters} {...sfxProps("open")}>
        <Glyph kind="filter" />
        <span className="holo-label holo-label-sm">
          Filters <span className={filterCount ? "holo-ice" : "holo-dim"}>[{String(filterCount).padStart(2, "0")}]</span>
        </span>
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ HoloHud (host contract) */

export type HoloHudProps = HudProps & {
  /** Optional per-frame camera feed (map.onCamera); without it the HUD follows the `camera` prop. */
  subscribeCamera?: (cb: (s: HoloCameraState) => void) => () => void;
  /** Hover a row in the room list -> host can light the block. */
  onHoverRoom?: (slug: string | null) => void;
  /** Override nav links / auth. By default the HUD asks /api/auth/me once. */
  topBar?: TopBarProps;
  className?: string;
};

/**
 * The full map HUD (H-5 mounts it over the canvas): frame, top bar, category list, minimap +
 * zoom scale, compass + zoom buttons, bottom bar, room list drawer, filters panel, toasts.
 */
export function HoloHud({
  rooms,
  camera,
  soundOn,
  onSound,
  onZoom,
  onHome,
  onOpenRoom,
  onHighlight,
  minimap,
  inRoom,
  subscribeCamera,
  onHoverRoom,
  topBar,
  className,
}: HoloHudProps) {
  const compass = useRef<CompassHandle>(null);
  const zoom = useRef<ZoomScaleHandle>(null);
  const minimapHost = useRef<HTMLDivElement>(null);
  const [listOpen, setListOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<RoomFilters>(EMPTY_FILTERS);
  const [region, setRegion] = useState<string>("all");
  const [user, setUser] = useState<TopBarProps["user"]>(topBar?.user ?? null);

  // Camera -> compass + scale, imperatively.
  useEffect(() => {
    if (!camera) return;
    compass.current?.setHeading(camera.heading);
    zoom.current?.setScale(camera.zoom, camera.metresPerPx);
  }, [camera]);
  useEffect(() => {
    if (!subscribeCamera) return;
    return subscribeCamera((s) => {
      compass.current?.setHeading(s.heading);
      zoom.current?.setScale(s.zoom, s.metresPerPx);
    });
  }, [subscribeCamera]);

  // Sound: the engine owns the state; mirror the host's flag into it.
  useEffect(() => {
    if (soundOn !== holoSound.isOn()) holoSound.setOn(soundOn);
  }, [soundOn]);
  useEffect(() => holoSound.subscribe(() => onSound(holoSound.isOn())), [onSound]);

  // Minimap canvas from the map engine.
  useEffect(() => {
    const host = minimapHost.current;
    if (!host || !minimap) return;
    minimap.classList.add("holo-minimap-canvas");
    host.prepend(minimap);
    return () => {
      if (minimap.parentElement === host) host.removeChild(minimap);
    };
  }, [minimap]);

  // Signed-in member for the top bar.
  useEffect(() => {
    if (topBar?.user !== undefined) return;
    let off = false;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!off && j?.user) setUser({ name: j.user.displayName || j.user.username, href: "/dashboard" });
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [topBar?.user]);

  // Category list + filters -> highlight.
  const cats = useMemo(() => categoriesOf(rooms), [rooms]);
  const regions: RegionItem[] = useMemo(
    () => [{ id: "all", label: "All rooms", count: rooms.length }, ...cats.slice(0, 8).map((c) => ({ id: c.id, label: c.id, count: c.count }))],
    [cats, rooms.length],
  );
  const highlightKey = useRef("");
  useEffect(() => {
    // A district in the left list narrows to that one category on top of the filter panel.
    const eff: RoomFilters = region === "all" ? filters : { ...filters, categories: [region] };
    const slugs = countFilters(eff) > 0 ? applyFilters(rooms, eff).map((r) => r.slug) : null;
    const key = slugs ? slugs.join(",") : "-";
    if (key === highlightKey.current) return;
    highlightKey.current = key;
    onHighlight(slugs);
  }, [rooms, filters, region, onHighlight]);

  const openRoom = (slug: string) => {
    setListOpen(false);
    onOpenRoom(slug);
  };

  return (
    <>
      <HudFrame
        className={cx(inRoom && "is-in-room", className)}
        top={
          <TopBar
            {...topBar}
            user={topBar?.user ?? user}
            // narrow screens: the districts list lives in the menu (it never sits over the 3D labels)
            menuExtra={(close) => (
              <div className="holo-menu-districts" data-holo-in="fade">
                <RegionList
                  items={regions}
                  activeId={region}
                  onSelect={(id) => {
                    setRegion(id);
                    close();
                  }}
                  title="Districts"
                />
              </div>
            )}
          />
        }
        left={<RegionList items={regions} activeId={region} onSelect={setRegion} title="Districts" />}
        bottomLeft={
          <div className="holo-hud-bl-stack">
            <Minimap onNavigate={undefined}>
              <div ref={minimapHost} className="holo-minimap-slot" />
            </Minimap>
            <ZoomScale ref={zoom} zoom={camera?.zoom ?? 1} metersPerPx={camera?.metresPerPx ?? 20} />
          </div>
        }
        bottomRight={
          <div className="holo-hud-br-stack">
            <div className="holo-zoombtns" data-holo-in="right">
              <button type="button" className={cx("holo-zoombtn", cutClasses("tr", true, "sm"))} onClick={() => onZoom(1)} aria-label="Zoom in" {...sfxProps("tick")}>
                +
              </button>
              <button type="button" className={cx("holo-zoombtn", cutClasses("", true))} onClick={() => onZoom(-1)} aria-label="Zoom out" {...sfxProps("tick")}>
                −
              </button>
              <button type="button" className={cx("holo-zoombtn", cutClasses("bl", true, "sm"))} onClick={onHome} aria-label="Recentre the map" {...sfxProps("whoosh")}>
                <Sq size={6} hollow />
              </button>
            </div>
            <Compass ref={compass} heading={camera?.heading ?? 0} onReset={onHome} />
          </div>
        }
        bottom={
          <BottomBar
            onOpenRoomList={() => {
              setFiltersOpen(false);
              setListOpen((v) => !v);
            }}
            onOpenFilters={() => {
              setListOpen(false);
              setFiltersOpen((v) => !v);
            }}
            filterCount={countFilters(filters)}
            ambient
          />
        }
      />
      <RoomList open={listOpen} onClose={() => setListOpen(false)} rooms={rooms} onOpenRoom={openRoom} onHoverRoom={onHoverRoom} />
      <FiltersPanel open={filtersOpen} onClose={() => setFiltersOpen(false)} rooms={rooms} value={filters} onChange={setFilters} />
      <HoloToasts />
    </>
  );
}
