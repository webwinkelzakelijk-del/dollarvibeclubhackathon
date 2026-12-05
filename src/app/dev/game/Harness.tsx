"use client";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WorldContext } from "@/extensions/world-context";
import { EXTENSIONS } from "@/extensions/registry";
import type { CameraState, HudDock, Viewer, WorldApi } from "@/extensions/types";
import type { WorldEvent } from "@/lib/events";
import type { LiveRoom } from "@/lib/rooms";
import { cellTop, roomArtBox, TILE_H, TILE_W } from "@/lib/iso";
import { PLAZA_CELLS } from "@/lib/room-template";
import { daylightAt } from "@/features/game/time";

/**
 * DEV HARNESS for Lane F (game) — a minimal stand-in for Lane C's world host so the game slots
 * can be developed and screenshotted. Not the product UI.
 */
type Toast = { id: number; message: string; tone: string };

const DOCKS: Record<HudDock, string> = {
  "top-left": "top-3 left-3 items-start",
  "top-right": "top-3 right-3 items-end",
  "bottom-left": "bottom-3 left-3 items-start",
  "bottom-right": "bottom-3 right-3 items-end",
  "bottom-center": "bottom-3 left-1/2 -translate-x-1/2 items-center",
  left: "left-3 top-1/2 -translate-y-1/2 items-start",
  right: "right-3 top-1/2 -translate-y-1/2 items-end",
};

function Slab({ x, y }: { x: number; y: number }) {
  const t = cellTop(x, y);
  const h = 26;
  const L = { x: t.x - TILE_W / 2, y: t.y + TILE_H / 2 };
  const B = { x: t.x, y: t.y + TILE_H };
  const R = { x: t.x + TILE_W / 2, y: t.y + TILE_H / 2 };
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width="1" height="1" aria-hidden>
      <polygon points={`${L.x},${L.y} ${B.x},${B.y} ${B.x},${B.y + h} ${L.x},${L.y + h}`} fill="#6f7f8f" stroke="#10151D" strokeWidth="1.5" />
      <polygon points={`${B.x},${B.y} ${R.x},${R.y} ${R.x},${R.y + h} ${B.x},${B.y + h}`} fill="#56657a" stroke="#10151D" strokeWidth="1.5" />
      <polygon points={`${L.x},${L.y + h} ${B.x},${B.y + h} ${B.x},${B.y + h + 22} ${L.x},${L.y + h + 22}`} fill="#7a5a3c" stroke="#10151D" strokeWidth="1.5" />
      <polygon points={`${B.x},${B.y + h} ${R.x},${R.y + h} ${R.x},${R.y + h + 22} ${B.x},${B.y + h + 22}`} fill="#634830" stroke="#10151D" strokeWidth="1.5" />
    </svg>
  );
}

function Plaza() {
  const pts = (x: number, y: number) => {
    const t = cellTop(x, y);
    return `${t.x},${t.y} ${t.x + TILE_W / 2},${t.y + TILE_H / 2} ${t.x},${t.y + TILE_H} ${t.x - TILE_W / 2},${t.y + TILE_H / 2}`;
  };
  const c = cellTop(1, 1);
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width="1" height="1" aria-hidden>
      {PLAZA_CELLS.map(([x, y]) => (
        <polygon key={`${x}${y}`} points={pts(x, y)} fill="#E9DFC9" stroke="#bfb39a" strokeWidth="2" />
      ))}
      <ellipse cx={c.x} cy={c.y} rx="70" ry="35" fill="#d8ccb2" stroke="#F2C06B" strokeWidth="3" />
      <text x={c.x} y={c.y + 6} textAnchor="middle" fontSize="18" fontWeight="800" fill="#10151D">TRIBE CENTER</text>
    </svg>
  );
}

export default function Harness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [cam, setCam] = useState<CameraState>(() => ({ x: 0, y: 220, zoom: window.innerWidth < 640 ? 0.32 : 0.62 }));
  const [animate, setAnimate] = useState(false);
  const [entered, setEntered] = useState<string | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [hl, setHl] = useState<string[] | null>(null);
  const [dayOverride, setDayOverride] = useState<number | null>(null);
  const daylight = dayOverride ?? daylightAt(new Date().getHours() + new Date().getMinutes() / 60);
  const camRef = useRef(cam);
  useLayoutEffect(() => {
    camRef.current = cam;
  }, [cam]);
  const camSubs = useRef(new Set<(c: CameraState) => void>());
  const evSubs = useRef(new Set<(e: WorldEvent) => void>());
  const viewportRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/world").then((r) => r.json());
    setRooms(r.rooms ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setViewer(d.user ?? null))
      .catch(() => {});
  }, [refresh]);
  useEffect(() => {
    for (const f of camSubs.current) f(cam);
  }, [cam]);
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("world", (m) => {
      try {
        const e = JSON.parse((m as MessageEvent).data) as WorldEvent;
        for (const f of evSubs.current) f(e);
      } catch {}
    });
    // Dev only: inject a fake world event (e.g. Lane J's chat.message) from the console / Playwright.
    (window as unknown as { __vtEmit?: (e: Partial<WorldEvent>) => void }).__vtEmit = (e) => {
      for (const f of evSubs.current) f({ id: 0, roomId: null, payload: {}, createdAt: new Date().toISOString(), type: "x", ...e });
    };
    return () => es.close();
  }, []);

  const toast = useCallback<WorldApi["toast"]>((message, opts) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, message, tone: opts?.tone ?? "info" }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.durationMs ?? 3200);
  }, []);

  const screenToWorld = useCallback((cx: number, cy: number) => {
    const c = camRef.current;
    return { x: (cx - window.innerWidth / 2) / c.zoom + c.x, y: (cy - window.innerHeight / 2) / c.zoom + c.y };
  }, []);

  const api: WorldApi = useMemo(
    () => ({
      rooms,
      roomBySlug: (slug) => rooms.find((r) => r.slug === slug),
      viewer,
      refresh,
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => {
          setAnimate(!!o?.animate);
          setCam((c) => ({ x, y, zoom: o?.zoom ?? c.zoom }));
        },
        focusCell: (x, y, o) => {
          const p = cellTop(x + 0.5, y + 0.5);
          setAnimate(o?.animate ?? true);
          setCam((c) => ({ x: p.x, y: p.y - 40, zoom: o?.zoom ?? Math.max(c.zoom, 0.9) }));
        },
        zoomTo: (zoom) => setCam((c) => ({ ...c, zoom })),
        onChange: (cb) => {
          camSubs.current.add(cb);
          return () => void camSubs.current.delete(cb);
        },
        screenToWorld,
      },
      enteredSlug: entered,
      profileSlug: profile,
      enterRoom: (slug) => {
        const r = rooms.find((x) => x.slug === slug);
        setEntered(slug);
        if (r) {
          const p = cellTop(r.x + 0.5, r.y + 0.5);
          setAnimate(true);
          setCam({ x: p.x, y: p.y - 60, zoom: window.innerWidth < 640 ? 1.1 : 1.5 });
        }
      },
      exitRoom: () => setEntered(null),
      openProfile: (slug) => setProfile(slug),
      closeProfile: () => setProfile(null),
      onWorldEvent: (cb) => {
        evSubs.current.add(cb);
        return () => void evSubs.current.delete(cb);
      },
      toast,
      highlight: setHl,
      daylight,
      setDaylightOverride: setDayOverride,
    }),
    [rooms, viewer, refresh, entered, profile, toast, screenToWorld, daylight],
  );

  // Pan (drag), zoom (wheel / pinch). Tap on a room = enter (onClick, so plugins can intercept in capture).
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.zoom };
      drag.current = null;
    } else drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
    setAnimate(false);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const z = Math.min(2.5, Math.max(0.2, (pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d));
      setCam((c) => ({ ...c, zoom: z }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    setCam((c) => ({ ...c, x: d.cx - (e.clientX - d.x) / c.zoom, y: d.cy - (e.clientY - d.y) / c.zoom }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    drag.current = null;
  };
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setAnimate(false);
      setCam((c) => ({ ...c, zoom: Math.min(2.5, Math.max(0.2, c.zoom * Math.exp(-e.deltaY * 0.0015))) }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const sorted = useMemo(() => [...rooms].sort((a, b) => a.x + a.y - (b.x + b.y)), [rooms]);
  const profRoom = profile ? rooms.find((r) => r.slug === profile) : null;
  const docks = new Map<HudDock, typeof EXTENSIONS>();
  for (const x of EXTENSIONS) if (x.Hud) docks.set(x.hudDock ?? "top-right", [...(docks.get(x.hudDock ?? "top-right") ?? []), x]);

  return (
    <WorldContext.Provider value={api}>
      <main className="fixed inset-0 overflow-hidden bg-[#10151D] text-[#F4F1E9]">
        <div
          ref={viewportRef}
          className="absolute inset-0 touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            data-stage
            className="absolute left-0 top-0"
            style={{
              transform: `translate(${-cam.x * cam.zoom}px, ${-cam.y * cam.zoom}px) scale(${cam.zoom})`,
              transformOrigin: "0 0",
              left: "50%",
              top: "50%",
              transition: animate ? "transform .6s cubic-bezier(.2,.8,.2,1)" : "none",
            }}
          >
            {PLAZA_CELLS.map(([x, y]) => (
              <Slab key={`p${x}${y}`} x={x} y={y} />
            ))}
            {sorted.map((r) => (
              <Slab key={`s${r.slug}`} x={r.x} y={r.y} />
            ))}
            <Plaza />
            {EXTENSIONS.map((x) => (x.GroundLayer ? <x.GroundLayer key={x.id} /> : null))}
            {sorted.map((r) => {
              const b = roomArtBox(r.x, r.y);
              const mf = r.mainframe;
              const s = TILE_W / 512;
              return (
                <Fragment key={r.slug}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={r.artUrl}
                    alt={r.profile.name}
                    draggable={false}
                    style={{
                      pointerEvents: "none",
                      position: "absolute",
                      left: b.left,
                      top: b.top,
                      width: b.width,
                      height: b.height,
                      maxWidth: "none",
                      filter: hl?.includes(r.slug) ? "drop-shadow(0 0 12px #F2C06B)" : undefined,
                    }}
                  />
                  <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width="1" height="1">
                    <polygon
                      data-room-hit={r.slug}
                      points={(() => {
                        const t = cellTop(r.x, r.y);
                        return `${t.x},${t.y} ${t.x + TILE_W / 2},${t.y + TILE_H / 2} ${t.x},${t.y + TILE_H} ${t.x - TILE_W / 2},${t.y + TILE_H / 2}`;
                      })()}
                      fill="transparent"
                      style={{ cursor: "pointer", pointerEvents: "all" }}
                      onClick={() => api.enterRoom(r.slug)}
                    />
                  </svg>
                  {entered === r.slug ? (
                    <button
                      aria-label={`Meet ${r.profile.ownerName}`}
                      onClick={() => setProfile(r.slug)}
                      style={{ position: "absolute", left: b.left + mf.x * s, top: b.top + mf.y * s, width: mf.w * s, height: mf.h * s, borderRadius: 6, outline: "2px dashed #F2C06B" }}
                    />
                  ) : null}
                  <div style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, pointerEvents: "none" }}>
                    {EXTENSIONS.map((x) => (x.TileOverlay ? <x.TileOverlay key={x.id} room={r} /> : null))}
                  </div>
                </Fragment>
              );
            })}
            {EXTENSIONS.map((x) => (x.ActorsLayer ? <x.ActorsLayer key={x.id} /> : null))}
            {EXTENSIONS.map((x) => (x.SkyLayer ? <x.SkyLayer key={x.id} /> : null))}
          </div>
        </div>
        {/* stand-in for the host's day/night grade */}
        <div className="pointer-events-none fixed inset-0" style={{ background: "#1b2a5c", mixBlendMode: "multiply", opacity: (1 - daylight) * 0.45, transition: "opacity .6s" }} />
        <div className="pointer-events-none fixed inset-0">{EXTENSIONS.map((x) => (x.ScreenOverlay ? <x.ScreenOverlay key={x.id} /> : null))}</div>
        <div className="pointer-events-none fixed left-3 top-3 rounded-xl border border-[#F4F1E9]/15 bg-[#121a2c]/85 px-3 py-2 text-xs">
          <b className="text-[#F2C06B]">Lane F dev harness</b> · {viewer ? `signed in as ${viewer.displayName}` : "guest"}
          {entered ? (
            <button className="pointer-events-auto ml-2 rounded bg-white/10 px-2" onClick={() => setEntered(null)}>
              Exit room
            </button>
          ) : null}
        </div>
        {[...docks.entries()].map(([dock, xs]) => (
          <div key={dock} className={`pointer-events-none fixed z-40 flex flex-col gap-2 ${DOCKS[dock]}`}>
            {xs.map((x) => (x.Hud ? <x.Hud key={x.id} /> : null))}
          </div>
        ))}
        {profRoom ? (
          <div className="fixed inset-x-3 top-14 z-50 mx-auto max-w-md rounded-3xl bg-[#F4F1E9] p-5 text-[#10151D] shadow-2xl">
            <button className="float-right text-xl" onClick={() => setProfile(null)} aria-label="Close profile">
              ×
            </button>
            <h2 className="text-xl font-bold">{profRoom.profile.name}</h2>
            <p className="text-sm">{profRoom.profile.tagline}</p>
            <p className="mt-2 text-xs opacity-70">{profRoom.profile.story}</p>
          </div>
        ) : null}
        <div className="pointer-events-none fixed left-1/2 top-16 z-[80] flex -translate-x-1/2 flex-col items-center gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${t.tone === "celebrate" ? "bg-[#F2C06B] text-[#10151D]" : t.tone === "success" ? "bg-[#72C6BD] text-[#10151D]" : "bg-[#121a2c] text-[#F4F1E9]"}`}
            >
              {t.message}
            </div>
          ))}
        </div>
      </main>
    </WorldContext.Provider>
  );
}
