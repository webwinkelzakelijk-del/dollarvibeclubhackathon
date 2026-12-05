"use client";
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect -- dev-only harness */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WorldContext } from "@/extensions/world-context";
import type { CameraState, Viewer, WorldApi } from "@/extensions/types";
import type { LiveRoom } from "@/lib/rooms";
import type { WorldEvent } from "@/lib/events";
import { cellCenter, plazaArtBox, roomArtBox, worldToCell } from "@/lib/iso";
import { extension } from "@/extensions/community";

/**
 * Minimal WorldContext for developing the community plugin without Lane C's host:
 * pannable/zoomable iso stage, rooms as <img>, one EventSource feeding onWorldEvent,
 * a toast, a bare profile overlay that renders our tabs + ProfileActions, and our Hud.
 */
export function DevHarness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [cam, setCam] = useState<CameraState>({ x: 0, y: 128, zoom: 0.8 });
  const [entered, setEntered] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ slug: string; tab: string } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; tone?: string }[]>([]);
  const [animate, setAnimate] = useState(false);
  const camRef = useRef(cam);
  camRef.current = cam;
  const camListeners = useRef(new Set<(c: CameraState) => void>());
  const eventListeners = useRef(new Set<(e: WorldEvent) => void>());
  const vpRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const [w, me] = await Promise.all([fetch("/api/world").then((r) => r.json()), fetch("/api/auth/me").then((r) => r.json())]);
    setRooms(w.rooms ?? []);
    setViewer(me.user ?? null);
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // ?enter=<slug>&tab=<tab> for screenshots / Playwright
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current || !rooms.length) return;
    booted.current = true;
    const sp = new URLSearchParams(window.location.search);
    const s = sp.get("enter");
    const r = rooms.find((x) => x.slug === s);
    if (r) {
      setEntered(r.slug);
      const c = cellCenter(r.x, r.y);
      setCam({ x: c.x, y: c.y - 40, zoom: Number(sp.get("zoom")) || 1.4 });
      if (sp.get("tab")) setProfile({ slug: r.slug, tab: sp.get("tab")! });
    } else if (sp.get("zoom")) setCam((c) => ({ ...c, zoom: Number(sp.get("zoom")) }));
  }, [rooms]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("world", (m) => {
      try {
        const e = JSON.parse((m as MessageEvent).data) as WorldEvent;
        eventListeners.current.forEach((cb) => cb(e));
      } catch {}
    });
    return () => es.close();
  }, []);

  const setCamera = useCallback((c: CameraState, anim = false) => {
    setAnimate(anim);
    setCam(c);
    camListeners.current.forEach((l) => l(c));
  }, []);

  const toast = useCallback<WorldApi["toast"]>((text, opts) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone: opts?.tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.durationMs ?? 4000);
  }, []);

  const api = useMemo<WorldApi>(
    () => ({
      rooms,
      roomBySlug: (s) => rooms.find((r) => r.slug === s),
      viewer,
      refresh,
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => setCamera({ x, y, zoom: o?.zoom ?? camRef.current.zoom }, o?.animate ?? true),
        focusCell: (x, y, o) => {
          const c = cellCenter(x, y);
          setCamera({ x: c.x, y: c.y - 40, zoom: o?.zoom ?? 1.6 }, o?.animate ?? true);
        },
        zoomTo: (z) => setCamera({ ...camRef.current, zoom: z }, true),
        onChange: (cb) => {
          camListeners.current.add(cb);
          return () => camListeners.current.delete(cb);
        },
        screenToWorld: (cx, cy) => {
          const vp = vpRef.current!.getBoundingClientRect();
          const c = camRef.current;
          return { x: (cx - vp.left - vp.width / 2) / c.zoom + c.x, y: (cy - vp.top - vp.height / 2) / c.zoom + c.y };
        },
      },
      enteredSlug: entered,
      profileSlug: profile?.slug ?? null,
      enterRoom: (s) => {
        const r = rooms.find((x) => x.slug === s);
        setEntered(s);
        if (r) {
          const c = cellCenter(r.x, r.y);
          setCamera({ x: c.x, y: c.y - 40, zoom: 1.6 }, true);
        }
      },
      exitRoom: () => setEntered(null),
      openProfile: (s, tab) => setProfile({ slug: s, tab: tab ?? "guestbook" }),
      closeProfile: () => setProfile(null),
      onWorldEvent: (cb) => {
        eventListeners.current.add(cb);
        return () => eventListeners.current.delete(cb);
      },
      toast,
      highlight: () => {},
    }),
    [rooms, viewer, refresh, entered, profile, setCamera, toast],
  );

  // drag to pan, wheel to zoom
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
    if (d.moved) setCamera({ x: d.cx - (e.clientX - d.x) / cam.zoom, y: d.cy - (e.clientY - d.y) / cam.zoom, zoom: cam.zoom });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) {
      const w = api.camera.screenToWorld(e.clientX, e.clientY);
      const c = worldToCell(w.x, w.y);
      const r = rooms.find((x) => x.x === Math.floor(c.x) && x.y === Math.floor(c.y));
      if (r) {
        if (entered === r.slug) setProfile({ slug: r.slug, tab: "guestbook" });
        else api.enterRoom(r.slug);
      }
    }
  };
  const onWheel = (e: React.WheelEvent) => setCamera({ ...cam, zoom: Math.min(3, Math.max(0.25, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))) });

  const plaza = plazaArtBox();
  const profileRoom = profile ? rooms.find((r) => r.slug === profile.slug) : null;
  const ext = extension;
  return (
    <WorldContext.Provider value={api}>
      <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#10151D", color: "#F4F1E9", touchAction: "none", userSelect: "none" }}>
        <div
          ref={vpRef}
          style={{ position: "absolute", inset: 0, cursor: "grab" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onWheel={onWheel}
        >
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: `scale(${cam.zoom}) translate(${-cam.x}px, ${-cam.y}px)`,
              transformOrigin: "0 0",
              transition: animate ? "transform .7s cubic-bezier(.2,.8,.2,1)" : "none",
            }}
          >
            <svg style={{ position: "absolute", left: plaza.left, top: plaza.top + 256, overflow: "visible" }} width={512} height={256} viewBox="0 0 512 256">
              <polygon points="256,0 512,128 256,256 0,128" fill="#2a3442" stroke="#F4F1E9" strokeWidth="3" />
              <ellipse cx="256" cy="128" rx="60" ry="30" fill="#72C6BD" opacity=".5" stroke="#F4F1E9" strokeWidth="3" />
              <text x="256" y="70" textAnchor="middle" fill="#F2C06B" fontSize="28" fontWeight="800">
                Tribe Center
              </text>
            </svg>
            {[...rooms]
              .sort((a, b) => a.x + a.y - (b.x + b.y))
              .map((r) => {
                const b = roomArtBox(r.x, r.y);
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={r.id}
                    src={r.artUrl}
                    alt={r.profile.name}
                    draggable={false}
                    style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, outline: entered === r.slug ? "2px dashed #72C6BD" : undefined }}
                  />
                );
              })}
            {ext.TileOverlay &&
              rooms.map((r) => {
                const b = roomArtBox(r.x, r.y);
                const T = ext.TileOverlay!;
                return (
                  <div key={r.id} style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, pointerEvents: "none" }}>
                    <T room={r} />
                  </div>
                );
              })}
            {ext.SkyLayer && <ext.SkyLayer />}
          </div>
        </div>

        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          <b style={{ color: "#F2C06B" }}>community dev harness</b>
          <span>{viewer ? `signed in as ${viewer.displayName}` : "guest"}</span>
          <DevLogin viewer={viewer} onChange={refresh} />
          {entered && (
            <>
              <button className="vtc-btn vtc-btn--sm" onClick={() => setProfile({ slug: entered, tab: "guestbook" })}>
                Open profile
              </button>
              <button className="vtc-btn vtc-btn--sm" onClick={() => setEntered(null)}>
                Exit room
              </button>
            </>
          )}
        </div>

        {ext.Hud && (
          <div style={{ position: "absolute", left: 14, bottom: 14, zIndex: 20 }}>
            <ext.Hud />
          </div>
        )}

        {profileRoom && (
          <div style={{ position: "absolute", inset: 0, zIndex: 50, background: "rgba(12,16,23,.97)", overflowY: "auto", userSelect: "text" }}>
            <div style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 16px 80px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <h1 style={{ fontSize: 28, fontWeight: 800, margin: 0 }}>{profileRoom.profile.name}</h1>
                <button className="vtc-btn vtc-btn--sm" onClick={() => setProfile(null)}>
                  ✕ Close
                </button>
              </div>
              <p style={{ opacity: 0.7 }}>{profileRoom.profile.tagline}</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>{ext.ProfileActions && <ext.ProfileActions room={profileRoom} />}</div>
              <div style={{ display: "flex", gap: 6, borderBottom: "1px solid rgba(244,241,233,.14)", margin: "12px 0 20px" }}>
                {ext.profileTabs?.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setProfile({ slug: profileRoom.slug, tab: t.id })}
                    style={{ padding: "10px 14px", background: "none", border: 0, color: "#F4F1E9", borderBottom: profile!.tab === t.id ? "2px solid #F2C06B" : "2px solid transparent", fontWeight: 700, cursor: "pointer" }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {ext.profileTabs?.filter((t) => t.id === profile!.tab).map((t) => <t.Component key={t.id} room={profileRoom} />)}
            </div>
          </div>
        )}

        <div style={{ position: "absolute", top: 60, left: "50%", transform: "translateX(-50%)", zIndex: 60, display: "grid", gap: 8, width: "min(520px, calc(100vw - 32px))" }}>
          {toasts.map((t) => (
            <div
              key={t.id}
              style={{
                background: "rgba(16,21,29,.92)",
                border: `1px solid ${t.tone === "celebrate" ? "#F2C06B" : t.tone === "success" ? "#72C6BD" : "rgba(244,241,233,.3)"}`,
                borderRadius: 14,
                padding: "10px 14px",
                fontSize: 14,
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </WorldContext.Provider>
  );
}

function DevLogin({ viewer, onChange }: { viewer: Viewer; onChange: () => void }) {
  const [u, setU] = useState("tommy");
  if (viewer)
    return (
      <button
        className="vtc-btn vtc-btn--sm"
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          onChange();
        }}
      >
        Log out
      </button>
    );
  return (
    <form
      style={{ display: "flex", gap: 6 }}
      onSubmit={async (e) => {
        e.preventDefault();
        await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u, password: "vibetribe-demo" }) });
        onChange();
      }}
    >
      <input value={u} onChange={(e) => setU(e.target.value)} style={{ width: 90, background: "#18202b", color: "#F4F1E9", border: "1px solid #566675", borderRadius: 8, padding: "4px 8px" }} aria-label="username" />
      <button className="vtc-btn vtc-btn--sm" type="submit">
        Dev login
      </button>
    </form>
  );
}
