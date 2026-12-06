"use client";
/* eslint-disable react-hooks/preserve-manual-memoization -- callbacks read refs (view, rooms) at call time on purpose: the camera stays outside React */
/**
 * HOLO FLAT WORLD — the 2D fallback of the holographic map for devices that get no 3D (no WebGL2, software GPU,
 * potato tier, weak judge phones). No three.js: H-2's district drawn on a 2D canvas (same glowing roads, coast and
 * river), rooms as glowing squares with name chips (vote floors as stacked layers, gold for sponsors), the Tribe
 * Center hub, pan / wheel zoom / pinch, hover / tap -> the hologram room view (room art as <img>) -> MAINFRAME ->
 * the existing profile panel, and the same /p/<slug> behaviour as the 3D host (centred, room view behind the open
 * profile; closing returns the URL to /).
 *
 *   <HoloFlatWorld initialRooms={rooms} initialSlug={slug} initialTab={tab} />
 *
 * Camera stays outside React: the view lives in a ref, rooms / hub are positioned with direct style writes in one
 * rAF; React state is committed only when the view settles (~140 ms).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WorldEvent } from "@/lib/events";
import type { LiveRoom, Toast, ToastTone, Viewer } from "@/components/world/types";
import type { HoloCameraState } from "@/components/world/holo/contract";
import { ProfilePanel } from "@/components/world/ProfilePanel";
import { Hud } from "@/components/world/holo/lanes-ui";
import { CELL } from "@/features/holo/map/district";
import { holoTag, prefersReducedMotion } from "@/features/holo/tokens";
import { holoSound, useHoloSound } from "@/features/holo/ui/sound";
import { NextLaunchChip } from "@/features/engage/NextLaunchChip";
import { useWelcomeBack } from "@/features/engage/useWelcomeBack";
import { HoloWorldProvider, useHoloWorldApi, useProfileExtensions, useWorldEventHub } from "@/features/holo-profile";
import { drawBackground, type View } from "./background";
import "@/components/world/world.css";
import "@/components/world/holo/holo-world.css";
import "./flat.css";

/** R-3: the brand-space door (open / ring the bell / locked) on the room view; lazy, never on first paint */
const RoomDoor = lazy(() => import("@/features/live/ui/RoomDoor").then((m) => ({ default: m.RoomDoor })));

type Props = { initialRooms: LiveRoom[]; initialSlug?: string | null; initialTab?: string | null; sponsored?: string[] };

const DRAG_PX = 6;
const VOTES_PER_FLOOR = 10;
const MIN_S = 0.12;
const MAX_S = 14;
const ROOM_S = 6; // px per metre when a room view is open (a cell ~ 240 px)
const BUILD_MS = 2600;
const DEFAULT_SPONSORED = ["breezedeploy", "tommyyipxyz"];
const TONES: Record<string, ToastTone> = { celebrate: "gold", success: "teal", info: "plain" };

const floorsOf = (net: number) => Math.min(24, 1 + Math.max(0, Math.floor(net / VOTES_PER_FLOOR)));
const centreOf = (r: { x: number; y: number }) => ({ x: (r.x - 0.5) * CELL, z: (r.y - 0.5) * CELL });
const without = <T,>(o: Record<string, T>, k: string) => {
  const n = { ...o };
  delete n[k];
  return n;
};
const ease = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)); // expo.out

export function HoloFlatWorld({ initialRooms, initialSlug = null, initialTab = null, sponsored = DEFAULT_SPONSORED }: Props) {
  const startRoom = initialSlug ? initialRooms.find((r) => r.slug === initialSlug) ?? null : null;
  const [rooms, setRooms] = useState<LiveRoom[]>(initialRooms);
  const roomsRef = useRef(rooms);
  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const gold = useMemo(() => new Set(sponsored), [sponsored]);
  const [roomView, setRoomView] = useState<string | null>(startRoom?.slug ?? null);
  const roomViewRef = useRef(roomView);
  const [profile, setProfile] = useState<{ slug: string; tab: string | null; nonce: number; origin: DOMRect | null } | null>(
    startRoom ? { slug: startRoom.slug, tab: initialTab, nonce: 0, origin: null } : null,
  );
  const profileRef = useRef(profile);
  const [cam, setCam] = useState<HoloCameraState | null>(null);
  const [names, setNames] = useState(false);
  const [building, setBuilding] = useState<Record<string, true>>({});
  const [growing, setGrowing] = useState<Record<string, true>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [viewer, setViewer] = useState<Viewer | undefined>(undefined);
  const worldHub = useWorldEventHub(); // C-9: fans the ONE EventSource out to profile plugins
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const [phone, setPhone] = useState(false);
  const sound = useHoloSound();
  useEffect(() => {
    roomsRef.current = rooms;
    roomViewRef.current = roomView;
    profileRef.current = profile;
  }, [rooms, roomView, profile]);

  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<HTMLDivElement>(null);
  /** the camera: outside React */
  const view = useRef<View>(startRoom ? { cx: centreOf(startRoom).x, cz: centreOf(startRoom).z, s: ROOM_S } : { cx: 0, cz: 0, s: 1 });
  const drawn = useRef<View | null>(null);
  const size = useRef({ w: 1, h: 1 });
  const saved = useRef<View | null>(null);

  /* ------------------------------------------------ toasts ------------------------------------------------ */
  const toastId = useRef(0);
  const toast = useCallback((text: string, o: { tone?: ToastTone; action?: Toast["action"]; durationMs?: number } = {}) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone: o.tone, action: o.action }]);
    holoSound.play("toast");
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), o.durationMs ?? 6000);
  }, []);

  /* ---------------------------------------------- view / paint -------------------------------------------- */
  const settleT = useRef(0);
  const raf = useRef(0);
  const paint = useCallback(() => {
    raf.current = 0;
    const v = view.current;
    const { w, h } = size.current;
    const layer = layerRef.current;
    if (layer) {
      // every room: one transform write (screen px), the cell size is one CSS var
      const cellPx = CELL * v.s;
      layer.style.setProperty("--cell", `${cellPx.toFixed(2)}px`);
      for (const el of layer.children as unknown as HTMLElement[]) {
        const x = Number(el.dataset.wx);
        const z = Number(el.dataset.wz);
        if (Number.isNaN(x)) continue;
        el.style.transform = `translate3d(${((x - v.cx) * v.s + w / 2).toFixed(1)}px, ${((z - v.cz) * v.s + h / 2).toFixed(1)}px, 0)`;
      }
    }
    // background: move the last drawn frame until the view settles, then redraw crisp
    const bg = bgRef.current;
    const d = drawn.current;
    if (bg && d) {
      const k = v.s / d.s;
      const tx = (d.cx - v.cx) * v.s + (w / 2) * (1 - k) + 0;
      const tz = (d.cz - v.cz) * v.s + (h / 2) * (1 - k);
      bg.style.transform = `translate3d(${tx.toFixed(1)}px, ${tz.toFixed(1)}px, 0) scale(${k.toFixed(4)})`;
    }
    window.clearTimeout(settleT.current);
    settleT.current = window.setTimeout(() => {
      const c = bgRef.current;
      if (c) {
        drawBackground(c, view.current, size.current.w, size.current.h, Math.min(1.5, window.devicePixelRatio || 1));
        c.style.transform = "";
        drawn.current = { ...view.current };
      }
      const vv = view.current;
      setCam({ zoom: vv.s, metresPerPx: 1 / vv.s, heading: 0, tilt: 0, target: { x: vv.cx, y: 0, z: vv.cz }, settled: true });
      setNames(vv.s >= (size.current.w < 640 ? 3.4 : 2.2));
    }, 140);
  }, []);
  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(paint);
  }, [paint]);

  const clampView = (v: View): View => {
    const s = Math.min(MAX_S, Math.max(MIN_S, v.s));
    const lim = 2400;
    return { s, cx: Math.max(-lim, Math.min(lim, v.cx)), cz: Math.max(-lim, Math.min(lim, v.cz)) };
  };
  const setView = useCallback(
    (v: View) => {
      view.current = clampView(v);
      schedule();
    },
    [schedule],
  );

  /** fit every room (+ the hub) on screen */
  const homeView = useCallback((): View => {
    const rs = roomsRef.current;
    let x0 = -CELL, x1 = CELL, z0 = -CELL, z1 = CELL;
    for (const r of rs) {
      const c = centreOf(r);
      x0 = Math.min(x0, c.x - CELL);
      x1 = Math.max(x1, c.x + CELL);
      z0 = Math.min(z0, c.z - CELL);
      z1 = Math.max(z1, c.z + CELL);
    }
    const { w, h } = size.current;
    const s = Math.min((w * 0.62) / (x1 - x0), (h * 0.58) / (z1 - z0));
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, s: Math.min(4, s) };
  }, []);

  const flight = useRef(0);
  const flyTo = useCallback(
    (to: View, ms = 900) =>
      new Promise<void>((resolve) => {
        cancelAnimationFrame(flight.current);
        const from = { ...view.current };
        const target = clampView(to);
        if (prefersReducedMotion() || ms <= 0) {
          setView(target);
          return resolve();
        }
        const t0 = performance.now();
        // zoom interpolates in log space so the flight feels even
        const ls0 = Math.log(from.s);
        const ls1 = Math.log(target.s);
        const step = () => {
          const u = Math.min(1, (performance.now() - t0) / ms);
          const e = ease(u);
          setView({ cx: from.cx + (target.cx - from.cx) * e, cz: from.cz + (target.cz - from.cz) * e, s: Math.exp(ls0 + (ls1 - ls0) * e) });
          if (u < 1) flight.current = requestAnimationFrame(step);
          else resolve();
        };
        flight.current = requestAnimationFrame(step);
      }),
    [setView],
  );

  /* ------------------------------------------------- size ------------------------------------------------- */
  useEffect(() => {
    const el = rootRef.current!;
    const onSize = () => {
      size.current = { w: el.clientWidth || window.innerWidth, h: el.clientHeight || window.innerHeight };
      setPhone(size.current.w < 640);
      drawn.current = null;
      schedule();
    };
    onSize();
    if (!startRoom) view.current = homeView();
    else {
      // share link: the room sits in the upper part of the screen, under the room view
      view.current = { ...view.current };
    }
    schedule();
    const ro = new ResizeObserver(onSize);
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      cancelAnimationFrame(flight.current);
      window.clearTimeout(settleT.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // rooms changed (new neighbours, filters): re-place them
  useEffect(() => schedule(), [rooms, schedule]);

  /* ------------------------------------------- URL / profile ---------------------------------------------- */
  const syncUrl = (slug: string | null) => {
    try {
      const path = slug ? `/p/${slug}` : "/";
      if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path + window.location.search);
    } catch {}
  };
  const openProfile = useCallback((slug: string, origin: DOMRect | null = null) => {
    holoSound.play("open");
    setProfile((p) => ({ slug, tab: null, nonce: (p?.nonce ?? 0) + 1, origin }));
    syncUrl(slug);
  }, []);
  const closeProfile = useCallback(() => {
    holoSound.play("close");
    setProfile(null);
    syncUrl(null);
  }, []);

  /* ----------------------------------------------- room view ---------------------------------------------- */
  const enterRoom = useCallback(
    (slug: string) => {
      const r = roomsRef.current.find((x) => x.slug === slug);
      if (!r) return;
      holoSound.play("whoosh");
      if (!roomViewRef.current) saved.current = { ...view.current };
      setRoomView(slug);
      roomViewRef.current = slug;
      const c = centreOf(r);
      void flyTo({ cx: c.x, cz: c.z, s: Math.max(view.current.s, size.current.w < 640 ? ROOM_S * 0.8 : ROOM_S) }, 850);
    },
    [flyTo],
  );
  const exitRoom = useCallback(() => {
    if (profileRef.current) closeProfile();
    if (!roomViewRef.current) return;
    holoSound.play("close");
    setRoomView(null);
    roomViewRef.current = null;
    const back = saved.current ?? homeView();
    saved.current = null;
    void flyTo(back, 800);
  }, [closeProfile, flyTo, homeView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (profileRef.current) closeProfile();
      else if (roomViewRef.current) exitRoom();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeProfile, exitRoom]);

  /* -------------------------------------- input: drag, wheel, pinch, tap ---------------------------------- */
  const dragged = useRef(false);
  useEffect(() => {
    const el = rootRef.current!.querySelector<HTMLElement>(".hf-stage")!;
    const pts = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number } | null = null;
    let pinch: { d: number; s: number; mx: number; my: number; cx: number; cz: number } | null = null;
    const toWorld = (sx: number, sy: number, v = view.current) => {
      const r = el.getBoundingClientRect();
      return { x: v.cx + (sx - r.left - size.current.w / 2) / v.s, z: v.cz + (sy - r.top - size.current.h / 2) / v.s };
    };
    const onDown = (e: PointerEvent) => {
      if (roomViewRef.current) return; // the room view owns the screen; Back returns to the map
      cancelAnimationFrame(flight.current);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        start = { x: e.clientX, y: e.clientY };
        dragged.current = false;
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const w = toWorld(mx, my);
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: view.current.s, mx, my, cx: w.x, cz: w.z };
        dragged.current = true;
      }
    };
    const onMove = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const s = Math.min(MAX_S, Math.max(MIN_S, (pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d));
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const r = el.getBoundingClientRect();
        setView({ s, cx: pinch.cx - (mx - r.left - size.current.w / 2) / s, cz: pinch.cz - (my - r.top - size.current.h / 2) / s });
        return;
      }
      if (start && !dragged.current && Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_PX) {
        dragged.current = true;
        el.setPointerCapture?.(e.pointerId);
        el.classList.add("is-dragging");
      }
      if (dragged.current) {
        const v = view.current;
        setView({ ...v, cx: v.cx - dx / v.s, cz: v.cz - dy / v.s });
      }
    };
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) {
        start = null;
        el.classList.remove("is-dragging");
        // keep `dragged` until the click that follows this pointerup has been seen
        window.setTimeout(() => (dragged.current = false), 0);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (roomViewRef.current) return;
      cancelAnimationFrame(flight.current);
      const v = view.current;
      const w = toWorld(e.clientX, e.clientY);
      const s = Math.min(MAX_S, Math.max(MIN_S, v.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))));
      const r = el.getBoundingClientRect();
      setView({ s, cx: w.x - (e.clientX - r.left - size.current.w / 2) / s, cz: w.z - (e.clientY - r.top - size.current.h / 2) / s });
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
    };
  }, [setView]);

  const onRoomClick = (slug: string) => {
    if (dragged.current) return;
    if (roomViewRef.current) return;
    enterRoom(slug);
  };

  /* ----------------------------------------------- live data ---------------------------------------------- */
  const fetchWorld = useCallback(async (): Promise<LiveRoom[] | null> => {
    try {
      const r = await fetch("/api/world", { cache: "no-store" });
      if (!r.ok) return null;
      return ((await r.json()) as { rooms: LiveRoom[] }).rooms;
    } catch {
      return null;
    }
  }, []);
  const applyNet = useCallback(
    (match: (r: LiveRoom) => boolean, net: number) => {
      const r = roomsRef.current.find(match);
      if (!r || r.netVotes === net) return;
      const before = floorsOf(r.netVotes);
      const after = floorsOf(net);
      const next = roomsRef.current.map((x) => (x === r ? { ...x, netVotes: net } : x));
      roomsRef.current = next;
      setRooms(next);
      if (after !== before) {
        setGrowing((g) => ({ ...g, [r.slug]: true }));
        window.setTimeout(() => setGrowing((g) => without(g, r.slug)), 1400);
      }
      if (after > before) toast(`${net} net votes · ${after} floors high — ${r.profile.name} just grew.`, { tone: "gold", action: { label: "Visit", slug: r.slug } });
    },
    [toast],
  );
  const onPlaced = useCallback(
    async (slug?: string) => {
      const fresh = await fetchWorld();
      if (!fresh) return;
      const known = new Set(roomsRef.current.map((r) => r.id));
      const added = fresh.filter((r) => !known.has(r.id));
      roomsRef.current = fresh;
      setRooms(fresh);
      if (!added.length) return;
      const nr = added.find((r) => r.slug === slug) ?? added[0];
      setBuilding((b) => ({ ...b, [nr.slug]: true }));
      window.setTimeout(() => setBuilding((b) => without(b, nr.slug)), BUILD_MS + 200);
      if (!roomViewRef.current && !profileRef.current) {
        const c = centreOf(nr);
        void flyTo({ cx: c.x, cz: c.z, s: Math.max(view.current.s, 2.5) }, 900);
      }
      window.setTimeout(() => toast(`New neighbour moved in: ${nr.profile.name}`, { tone: "teal", action: { label: "Visit", slug: nr.slug }, durationMs: 9000 }), BUILD_MS - 400);
    },
    [fetchWorld, flyTo, toast],
  );
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/events");
    } catch {
      return;
    }
    es.addEventListener("world", (m) => {
      let evt: WorldEvent;
      try {
        evt = JSON.parse((m as MessageEvent).data);
      } catch {
        return;
      }
      worldHub.emit(evt); // C-9: profile plugins listen through useWorld()
      if (evt.type === "room.placed") void onPlaced(typeof evt.payload.slug === "string" ? evt.payload.slug : undefined);
      // C-9: e.g. an admin hid/showed the fictional demo brands: reload the room list (no toast)
      else if (evt.type === "world.refresh")
        void fetchWorld().then((fresh) => {
          if (!fresh) return;
          roomsRef.current = fresh;
          setRooms(fresh);
        });
      else if (evt.type === "room.approved")
        void fetchWorld().then((fresh) => {
          if (!fresh) return;
          roomsRef.current = fresh;
          setRooms(fresh);
        });
      else if (evt.type === "room.voted" && evt.roomId) applyNet((r) => r.id === evt.roomId, Number(evt.payload.netVotes ?? 0));
      else if (evt.type === "toast" && typeof evt.payload.text === "string") toast(evt.payload.text, { tone: TONES[String(evt.payload.tone)] ?? "plain" });
    });
    return () => es?.close();
  }, [applyNet, fetchWorld, onPlaced, toast, worldHub]);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setViewer(d.user ?? null))
      .catch(() => setViewer(null));
  }, []);
  useEffect(() => {
    const r = profile ? bySlug.get(profile.slug) : null;
    document.title = r ? `${r.profile.name} · Vibe Tribe` : "Vibe Tribe — World map";
  }, [profile, bySlug]);

  /* ------------------------------ C-9: plugin profile tabs + actions (useWorld) ------------------------------ */
  const worldApi = useHoloWorldApi({
    rooms,
    viewer,
    enteredSlug: roomView,
    profileSlug: profile?.slug ?? null,
    hub: worldHub,
    enterRoom,
    exitRoom,
    openProfile: (slug, tab) => {
      holoSound.play("open");
      setProfile((p) => ({ slug, tab: tab ?? null, nonce: (p?.nonce ?? 0) + 1, origin: null }));
      syncUrl(slug);
    },
    closeProfile,
    toast,
    refresh: async () => {
      const fresh = await fetchWorld();
      if (!fresh) return;
      roomsRef.current = fresh;
      setRooms(fresh);
    },
    flyToCell: (x, y) => {
      const r = roomsRef.current.find((q) => q.x === x && q.y === y);
      if (r) enterRoom(r.slug);
    },
  });
  const profileExtensions = useProfileExtensions(true);
  useWelcomeBack(rooms, true, toast); // C-9: "N new neighbours since your last visit"

  /* ------------------------------------------------ render ------------------------------------------------ */
  const rv = roomView ? bySlug.get(roomView) : null;
  const pr = profile ? bySlug.get(profile.slug) : null;
  const hub = centreOf({ x: 1, y: 1 });
  const hubC = { x: hub.x - CELL / 2, z: hub.z - CELL / 2 };

  return (
    <div
      ref={rootRef}
      className={`hf-root holo${roomView ? " is-room" : ""}${names ? " show-names" : ""}${phone ? " is-phone" : ""}${highlight ? " is-filtered" : ""}`}
      role="application"
      aria-label="World map"
      data-engine="holo-flat"
    >
      <div className="hf-stage">
        <canvas ref={bgRef} className="hf-bg" aria-hidden />
        <div ref={layerRef} className="hf-layer">
          <div ref={hubRef} className="hf-hub" data-wx={hubC.x} data-wz={hubC.z} aria-hidden>
            <i className="hf-hub-ring r1" />
            <i className="hf-hub-ring r2" />
            <i className="hf-hub-core" />
            <span className="hf-hub-name holo-label">Tribe Center</span>
          </div>
          {rooms.map((r) => {
            const c = centreOf(r);
            const fl = floorsOf(r.netVotes);
            const isGold = gold.has(r.slug);
            return (
              <button
                key={r.slug}
                type="button"
                className={`vt-room hf-room${isGold ? " is-gold" : ""}${building[r.slug] ? " is-building" : ""}${growing[r.slug] ? " is-growing" : ""}${highlight && !highlight.has(r.slug) ? " is-dim" : ""}${roomView === r.slug ? " is-open" : ""}`}
                data-slug={r.slug}
                data-wx={c.x}
                data-wz={c.z}
                style={{ ["--fl" as string]: Math.min(fl, 8) }}
                aria-label={`${r.profile.name}, ${r.profile.category} — enter room`}
                onClick={() => onRoomClick(r.slug)}
                onPointerEnter={(e) => e.pointerType === "mouse" && holoSound.play("hover")}
              >
                <span className="hf-pool" aria-hidden />
                <span className="hf-block" aria-hidden>
                  {Array.from({ length: Math.min(fl, 8) - 1 }, (_, i) => (
                    <i key={i} className="hf-floor" style={{ ["--i" as string]: i + 1 }} />
                  ))}
                  <i className="hf-top" />
                </span>
                <span className="hf-chip" aria-hidden>
                  <b>{r.profile.name}</b>
                  <em>
                    {r.profile.category} · FL {holoTag(fl, 2)}
                  </em>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* C-9: the next launch in the district (click = its profile on the Launch tab) */}
      {!roomView && !profile && (
        <NextLaunchChip
          onOpen={(slug, tab) => {
            holoSound.play("open");
            setProfile((p) => ({ slug, tab, nonce: (p?.nonce ?? 0) + 1, origin: null }));
            syncUrl(slug);
          }}
          subscribe={worldHub.subscribe}
        />
      )}

      <Hud
        rooms={rooms}
        camera={cam}
        soundOn={sound.on}
        onSound={sound.set}
        onZoom={(n) => {
          const v = view.current;
          void flyTo({ ...v, s: v.s * Math.pow(1.6, n) }, 350);
        }}
        onHome={() => void flyTo(homeView(), 800)}
        onOpenRoom={(s) => enterRoom(s)}
        onHighlight={(s) => setHighlight(s ? new Set(s) : null)}
        minimap={null}
        inRoom={!!roomView}
      />

      {rv && <FlatRoomView key={rv.slug} room={rv} gold={gold.has(rv.slug)} onBack={exitRoom} onMainframe={(el) => openProfile(rv.slug, el.getBoundingClientRect())} />}
      {rv && !pr && (
        <Suspense fallback={null}>
          <RoomDoor slug={rv.slug} placement="top" />
        </Suspense>
      )}

      {toasts.length > 0 && (
        <div className="hf-toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`hf-toast holo-glass holo-cut holo-cut-br tone-${t.tone ?? "plain"}`}>
              <span>{t.text}</span>
              {t.action?.slug && (
                <button type="button" className="holo-chip" onClick={() => t.action?.slug && enterRoom(t.action.slug)}>
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {pr && (
        <HoloWorldProvider api={worldApi}>
          <ProfilePanel
          key={pr.slug}
          room={pr}
          origin={profile?.origin ?? null}
          initialTab={profile?.tab}
          tabNonce={profile?.nonce}
          signedIn={viewer === undefined ? undefined : !!viewer}
          onClose={closeProfile}
          onToast={(t) => toast(t)}
          onVoted={(slug, net) => applyNet((r) => r.slug === slug, net)}
          extensions={profileExtensions}
        />
        </HoloWorldProvider>
      )}
    </div>
  );
}

/** The hologram room view: the room art (<img>, natural colours) in a HUD frame, the MAINFRAME hotspot on the
 *  art's own mainframe box (a real button: "Meet the owner of NAME"), Back to map. */
function FlatRoomView({ room, gold, onBack, onMainframe }: { room: LiveRoom; gold: boolean; onBack: () => void; onMainframe: (el: HTMLElement) => void }) {
  const mf = room.mainframe ?? { x: 330, y: 300, w: 80, h: 80 };
  const pct = (n: number) => `${((n / 512) * 100).toFixed(2)}%`;
  const fl = floorsOf(room.netVotes);
  return (
    <section className={`hf-roomview${gold ? " is-gold" : ""}`} aria-label={`${room.profile.name} room`}>
      <div className="hf-holo holo-cut holo-cut-tr">
        <i className="hf-br tl" />
        <i className="hf-br tr" />
        <i className="hf-br bl" />
        <i className="hf-br br" />
        {room.artUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- room art is always an <img> (contract)
          <img className="hf-art" src={room.artUrl} alt={`${room.profile.name} room art`} draggable={false} />
        )}
        <i className="hf-scan" aria-hidden />
        <button
          type="button"
          className="vt-hotspot hf-mainframe"
          style={{ left: pct(mf.x - 8), top: pct(mf.y - 8), width: pct(mf.w + 16), height: pct(mf.h + 16) }}
          aria-label={`Meet the owner of ${room.profile.name}`}
          onClick={(e) => onMainframe(e.currentTarget)}
        >
          <span>Mainframe · meet the owner</span>
        </button>
      </div>
      <div className="hf-roomview-bar">
        <div className="hf-roomview-info holo-glass holo-cut holo-cut-tl">
          <span className="holo-label holo-label-sm holo-dim">Room view · {room.profile.category}</span>
          <strong>{room.profile.name}</strong>
          <span className="holo-label holo-label-sm holo-dim">
            {room.netVotes} votes · FL {holoTag(fl, 2)}
          </span>
        </div>
        <button type="button" className="holo-btn holo-btn-primary holo-cut holo-cut-br" onClick={onBack} aria-label="Back to world map">
          ◂ Back to map
        </button>
      </div>
    </section>
  );
}
