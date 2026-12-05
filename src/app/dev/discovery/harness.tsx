"use client";
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect -- throwaway dev harness */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { WorldContext } from "@/extensions/world-context";
import { EXTENSIONS } from "@/extensions/registry";
import type { CameraState, HudDock, Viewer, WorldApi } from "@/extensions/types";
import type { WorldEvent } from "@/lib/events";
import { cellCenter, cellTop, depth, plazaArtBox, roomArtBox, TILE_H, TILE_W } from "@/lib/iso";
import type { LiveRoom } from "@/lib/rooms";

/**
 * DEV HARNESS for Lane H (discovery) — a minimal stand-in for Lane C's world host so the plugin
 * can be exercised and screenshotted before the real host lands. Not product code.
 */

const DOCK: Record<HudDock, CSSProperties> = {
  "top-left": { top: 12, left: 12 },
  "top-right": { top: 12, right: 12, alignItems: "flex-end" },
  "bottom-left": { bottom: 12, left: 12 },
  "bottom-right": { bottom: 12, right: 12, alignItems: "flex-end" },
  "bottom-center": { bottom: 12, left: "50%", transform: "translateX(-50%)" },
  left: { top: "50%", left: 12, transform: "translateY(-50%)" },
  right: { top: "50%", right: 12, transform: "translateY(-50%)" },
};

export default function Harness() {
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [cam, setCam] = useState<CameraState>({ x: cellCenter(0.5, 0.5).x, y: cellCenter(0.5, 0.5).y, zoom: 0.7 });
  const [animate, setAnimate] = useState(false);
  const [entered, setEntered] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ slug: string; tab?: string } | null>(null);
  const [hl, setHl] = useState<string[] | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: string }[]>([]);
  const camRef = useRef(cam);
  camRef.current = cam;
  const camSubs = useRef(new Set<(c: CameraState) => void>());
  const evtSubs = useRef(new Set<(e: WorldEvent) => void>());
  const vp = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/world", { cache: "no-store" }).then((x) => x.json());
    setRooms(r.rooms ?? []);
  }, []);
  useEffect(() => {
    void refresh();
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setViewer(d.user ?? null))
      .catch(() => {});
  }, [refresh]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("world", (m) => {
      const e = JSON.parse((m as MessageEvent).data) as WorldEvent;
      for (const cb of evtSubs.current) cb(e);
      if (e.type === "room.placed" || e.type === "room.approved") void refresh();
    });
    return () => es.close();
  }, [refresh]);

  useEffect(() => {
    for (const cb of camSubs.current) cb(cam);
  }, [cam]);

  const setCamera = useCallback((c: CameraState, anim: boolean) => {
    setAnimate(anim);
    setCam(c);
  }, []);

  const api: WorldApi = useMemo(() => {
    const bySlug = new Map(rooms.map((r) => [r.slug, r]));
    return {
      rooms,
      roomBySlug: (s) => bySlug.get(s),
      viewer,
      refresh,
      camera: {
        get: () => camRef.current,
        panTo: (x, y, o) => setCamera({ x, y, zoom: o?.zoom ?? camRef.current.zoom }, o?.animate ?? true),
        focusCell: (x, y, o) => {
          const t = cellTop(x, y);
          setCamera({ x: t.x, y: t.y, zoom: o?.zoom ?? camRef.current.zoom }, o?.animate ?? true);
        },
        zoomTo: (z) => setCamera({ ...camRef.current, zoom: z }, true),
        onChange: (cb) => {
          camSubs.current.add(cb);
          return () => void camSubs.current.delete(cb);
        },
        screenToWorld: (cx, cy) => {
          const c = camRef.current;
          return { x: (cx - window.innerWidth / 2) / c.zoom + c.x, y: (cy - window.innerHeight / 2) / c.zoom + c.y };
        },
      },
      enteredSlug: entered,
      profileSlug: profile?.slug ?? null,
      enterRoom: (s) => {
        const r = bySlug.get(s);
        setEntered(s);
        if (r) {
          const t = cellTop(r.x, r.y);
          setCamera({ x: t.x, y: t.y, zoom: Math.max(camRef.current.zoom, 1.25) }, true);
        }
      },
      exitRoom: () => setEntered(null),
      openProfile: (s, tab) => setProfile({ slug: s, tab }),
      closeProfile: () => setProfile(null),
      onWorldEvent: (cb) => {
        evtSubs.current.add(cb);
        return () => void evtSubs.current.delete(cb);
      },
      toast: (msg, o) => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t.slice(-2), { id, msg, tone: o?.tone ?? "info" }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), o?.durationMs ?? 2600);
      },
      highlight: (s) => setHl(s && s.length ? s : null),
    };
  }, [rooms, viewer, refresh, entered, profile, setCamera]);

  // pan / zoom
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setCamera({ ...camRef.current, x: d.cx - dx / camRef.current.zoom, y: d.cy - dy / camRef.current.zoom }, false);
  };
  const onPointerUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };
  useEffect(() => {
    const el = vp.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = camRef.current;
      setCamera({ ...c, zoom: Math.min(2.5, Math.max(0.3, c.zoom * Math.exp(-e.deltaY * 0.0015))) }, false);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [setCamera]);

  const sorted = useMemo(() => [...rooms].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y)), [rooms]);
  const pz = plazaArtBox();
  const prof = profile ? api.roomBySlug(profile.slug) : undefined;
  const tabs = EXTENSIONS.flatMap((x) => x.profileTabs ?? []);
  const activeTab = profile?.tab ?? "story";

  return (
    <WorldContext.Provider value={api}>
      <div
        ref={vp}
        style={{ position: "fixed", inset: 0, overflow: "hidden", background: "radial-gradient(ellipse at 50% 40%, #1b2742 0%, #10151D 70%)", touchAction: "none", cursor: drag.current?.moved ? "grabbing" : "grab" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 0,
            height: 0,
            transform: `scale(${cam.zoom}) translate(${-cam.x}px, ${-cam.y}px)`,
            transition: animate ? "transform .75s cubic-bezier(.3,.8,.25,1)" : "none",
            willChange: "transform",
          }}
        >
          {/* plaza */}
          <svg style={{ position: "absolute", left: pz.left, top: pz.top + TILE_W, overflow: "visible", transform: `scale(${(GAP + 1) / 2})`, transformOrigin: `${pz.width / 2}px ${pz.height / 4}px` }} width={pz.width} height={pz.height / 2}>
            <Slab w={pz.width} h={pz.height / 2} />
            <polygon points={`${pz.width / 2},0 ${pz.width},${pz.height / 4} ${pz.width / 2},${pz.height / 2} 0,${pz.height / 4}`} fill="#E9DFC8" stroke="#F4F1E9" strokeWidth={3} />
            <text x={pz.width / 2} y={pz.height / 4 + 8} textAnchor="middle" fontSize={30} fontWeight={800} fill="#B88A3E">
              Tribe Center
            </text>
          </svg>
          {EXTENSIONS.map((x) => x.GroundLayer && <x.GroundLayer key={x.id} />)}
          {sorted.map((r) => {
            const b = roomArtBox(r.x, r.y);
            const on = hl?.includes(r.slug);
            return (
              <div key={r.slug}>
                {/* islands: shrink each tile around its floor centre so streets show between them (concept 03) */}
                <div style={{ position: "absolute", left: 0, top: 0, transform: `scale(${GAP})`, transformOrigin: `${b.left + TILE_W / 2}px ${b.top + TILE_W * 0.75}px` }}>
                <svg style={{ position: "absolute", left: b.left, top: b.top + TILE_W / 2, overflow: "visible", pointerEvents: "none" }} width={TILE_W} height={TILE_H}>
                  <Slab w={TILE_W} h={TILE_H} />
                  <polygon points={`${TILE_W / 2},0 ${TILE_W},${TILE_H / 2} ${TILE_W / 2},${TILE_H} 0,${TILE_H / 2}`} fill="#E9DFC8" />
                </svg>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.artUrl}
                  alt={r.profile.name}
                  draggable={false}
                  onClick={() => {
                    if (drag.current?.moved) return;
                    if (entered === r.slug) api.openProfile(r.slug);
                    else api.enterRoom(r.slug);
                  }}
                  style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, maxWidth: "none", cursor: "pointer", clipPath: "polygon(0 0,100% 0,100% 75%,50% 100%,0 75%)" }}
                />
                </div>
                {on && (
                  <svg style={{ position: "absolute", left: b.left, top: b.top + TILE_W / 2, overflow: "visible", pointerEvents: "none" }} width={TILE_W} height={TILE_H}>
                    <polygon points={`${TILE_W / 2},2 ${TILE_W - 4},${TILE_H / 2} ${TILE_W / 2},${TILE_H - 2} 4,${TILE_H / 2}`} fill="rgba(242,192,107,.18)" stroke="#F2C06B" strokeWidth={5}>
                      <animate attributeName="stroke-opacity" values="1;.35;1" dur="1.6s" repeatCount="indefinite" />
                    </polygon>
                  </svg>
                )}
                <div style={{ position: "absolute", left: b.left, top: b.top, width: b.width, height: b.height, pointerEvents: "none" }}>
                  {EXTENSIONS.map((x) => x.TileOverlay && <x.TileOverlay key={x.id} room={r} />)}
                </div>
              </div>
            );
          })}
          {EXTENSIONS.map((x) => x.ActorsLayer && <x.ActorsLayer key={x.id} />)}
          {EXTENSIONS.map((x) => x.SkyLayer && <x.SkyLayer key={x.id} />)}
        </div>
      </div>

      {/* screen overlays */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none" }}>{EXTENSIONS.map((x) => x.ScreenOverlay && <x.ScreenOverlay key={x.id} />)}</div>

      {/* HUD docks */}
      {(Object.keys(DOCK) as HudDock[]).map((d) => {
        const items = EXTENSIONS.filter((x) => x.Hud && (x.hudDock ?? "top-right") === d);
        if (!items.length) return null;
        return (
          <div key={d} style={{ position: "fixed", display: "flex", flexDirection: "column", gap: 8, zIndex: 20, ...DOCK[d] }}>
            {items.map((x) => x.Hud && <x.Hud key={x.id} />)}
          </div>
        );
      })}

      {entered && !profile && (
        <div style={{ position: "fixed", right: 12, top: 12, zIndex: 21, display: "flex", gap: 8 }}>
          <button style={btn} onClick={() => api.openProfile(entered)}>
            Meet the owner
          </button>
          <button style={btn} onClick={() => api.exitRoom()}>
            Exit room
          </button>
        </div>
      )}
      <div style={{ position: "fixed", right: 12, bottom: 12, zIndex: 21, fontSize: 11, opacity: 0.5, fontFamily: "monospace" }}>
        dev harness · {viewer ? viewer.username : "guest"} · zoom {cam.zoom.toFixed(2)}
      </div>

      {/* profile */}
      {prof && (
        <div style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(8,12,20,.55)", display: "flex", justifyContent: "flex-end" }} onClick={() => api.closeProfile()}>
          <div
            role="dialog"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(720px, 100vw)", height: "100%", overflow: "auto", background: "#F4EEDF", color: "#1d2433", padding: "20px 20px 40px", boxShadow: "-20px 0 60px rgba(0,0,0,.4)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
              <div>
                <div style={{ fontSize: 28, fontWeight: 800 }}>{prof.profile.name}</div>
                <div style={{ opacity: 0.75 }}>{prof.profile.tagline}</div>
              </div>
              <button style={{ ...btn, background: "#1d2433" }} onClick={() => api.closeProfile()}>
                Close
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>{EXTENSIONS.map((x) => x.ProfileActions && <x.ProfileActions key={x.id} room={prof} />)}</div>
            <div style={{ display: "flex", gap: 18, borderBottom: "1px solid #d8ccb0", marginBottom: 16 }}>
              {[{ id: "story", label: "Story" }, ...tabs].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setProfile({ slug: prof.slug, tab: t.id })}
                  style={{ background: "none", border: 0, padding: "10px 0", fontWeight: 700, fontSize: 15, cursor: "pointer", color: "#1d2433", borderBottom: activeTab === t.id ? "3px solid #F2C06B" : "3px solid transparent" }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {activeTab === "story" ? <p style={{ lineHeight: 1.6 }}>{prof.profile.story}</p> : tabs.filter((t) => t.id === activeTab).map((t) => <t.Component key={t.id} room={prof} />)}
          </div>
        </div>
      )}

      {/* toasts */}
      <div style={{ position: "fixed", top: 70, left: "50%", transform: "translateX(-50%)", zIndex: 60, display: "grid", gap: 6, pointerEvents: "none" }}>
        {toasts.map((t) => (
          <div key={t.id} style={{ padding: "8px 16px", borderRadius: 999, background: "rgba(18,26,48,.92)", border: `1px solid ${t.tone === "success" ? "#72C6BD" : "#F2C06B"}`, color: "#F4F1E9", fontSize: 14 }}>
            {t.msg}
          </div>
        ))}
      </div>
    </WorldContext.Provider>
  );
}

const GAP = 0.76;

const btn: CSSProperties = { padding: "10px 16px", borderRadius: 999, border: "1px solid rgba(244,241,233,.3)", background: "rgba(18,26,48,.85)", color: "#F4F1E9", fontWeight: 650, cursor: "pointer" };

function Slab({ w, h }: { w: number; h: number }) {
  const d = 34;
  return (
    <g>
      <polygon points={`0,${h / 2} ${w / 2},${h} ${w / 2},${h + d} 0,${h / 2 + d}`} fill="#56708a" />
      <polygon points={`${w / 2},${h} ${w},${h / 2} ${w},${h / 2 + d} ${w / 2},${h + d}`} fill="#3f5268" />
      <polygon points={`0,${h / 2 + d * 0.6} ${w / 2},${h + d * 0.6} ${w / 2},${h + d} 0,${h / 2 + d}`} fill="#6b4f37" />
      <polygon points={`${w / 2},${h + d * 0.6} ${w},${h / 2 + d * 0.6} ${w},${h / 2 + d} ${w / 2},${h + d}`} fill="#4f3a29" />
    </g>
  );
}
