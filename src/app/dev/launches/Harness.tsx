"use client";
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect -- dev-only harness, not shipped UI */
/**
 * DEV HARNESS for Lane G - a minimal stand-in for Lane C's world host so the launches plugin
 * can be seen and screenshotted. Not used in production UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { WorldContext } from "@/extensions/world-context";
import { EXTENSIONS } from "@/extensions/registry";
import type { CameraState, HudDock, Viewer, WorldApi } from "@/extensions/types";
import type { LiveRoom } from "@/lib/rooms";
import type { WorldEvent } from "@/lib/events";
import { cellCenter, depth, roomArtBox, worldToCell } from "@/lib/iso";

type Toast = { id: number; message: string; tone: string };

const DOCKS: Record<HudDock, CSSProperties> = {
  "top-left": { top: 12, left: 12 },
  "top-right": { top: 12, right: 12 },
  "bottom-left": { bottom: 12, left: 12 },
  "bottom-right": { bottom: 12, right: 12 },
  "bottom-center": { bottom: 12, left: "50%", transform: "translateX(-50%)" },
  left: { top: "50%", left: 12, transform: "translateY(-50%)" },
  right: { top: "50%", right: 12, transform: "translateY(-50%)" },
};

export default function Harness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [cam, setCam] = useState<CameraState>({ x: 0, y: 128, zoom: 0.8 });
  const [animate, setAnimate] = useState(false);
  const [profile, setProfile] = useState<{ slug: string; tab?: string } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const camRef = useRef(cam);
  camRef.current = cam;
  const camListeners = useRef(new Set<(c: CameraState) => void>());
  const evListeners = useRef(new Set<(e: WorldEvent) => void>());
  const stageRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/world", { cache: "no-store" }).then((r) => r.json());
    setRooms(r.rooms ?? []);
  }, []);
  useEffect(() => {
    void refresh();
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setViewer(d.user ?? null));
    const q = new URLSearchParams(window.location.search);
    if (q.get("profile")) setProfile({ slug: q.get("profile")!, tab: q.get("tab") ?? undefined });
    if (q.get("zoom")) setCam((c) => ({ ...c, zoom: Number(q.get("zoom")) }));
  }, [refresh]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("world", (m) => {
      try {
        const e = JSON.parse((m as MessageEvent).data) as WorldEvent;
        evListeners.current.forEach((l) => l(e));
      } catch {}
    });
    return () => es.close();
  }, []);

  useEffect(() => {
    camListeners.current.forEach((l) => l(cam));
  }, [cam]);

  const setCamera = useCallback((next: CameraState, anim = false) => {
    setAnimate(anim);
    setCam(next);
  }, []);

  const api = useMemo<WorldApi>(
    () => ({
      rooms,
      roomBySlug: (s) => rooms.find((r) => r.slug === s),
      viewer,
      refresh,
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => setCamera({ x, y, zoom: o?.zoom ?? camRef.current.zoom }, o?.animate),
        focusCell: (x, y, o) => {
          const c = cellCenter(x, y);
          setCamera({ x: c.x, y: c.y - 60, zoom: o?.zoom ?? Math.max(camRef.current.zoom, 0.9) }, o?.animate ?? true);
        },
        zoomTo: (z) => setCamera({ ...camRef.current, zoom: z }, true),
        onChange: (cb) => {
          camListeners.current.add(cb);
          return () => void camListeners.current.delete(cb);
        },
        screenToWorld: (cx, cy) => {
          const c = camRef.current;
          return { x: (cx - window.innerWidth / 2) / c.zoom + c.x, y: (cy - window.innerHeight / 2) / c.zoom + c.y };
        },
      },
      enteredSlug: null,
      profileSlug: profile?.slug ?? null,
      enterRoom: () => {},
      exitRoom: () => {},
      openProfile: (slug, tab) => setProfile({ slug, tab }),
      closeProfile: () => setProfile(null),
      onWorldEvent: (cb) => {
        evListeners.current.add(cb);
        return () => void evListeners.current.delete(cb);
      },
      toast: (message, o) => {
        const id = Math.random();
        setToasts((t) => [...t.slice(-2), { id, message, tone: o?.tone ?? "info" }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), o?.durationMs ?? 3500);
      },
      highlight: () => {},
    }),
    [rooms, viewer, refresh, profile, setCamera],
  );

  // Pan (drag) + zoom (wheel / pinch-ish).
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setCamera({ x: d.cx - (e.clientX - d.x) / cam.zoom, y: d.cy - (e.clientY - d.y) / cam.zoom, zoom: cam.zoom });
  };
  const onWheel = (e: React.WheelEvent) => {
    setCamera({ ...cam, zoom: Math.min(2.5, Math.max(0.25, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) });
  };

  const sorted = [...rooms].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y));
  const profileRoom = profile ? rooms.find((r) => r.slug === profile.slug) : undefined;
  const tabs = [{ id: "overview", label: "Overview" }, ...EXTENSIONS.flatMap((x) => x.profileTabs ?? [])];
  const activeTab = profile?.tab && tabs.some((t) => t.id === profile.tab) ? profile.tab : "overview";

  return (
    <WorldContext.Provider value={api}>
      <main className="fixed inset-0 overflow-hidden bg-[#10151D] text-[#F4F1E9]" style={{ touchAction: "none" }}>
        <div className="absolute inset-0" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => (drag.current = null)} onWheel={onWheel}>
          <div
            ref={stageRef}
            className="absolute left-0 top-0"
            style={{
              transform: `translate(calc(50vw - ${cam.x * cam.zoom}px), calc(50vh - ${cam.y * cam.zoom}px)) scale(${cam.zoom})`,
              transformOrigin: "0 0",
              transition: animate ? "transform 600ms cubic-bezier(.2,.8,.2,1)" : "none",
            }}
          >
            {EXTENSIONS.map((x) => x.GroundLayer && <x.GroundLayer key={`g-${x.id}`} />)}
            {/* plaza diamond */}
            <svg className="absolute" style={{ left: -256, top: 0, overflow: "visible" }} width={512} height={256}>
              <polygon points="256,0 512,128 256,256 0,128" fill="#1a2330" stroke="#F4F1E9" strokeWidth="2" />
              <text x="256" y="134" textAnchor="middle" fill="#F2C06B" fontSize="18" fontWeight="700" letterSpacing="4">TRIBE CENTER</text>
            </svg>
            {sorted.map((r) => {
              const b = roomArtBox(r.x, r.y);
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={r.slug}
                  src={r.artUrl}
                  alt={r.profile.name}
                  draggable={false}
                  onClick={() => setProfile({ slug: r.slug })}
                  className="absolute max-w-none cursor-pointer select-none"
                  style={{ left: b.left, top: b.top, width: b.width, height: b.height }}
                />
              );
            })}
            {sorted.map((r) => {
              const b = roomArtBox(r.x, r.y);
              // Mirrors Lane C's host: each room's overlays live in a box at its art box.
              return (
                <div key={`t-${r.slug}`} className="pointer-events-none absolute" style={{ left: b.left, top: b.top, width: b.width, height: b.height }}>
                  {EXTENSIONS.map((x) => x.TileOverlay && <x.TileOverlay key={x.id} room={r} />)}
                </div>
              );
            })}
            {EXTENSIONS.map((x) => x.ActorsLayer && <x.ActorsLayer key={`a-${x.id}`} />)}
            {EXTENSIONS.map((x) => x.SkyLayer && <x.SkyLayer key={`s-${x.id}`} />)}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-0">{EXTENSIONS.map((x) => x.ScreenOverlay && <x.ScreenOverlay key={`o-${x.id}`} />)}</div>
        {EXTENSIONS.map(
          (x) =>
            x.Hud && (
              <div key={`h-${x.id}`} className="absolute z-20" style={DOCKS[x.hudDock ?? "top-right"]}>
                <x.Hud />
              </div>
            ),
        )}
        <DevLogin viewer={viewer} onChange={setViewer} />

        {profile && profileRoom && (
          <div className="absolute inset-x-0 bottom-0 z-30 max-h-[78vh] overflow-y-auto rounded-t-3xl border-t-2 border-[#F4F1E9] bg-[#141b25] p-5 sm:inset-x-auto sm:right-4 sm:top-20 sm:bottom-4 sm:w-[560px] sm:rounded-3xl sm:border-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#72C6BD]">{profileRoom.profile.category}</p>
                <h2 className="text-2xl font-bold">{profileRoom.profile.name}</h2>
                <p className="text-sm text-[#F4F1E9]/70">{profileRoom.profile.tagline}</p>
              </div>
              <button className="h-10 w-10 rounded-full text-2xl hover:bg-white/10" onClick={() => setProfile(null)} aria-label="Close">
                ×
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">{EXTENSIONS.map((x) => x.ProfileActions && <x.ProfileActions key={`pa-${x.id}`} room={profileRoom} />)}</div>
            <div className="mt-4 flex gap-1 border-b border-[#566675]">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setProfile({ slug: profileRoom.slug, tab: t.id })}
                  className={`px-3 py-2 text-sm font-semibold ${activeTab === t.id ? "border-b-2 border-[#F2C06B] text-[#F2C06B]" : "text-[#F4F1E9]/60"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="pt-5">
              {activeTab === "overview" ? (
                <p className="text-sm leading-relaxed text-[#F4F1E9]/80">{profileRoom.profile.story}</p>
              ) : (
                (() => {
                  const T = EXTENSIONS.flatMap((x) => x.profileTabs ?? []).find((t) => t.id === activeTab)!;
                  return <T.Component room={profileRoom} />;
                })()
              )}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-40 flex flex-col items-center gap-2">
          {toasts.map((t) => (
            <div key={t.id} className={`rounded-xl border-2 px-4 py-2 text-sm font-semibold shadow-lg ${t.tone === "celebrate" ? "border-[#F2C06B] bg-[#F2C06B] text-[#10151D]" : "border-[#F4F1E9] bg-[#10151D]"}`}>
              {t.message}
            </div>
          ))}
        </div>
        <p className="pointer-events-none absolute bottom-2 left-3 text-[10px] text-[#F4F1E9]/30">
          Lane G dev harness · cell {(() => { const c = worldToCell(cam.x, cam.y); return `${c.x.toFixed(1)},${c.y.toFixed(1)}`; })()} · zoom {cam.zoom.toFixed(2)}
        </p>
      </main>
    </WorldContext.Provider>
  );
}

function DevLogin({ viewer, onChange }: { viewer: Viewer; onChange: (v: Viewer) => void }) {
  const [u, setU] = useState("tommy");
  const login = async () => {
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: "vibetribe-demo" }) });
    if (r.ok) window.location.reload();
  };
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onChange(null);
    window.location.reload();
  };
  return (
    <div className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg bg-black/40 px-2 py-1 text-[11px] text-[#F4F1E9]/70">
      {viewer ? (
        <>
          <span>
            {viewer.username} ({viewer.role})
          </span>
          <button className="underline" onClick={logout}>
            logout
          </button>
        </>
      ) : (
        <>
          <input value={u} onChange={(e) => setU(e.target.value)} className="w-16 bg-transparent outline-none" aria-label="dev user" />
          <button className="underline" onClick={login}>
            dev login
          </button>
        </>
      )}
    </div>
  );
}
