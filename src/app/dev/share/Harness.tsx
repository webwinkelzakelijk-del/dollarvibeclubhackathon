"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CameraState, WorldApi } from "@/extensions/types";
import { WorldContext } from "@/extensions/world-context";
import { extension } from "@/extensions/share";
import type { LiveRoom } from "@/lib/rooms";
import type { WorldEvent } from "@/lib/events";
import { cellTop, depth, roomArtBox } from "@/lib/iso";

/**
 * Minimal WorldContext host: fetch /api/world, pannable/zoomable stage positioned with iso.ts,
 * rooms as <img>, one EventSource feeding onWorldEvent, a toast, a profile sheet with ProfileActions.
 * ?open=share|qr|embed|snap|world&slug=<slug> auto-opens a modal (for screenshots).
 */
export function Harness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [cam, setCam] = useState<CameraState>({ x: 0, y: 140, zoom: 0.8 });
  const camRef = useRef(cam);
  useEffect(() => {
    camRef.current = cam;
  }, [cam]);
  const camSubs = useRef(new Set<(c: CameraState) => void>());
  const evtSubs = useRef(new Set<(e: WorldEvent) => void>());
  const [profileSlug, setProfileSlug] = useState<string | null>(null);
  const vpKey = useSyncExternalStore(
    (cb) => {
      window.addEventListener("resize", cb);
      return () => window.removeEventListener("resize", cb);
    },
    () => `${window.innerWidth}x${window.innerHeight}`,
    () => "0x0",
  );
  const [vw, vh] = vpKey.split("x").map(Number);
  const vp = { w: vw, h: vh };
  const [toasts, setToasts] = useState<{ id: number; m: string }[]>([]);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/world").then((r) => r.json());
    setRooms(r.rooms);
    const slug = new URLSearchParams(location.search).get("slug");
    if (slug) setProfileSlug((cur) => cur ?? slug);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- dev harness: initial fetch
  useEffect(() => void refresh(), [refresh]);
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("world", (m) => {
      const e = JSON.parse((m as MessageEvent).data) as WorldEvent;
      evtSubs.current.forEach((cb) => cb(e));
      if (e.type.startsWith("room.")) void refresh();
    });
    return () => es.close();
  }, [refresh]);
  useEffect(() => camSubs.current.forEach((cb) => cb(cam)), [cam]);

  const api: WorldApi = useMemo(
    () => ({
      rooms,
      roomBySlug: (s) => rooms.find((r) => r.slug === s),
      viewer: null,
      refresh,
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => setCam((c) => ({ x, y, zoom: o?.zoom ?? c.zoom })),
        focusCell: (x, y, o) => {
          const t = cellTop(x, y);
          setCam((c) => ({ x: t.x, y: t.y + 64, zoom: o?.zoom ?? c.zoom }));
        },
        zoomTo: (zoom) => setCam((c) => ({ ...c, zoom })),
        onChange: (cb) => {
          camSubs.current.add(cb);
          return () => void camSubs.current.delete(cb);
        },
        screenToWorld: (sx, sy) => {
          const c = camRef.current;
          return { x: (sx - window.innerWidth / 2) / c.zoom + c.x, y: (sy - window.innerHeight / 2) / c.zoom + c.y };
        },
      },
      enteredSlug: null,
      profileSlug,
      enterRoom: () => {},
      exitRoom: () => {},
      openProfile: (s) => setProfileSlug(s),
      closeProfile: () => setProfileSlug(null),
      onWorldEvent: (cb) => {
        evtSubs.current.add(cb);
        return () => void evtSubs.current.delete(cb);
      },
      toast: (m) => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t, { id, m }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
      },
      highlight: () => {},
    }),
    [rooms, refresh, profileSlug],
  );

  // auto-open for screenshots
  useEffect(() => {
    const open = new URLSearchParams(location.search).get("open");
    if (!open || !rooms.length) return;
    const t = setTimeout(() => document.querySelector<HTMLElement>(`[data-share="${open}"]`)?.click(), 400);
    return () => clearTimeout(t);
  }, [rooms.length]);

  // pan + zoom
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const room = profileSlug ? rooms.find((r) => r.slug === profileSlug) : undefined;
  const { Hud, ProfileActions } = extension;
  const plaza = [cellTop(0, 0), cellTop(2, 0), cellTop(2, 2), cellTop(0, 2)].map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <WorldContext.Provider value={api}>
      <div
        style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#10151D", touchAction: "none", cursor: "grab" }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setCam((c) => ({ ...c, x: d.cx - (e.clientX - d.x) / c.zoom, y: d.cy - (e.clientY - d.y) / c.zoom }));
        }}
        onPointerUp={() => (drag.current = null)}
        onWheel={(e) => setCam((c) => ({ ...c, zoom: Math.min(3, Math.max(0.25, c.zoom * (e.deltaY > 0 ? 0.9 : 1.1))) }))}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transformOrigin: "0 0",
            transform: `translate(${vp.w / 2 - cam.x * cam.zoom}px, ${vp.h / 2 - cam.y * cam.zoom}px) scale(${cam.zoom})`,
          }}
        >
          <svg style={{ position: "absolute", left: -256, top: 0, overflow: "visible" }} width={512} height={256} viewBox="-256 0 512 256">
            <polygon points={plaza} fill="#D8CDB9" stroke="#10151D" strokeWidth={3} />
          </svg>
          {[...rooms]
            .sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y))
            .map((r) => {
              const b = roomArtBox(r.x, r.y);
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={r.id}
                  src={r.artUrl}
                  alt={r.profile.name}
                  draggable={false}
                  onClick={() => setProfileSlug(r.slug)}
                  style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, maxWidth: "none", cursor: "pointer" }}
                />
              );
            })}
        </div>
      </div>

      {Hud && (
        <div style={{ position: "fixed", right: 16, bottom: room ? "calc(46dvh + 16px)" : 16, zIndex: 40 }}>
          <Hud />
        </div>
      )}

      {room && ProfileActions && (
        <section
          style={{ position: "fixed", left: 0, right: 0, bottom: 0, maxHeight: "46dvh", zIndex: 30, background: "#F4F1E9", color: "#10151D", borderRadius: "22px 22px 0 0", padding: 20, boxShadow: "0 -20px 60px rgba(0,0,0,.45)" }}
        >
          <div style={{ maxWidth: 720, margin: "0 auto" }}>
            <div style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", color: "#9a6d1f", fontWeight: 700 }}>{room.profile.category}</div>
            <h1 style={{ fontSize: 28, fontWeight: 800, margin: "4px 0" }}>{room.profile.name}</h1>
            <p style={{ opacity: 0.75, marginBottom: 14 }}>{room.profile.tagline}</p>
            <div style={{ background: "#10151D", padding: 10, borderRadius: 16, display: "inline-block" }}>
              <ProfileActions room={room} />
            </div>
            <button type="button" onClick={() => setProfileSlug(null)} style={{ marginLeft: 12, textDecoration: "underline" }}>
              Close
            </button>
          </div>
        </section>
      )}

      <div style={{ position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)", zIndex: 100, display: "grid", gap: 8 }}>
        {toasts.map((t) => (
          <div key={t.id} style={{ background: "#10151D", border: "1.5px solid #72C6BD", color: "#F4F1E9", padding: "10px 16px", borderRadius: 14, fontWeight: 600 }}>
            {t.m}
          </div>
        ))}
      </div>
      <div style={{ position: "fixed", top: 12, left: 12, color: "#F2C06B", fontSize: 12, fontWeight: 700, letterSpacing: ".12em" }}>DEV · SHARE HARNESS</div>
    </WorldContext.Provider>
  );
}
