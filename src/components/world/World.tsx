"use client";

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { HudDock, WorldApi, WorldExtension } from "@/extensions/types";
import { WorldContext } from "@/extensions/world-context";
import type { WorldEvent } from "@/lib/events";
import { CameraController, type CameraState as CamState } from "./camera";
import {
  cellCenter,
  cellTop,
  inPolygon,
  openLots,
  plazaArtBox,
  ROOM_HIT_POLY,
  roomArtBox,
  PLOT,
  PLOT_OFFSET,
  PLOT_SCALE,
  plotToWorld,
  SLAB_H,
  TILE_H,
  TILE_W,
  towerRaise,
  towerTiles,
  worldBounds,
  worldToCell,
  zIndexOf,
} from "./iso";
import "./world.css";
import { PlazaArt, PlazaSlab } from "./Plaza";
import { Decor, GroundPlane } from "./Ground";
import { ProfilePanel } from "./ProfilePanel";
import { BASE_H, RoomTile, type ExteriorComponent } from "./RoomTile";
import { SlotBoundary } from "./SlotBoundary";
import type { LiveRoom, Toast, ToastTone, Viewer, WorldAssets } from "./types";
import { fitCamera, roomCamera } from "./boot";
import { chooseEngine, hasWebGL2, markEngineFailed, MIN_FPS, setExplicitEngine, type EngineMode } from "./engine3d/mode";
import type { EngineApi } from "./engine3d/types";
import { getEarly, startEarly3d } from "./engine3d/early";
import { worldToStagePx } from "@/lib/city3d";
import { cellToTerrace } from "@/lib/terraces";
import { WeatherPicker } from "@/features/terrace/world/WeatherPicker";

/** engine=3d: three.js + the shell load only when the 3D engine is switched on. */
// engine=3d: create the canvas and draw the massing city BEFORE hydration (see engine3d/early.ts)
startEarly3d();
const loadEngineHost = () => import("./engine3d/Engine3DHost");
const Engine3DHost = lazy(loadEngineHost);
let preloaded3d = false;
/** Start downloading the 3D host + three.js shell + placeholder in parallel (called during the first render). */
function preload3d() {
  if (preloaded3d || typeof window === "undefined") return;
  preloaded3d = true;
  void loadEngineHost();
  void import("./engine3d/shell");
  void import("./engine3d/placeholder");
}
import { brandOf, daylightAt, daylightFromUrl } from "./daylight";
import { track } from "@/lib/track";

export { useWorld } from "@/extensions/world-context";

type Target = { kind: "room"; slug: string } | { kind: "plaza" } | { kind: "lot"; x: number; y: number } | null;
const targetKey = (t: Target) => (!t ? "" : t.kind === "room" ? `r:${t.slug}` : t.kind === "lot" ? `l:${t.x},${t.y}` : "plaza");

const PLAZA_BOX = plazaArtBox();
const PLAZA_Z = zIndexOf(0.5, 0.5);
/** Plaza hit area in its 1024-canvas coordinates (floor diamond + arch). */
/** Plaza hit area in its 1024-canvas coordinates: the floor diamond + its own sides only, so rooms behind the arch stay tappable. */
const PLAZA_HIT: ReadonlyArray<readonly [number, number]> = [
  [512, 512],
  [1024, 768],
  [1024, 768 + 56],
  [512, 1024 + 56],
  [0, 768 + 56],
  [0, 768],
];
const PLAZA_SCALE = (PLAZA_BOX.width / 1024) * PLOT;
/** the plaza is drawn at PLOT size too, centred on its 2x2 block (canvas centre 512,768) */
const PLAZA_OFF = { x: (1 - PLOT) * 512 * (PLAZA_BOX.width / 1024), y: (1 - PLOT) * 768 * (PLAZA_BOX.width / 1024) };
/* ---------------- units placed away from their cells (terrace mall storefronts): positions from the engine ---------------- */
type Anchors = NonNullable<EngineApi["anchorOf"]>;
let activeAnchors: Anchors | null = null; // one world per page; read by the geometric helpers
const NO_SHIFT = { x: 0, y: 0 };
/** stage px of the centre of a unit's floor, or null when the unit stands on its cell */
function unitFloorPx(r: { slug: string }) {
  const a = activeAnchors?.(r.slug);
  return a ? worldToStagePx(a.floor.x, a.floor.y, a.floor.z) : null;
}
/** stage px just above a unit's fascia sign (name pill anchor), or null */
function unitSignPx(r: { slug: string }) {
  const a = activeAnchors?.(r.slug);
  return a ? worldToStagePx(a.sign.x, a.sign.y, a.sign.z) : null;
}
/** offset moving a room's DOM interior (plinth + art at its iso cell) onto its unit */
function unitShift(r: { slug: string; x: number; y: number }) {
  const f = unitFloorPx(r);
  if (!f) return NO_SHIFT;
  const c = cellCenter(r.x, r.y);
  return { x: f.x - c.x, y: f.y - c.y };
}
/** engine world bounds -> stage px bounds (fit + pan limits) */
function stageBoundsOf(b: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }) {
  const pts: { x: number; y: number }[] = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(worldToStagePx(x, y, z));
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}
let activeBounds: ReturnType<typeof stageBoundsOf> | null = null;
type Arrival = "pending" | "outside" | "entering" | "exiting" | "inside";
/** what the default camera fits (terrace mall: plaza + nearest two levels); pan limits stay activeBounds */
let activeFrame: ReturnType<typeof stageBoundsOf> | null = null;

/** Geometric hit test of a room drawn as plinth + art (the interior view), in world px. */
function hitInterior(r: LiveRoom, w0: { x: number; y: number }): boolean {
  const sh = unitShift(r);
  const w = { x: w0.x - sh.x, y: w0.y - sh.y };
  const box = roomArtBox(r.x, r.y);
  const lx = (w.x - box.left - PLOT_OFFSET.x) / PLOT_SCALE;
  const ly = (w.y - box.top - PLOT_OFFSET.y) / PLOT_SCALE + towerRaise(r.netVotes);
  if (inPolygon(lx, ly, ROOM_HIT_POLY)) return true;
  const s = (towerTiles(r.netVotes) - 1) * SLAB_H + BASE_H;
  return inPolygon(lx, ly, [
    [0, 384],
    [256, 512],
    [512, 384],
    [512, 384 + s],
    [256, 512 + s],
    [0, 384 + s],
  ]);
}

type Quality = "low" | "medium" | "high";
type QualityPref = Quality | "auto";
/** First guess from the device; refined by a 2 s fps probe. */
function detectQuality(): Quality {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = n.deviceMemory ?? 8;
  const cores = n.hardwareConcurrency ?? 8;
  if (n.connection?.saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches || mem <= 2 || cores <= 2) return "low";
  if (mem <= 4 || cores <= 4) return "medium";
  return "high";
}

/**
 * City mode: estimated building height in world px above the footprint's top vertex
 * (base floors + one floor per tower tile + roof). Lane K's exact metrics can replace this.
 */
function buildingHeight(r: LiveRoom): number {
  const b = (r.profile as { building?: { floors?: number; rooftop?: string } }).building;
  const floors = (b?.floors ?? 2) + towerTiles(r.netVotes) - 1;
  const roof = b?.rooftop && b.rooftop !== "flat" ? 18 : 6;
  return Math.min(200, 26 + floors * 30 + roof);
}
const plotBox = (r: { x: number; y: number }) => {
  const b = roomArtBox(r.x, r.y);
  return { left: b.left + PLOT_OFFSET.x, top: b.top + PLOT_OFFSET.y };
};
const PRESENCE_WINDOW = 30_000;
/** Name pill anchor inside each room's 256px TileOverlay box (world px): pill spans LABEL_TOP..LABEL_TOP+LABEL_H at zoom 1. */
const LABEL_TOP = 30;
const LABEL_H = 22;
const PRESENCE_EVERY = 10_000;

const TONES: Record<string, ToastTone> = { celebrate: "gold", success: "teal", info: "plain" };

/** Deterministic pseudo-random (stable between server and client render). */
function rand(seed: number) {
  let t = (seed * 2654435761) >>> 0;
  t ^= t >>> 15;
  t = Math.imul(t, 2246822519) >>> 0;
  t ^= t >>> 13;
  return (t >>> 0) / 4294967296;
}

function clientId(): string {
  try {
    let id = localStorage.getItem("vt_client_id");
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");
      localStorage.setItem("vt_client_id", id);
    }
    return id;
  } catch {
    return `anon${Math.random().toString(36).slice(2, 12)}`;
  }
}

type Props = {
  initialRooms: LiveRoom[];
  /** Deep link: open the world centred on this room with its profile already open. */
  initialSlug?: string | null;
  /** Server-side engine hint (cookie / ?engine=3d): render no 2D art so 3D mode never downloads it. */
  engine3dHint?: boolean;
  /** Server's guess of the viewer's daylight (district clock), so the right plaza starts downloading with the HTML. */
  likelyDaylight?: number;
  /** Deep link `?tab=<id>`: profile tab to open (host or plugin tab id). */
  initialTab?: string | null;
  /** Lane E world art in public/world/* (feature-detected on the server); vector fallbacks otherwise. */
  assets?: WorldAssets;
  children?: ReactNode;
};

const NO_ASSETS: WorldAssets = {
  plazaNight: null,
  plazaDay: null,
  plaza: null,
  plinthNight: null,
  plinthDay: null,
  segmentNight: null,
  segmentDay: null,
  lot: null,
  groundNight: null,
  groundDay: null,
  decor: null,
};

export function World({ initialRooms, initialSlug = null, initialTab = null, assets = NO_ASSETS, likelyDaylight = 0, engine3dHint = false, children }: Props) {
  const slabAssets = useMemo(
    () => ({ baseNight: assets.plinthNight, baseDay: assets.plinthDay, segNight: assets.segmentNight, segDay: assets.segmentDay }),
    [assets.plinthNight, assets.plinthDay, assets.segmentNight, assets.segmentDay],
  );
  const camera = useMemo(() => new CameraController(), []);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hotspotRef = useRef<HTMLButtonElement>(null);

  const startSlug = initialSlug && initialRooms.some((r) => r.slug === initialSlug) ? initialSlug : null;
  const [rooms, setRooms] = useState<LiveRoom[]>(initialRooms);
  const [hover, setHover] = useState<Target>(null);
  const [focused, setFocused] = useState<string | null>(startSlug);
  const [profile, setProfile] = useState<{ slug: string; origin: DOMRect | null; tab: string | null; nonce: number } | null>(
    startSlug ? { slug: startSlug, origin: null, tab: initialTab, nonce: 0 } : null,
  );
  const [highlighted, setHighlighted] = useState<Set<string> | null>(null);
  const [building, setBuilding] = useState<Record<string, true>>({});
  const [growing, setGrowing] = useState<Record<string, true>>({});
  const [presence, setPresence] = useState<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [viewer, setViewer] = useState<Viewer | undefined>(undefined);
  const [hint, setHint] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  // onboarding hint: once per browser, auto-dismissed; the plugin rail starts collapsed on phones
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem("vt_hint_seen") === "1";
      localStorage.setItem("vt_hint_seen", "1");
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only preferences
    if (!seen) setHint(true);
    let rail: string | null = null;
    try {
      rail = localStorage.getItem("vt_rail");
    } catch {}
    setRailCollapsed(rail ? rail === "collapsed" : window.innerWidth < 640);
    const t = window.setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(t);
  }, []);
  const toggleRail = () =>
    setRailCollapsed((c) => {
      try {
        localStorage.setItem("vt_rail", c ? "open" : "collapsed");
      } catch {}
      return !c;
    });
  const [clockReady, setClockReady] = useState(false);
  const [lodTier, setLodTier] = useState<0 | 1 | 2>(0);
  /** quantised zoom handed to city-mode exteriors (re-render only when the bucket changes) */
  const [cityZoom, setCityZoom] = useState(1);
  /** Plugins load after first paint (own lazy chunk) so they never delay the world's LCP. */
  const [EXTENSIONS, setExtensions] = useState<WorldExtension[]>([]);
  /* ------------------------------ engine (2D DOM map / 3D three.js) ------------------------------ */
  const [engineMode, setEngineMode] = useState<EngineMode>(engine3dHint ? "3d" : "2d");
  if (engine3dHint) preload3d();
  const [engineApi, setEngineApi] = useState<EngineApi | null>(null);
  const engineApiRef = useRef<EngineApi | null>(null);
  const is3d = engineMode === "3d";
  /** CITY MODE: an extension draws each brand's building instead of plinth + room art. */
  const Exterior = useMemo(() => (EXTENSIONS.find((e) => e.RoomExterior)?.RoomExterior ?? null) as ExteriorComponent | null, [EXTENSIONS]);
  const cityMode = !!Exterior;
  const cityModeRef = useRef(cityMode);
  useLayoutEffect(() => {
    cityModeRef.current = cityMode;
  }, [cityMode]);
  /* ----------------------------- render quality (host-owned tier) ----------------------------- */
  const [qualityPref, setQualityPref] = useState<QualityPref>("auto");
  const [qualityAuto, setQualityAuto] = useState<Quality>("medium");
  const quality: Quality = qualityPref === "auto" ? qualityAuto : qualityPref;
  const qualityRef = useRef(quality);
  useEffect(() => {
    qualityRef.current = quality;
  }, [quality]);
  const [qualityOpen, setQualityOpen] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem("vt_quality") as QualityPref | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- persisted client preference
      if (v && ["auto", "low", "medium", "high"].includes(v)) setQualityPref(v);
    } catch {}
    const first = detectQuality();
    setQualityAuto(first);
    // 2 s fps probe once the world has settled: downgrade the auto tier on slow machines
    let frames = 0;
    let raf = 0;
    let start = 0;
    const probe = (t: number) => {
      if (!start) start = t;
      frames++;
      if (t - start < 2000) raf = requestAnimationFrame(probe);
      else {
        const fps = (frames * 1000) / (t - start);
        // the 3D engine has its own probe (after the detailed city settles); this DOM probe would catch the
        // one-off shader compiles of the first seconds and drop a fast PC to the low tier
        if (document.hidden || engineApiRef.current || document.documentElement.classList.contains("vt-early3d")) return;
        setQualityAuto((q) => (fps < 24 ? "low" : fps < 42 && q === "high" ? "medium" : q));
      }
    };
    const t = window.setTimeout(() => (raf = requestAnimationFrame(probe)), 2500);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, []);
  const chooseQuality = (q: QualityPref) => {
    setQualityPref(q);
    setQualityOpen(false);
    try {
      localStorage.setItem("vt_quality", q);
    } catch {}
  };

  const [daylightAuto, setDaylightAuto] = useState(0);
  const [daylightOverride, setDaylightOverride] = useState<number | null>(null);
  const daylight = daylightOverride ?? daylightAuto;

  // latest-value refs for event handlers (synced before paint)
  const roomsRef = useRef(rooms);
  const focusedRef = useRef(focused);
  const profileRef = useRef(profile);
  useLayoutEffect(() => {
    roomsRef.current = rooms;
    focusedRef.current = focused;
    profileRef.current = profile;
  }, [rooms, focused, profile]);
  const returnCam = useRef<CamState | null>(null);
  /** terrace mall STORE VIEW: the 3D camera flew to this store's front (DOM camera untouched = the overview to return to) */
  const [storeView, setStoreView] = useState<string | null>(null);
  /** Enter was pressed: the buttons step aside, a warm dip covers the hand-over to the interior */
  const [storeDip, setStoreDip] = useState(false);
  const touchUi = () => typeof window !== "undefined" && !!window.matchMedia?.("(hover: none)").matches;
  const storeViewRef = useRef<string | null>(null);
  const setStore = (slug: string | null) => {
    storeViewRef.current = slug;
    setStoreView(slug);
  };
  const eventListeners = useRef(new Set<(e: WorldEvent) => void>());

  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const getRoom = useCallback((slug: string) => roomsRef.current.find((r) => r.slug === slug), []);

  /* ------------------------------------------ toasts ------------------------------------------ */
  const toastId = useRef(0);
  const toast = useCallback((text: string, opts: Omit<Toast, "id" | "text"> = {}) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, ...opts }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.durationMs ?? (opts.action ? 7000 : 4600));
  }, []);

  // /p/<slug> for a room that is not (or no longer) on the map: say so instead of silently showing the district
  useEffect(() => {
    if (!initialSlug || startSlug) return;
    toast("That room isn't on the map right now. Here is the whole district.", { tone: "plain" });
    try {
      if (window.location.pathname !== "/") window.history.replaceState(window.history.state, "", "/");
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the server-provided slug
  }, []);

  /* ------------------------------------------ camera ------------------------------------------ */
  const fitCam = useCallback((): CamState => fitCamera(activeFrame ?? activeBounds ?? worldBounds(roomsRef.current), camera.vw, camera.vh), [camera]);
  const roomCam = useCallback(
    (r: LiveRoom): CamState => {
      const sh = unitShift(r);
      const pb = plotBox(r);
      return roomCamera({ left: pb.left + sh.x, top: pb.top + sh.y }, towerRaise(r.netVotes) * PLOT_SCALE, PLOT_SCALE, camera.vw, camera.vh);
    },
    [camera],
  );

  useEffect(() => {
    camera.setBounds(activeBounds ?? worldBounds(rooms));
  }, [rooms, camera]);

  useLayoutEffect(() => {
    const vp = viewportRef.current!;
    const st = stageRef.current!;
    camera.attach(vp, st);
    camera.setBounds(worldBounds(roomsRef.current));
    const f = focusedRef.current ? getRoom(focusedRef.current) : undefined;
    // same maths as the inline boot script, so hydration never moves the camera
    camera.set(f ? roomCam(f) : fitCam());
    let lastSize = `${camera.vw}x${camera.vh}`;
    const ro = new ResizeObserver(() => {
      camera.measure();
      const size = `${camera.vw}x${camera.vh}`;
      if (size === lastSize) return;
      lastSize = size;
      const fr = focusedRef.current ? getRoom(focusedRef.current) : undefined;
      camera.set(fr ? roomCam(fr) : camera.getCamera());
    });
    ro.observe(vp);
    return () => {
      ro.disconnect();
      camera.detach();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* --------------------------------------- world actions --------------------------------------- */
  const enterRoom = useCallback(
    async (slug: string, opts: { animate?: boolean } = {}) => {
      const r = getRoom(slug);
      if (!r) return;
      if (!focusedRef.current) returnCam.current = camera.getCamera();
      if (focusedRef.current !== slug) track("enter", slug);
      setFocused(slug);
      setHover(null);
      setHint(false);
      await camera.flyTo(roomCam(r), { animate: opts.animate, duration: 850 });
    },
    [camera, getRoom, roomCam],
  );

  const syncUrl = (slug: string | null) => {
    try {
      const path = slug ? `/p/${slug}` : "/";
      if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    } catch {}
  };

  const exitRoom = useCallback(async () => {
    const sv = storeViewRef.current;
    setFocused(null);
    if (profileRef.current) syncUrl(null);
    setProfile(null);
    const back = returnCam.current ?? fitCam();
    returnCam.current = null;
    const eng = engineApiRef.current;
    if (sv && eng?.storeView) {
      // inside -> store view: the overview camera is restored underneath, the 3D camera stands at the store front
      camera.set(back);
      if (await eng.storeView(sv, 0)) {
        eng.doorPulse?.(touchUi());
        return;
      }
      setStore(null);
    }
    await camera.flyTo(back, { duration: 800 });
  }, [camera, fitCam]);

  /** overview -> store view: the camera flies to the store's front (3D mall only) */
  const openStoreView = useCallback(async (slug: string) => {
    const eng = engineApiRef.current;
    if (!eng?.storeView) return false;
    setHover(null);
    setHint(false);
    setStore(slug);
    const ok = await eng.storeView(slug, 900);
    if (!ok && storeViewRef.current === slug) setStore(null);
    if (ok && storeViewRef.current === slug) eng.doorPulse?.(touchUi());
    return ok;
  }, []);
  /** store view -> inside: push in through the door, then the interior (room art + mainframe) opens */
  const enterStore = useCallback(
    async (slug: string) => {
      const eng = engineApiRef.current;
      // a short push up to the door (0.5 s), a warm dip, and the interior opens behind it
      setStoreDip(true);
      await eng?.pushIn?.(slug, 500);
      await enterRoom(slug, { animate: false });
      await eng?.storeView?.(null, 0);
      requestAnimationFrame(() => setStoreDip(false));
    },
    [enterRoom],
  );
  /** store view -> overview: back to the exact overview camera the visitor came from */
  const backToMall = useCallback(async () => {
    setStore(null);
    await engineApiRef.current?.storeView?.(null, 900);
  }, []);
  /* ------------------------------ arrival: land outside the dome's entrance (first visit) ------------------------------ */
  // pending: not decided yet (3D + the entrance still loading) · outside: in front of the gate · entering / exiting: gliding
  // · inside: the mall. Returning visitors (vt_arrived) and every /p/<slug> link start inside; ?arrival=1|0 forces it.
  const [arrival, setArrival] = useState<Arrival>(startSlug || initialSlug ? "inside" : "pending");
  const arrivalRef = useRef(arrival);
  /** the "Enter the mall" card is pinned ON the doors (projected every camera change), not floating */
  const arrivalPinRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    arrivalRef.current = arrival;
  }, [arrival]);
  useEffect(() => {
    if (arrivalRef.current !== "pending") return;
    let skip = false;
    try {
      const q = new URLSearchParams(window.location.search).get("arrival");
      skip = q === "0" || (q !== "1" && (window.location.pathname !== "/" || localStorage.getItem("vt_arrived") === "1"));
    } catch {}
    if (skip) setArrival("inside");
  }, []);
  const outsideCam = useCallback((): CamState | null => {
    const ent = engineApiRef.current?.entrance;
    if (!ent) return null;
    const pts = ent.corners().map((c) => worldToStagePx(c.x, c.y, c.z));
    const minX = Math.min(...pts.map((p) => p.x)),
      maxX = Math.max(...pts.map((p) => p.x)),
      minY = Math.min(...pts.map((p) => p.y)),
      maxY = Math.max(...pts.map((p) => p.y));
    const small = camera.vw < 640;
    const top = small ? 64 : 72;
    const bottom = small ? 150 : 128; // the "Enter the mall" button
    const portrait = camera.vh > camera.vw * 1.3;
    // portrait phones: let the forecourt bleed past the sides so the gate itself reads big, centred toward the doors
    const z = Math.min(((camera.vw - 24) / (maxX - minX)) * (portrait ? 1.45 : 1), (camera.vh - top - bottom) / (maxY - minY), 1.6);
    const d = ent.door();
    const dx = worldToStagePx(d.x, d.y, d.z).x;
    const cx = portrait ? dx * 0.6 + ((minX + maxX) / 2) * 0.4 : (minX + maxX) / 2;
    return { x: cx, y: (minY + maxY) / 2 - (top - bottom) / 2 / z, z };
  }, [camera]);
  /** fade the portal in/out (0 = inside, 1 = outside) over ms */
  const fadeReveal = useCallback((from: number, to: number, ms: number) => {
    const ent = engineApiRef.current?.entrance;
    if (!ent) return Promise.resolve();
    if (ms <= 0 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      ent.setReveal(to);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        ent.setReveal(from + (to - from) * (k * k * (3 - 2 * k)));
        if (k < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }, []);
  // the entrance arrived (its chunk loads next to the massing): first visits land outside
  useEffect(() => {
    const ent = engineApi?.entrance;
    if (!ent || arrival !== "pending") return;
    const cam = outsideCam();
    if (!cam) return;
    ent.setReveal(1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the entrance just loaded
    setArrival("outside");
    setHint(false);
    void camera.flyTo(cam, { duration: 700 });
  }, [engineApi, arrival, outsideCam, camera]);
  // the viewport changed size while outside: keep the gate framed
  useEffect(() => {
    if (arrival !== "outside") return;
    const onResize = () => {
      const cam = outsideCam();
      if (cam && arrivalRef.current === "outside") camera.set(cam);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [arrival, outsideCam, camera]);
  /** "Enter the mall": doors open, the camera glides through the gate into the mall, the doors close behind */
  const enterMall = useCallback(async () => {
    const ent = engineApiRef.current?.entrance;
    if (arrivalRef.current !== "outside" || !ent) return;
    arrivalRef.current = "entering";
    setArrival("entering");
    track("enter", "mall");
    try {
      localStorage.setItem("vt_arrived", "1");
    } catch {}
    await ent.openDoors(900);
    const d = ent.door();
    const dp = worldToStagePx(d.x, d.y, d.z);
    const z0 = camera.getCamera().z;
    // 1.5 s: into the doorway (the gate fills the screen), then the portal fades away and the mall opens up
    await camera.flyTo({ x: dp.x, y: dp.y, z: Math.min(3.2, z0 * 2.6) }, { duration: 650 });
    await Promise.all([fadeReveal(1, 0, 600), camera.flyTo(fitCam(), { duration: 850 })]);
    void ent.closeDoors(400);
    arrivalRef.current = "inside";
    setArrival("inside");
  }, [camera, fitCam, fadeReveal]);
  /** tools rail: back out through the gate to the forecourt */
  const exitToEntrance = useCallback(async () => {
    const ent = engineApiRef.current?.entrance;
    if (arrivalRef.current !== "inside" || !ent) return;
    if (focusedRef.current) await exitRoom();
    arrivalRef.current = "exiting";
    setArrival("exiting");
    const i = ent.inside();
    const ip = worldToStagePx(i.x, i.y, i.z);
    await camera.flyTo({ x: ip.x, y: ip.y, z: Math.max(camera.getCamera().z, 0.9) }, { duration: 500 });
    const cam = outsideCam();
    await Promise.all([fadeReveal(0, 1, 500), cam ? camera.flyTo(cam, { duration: 900 }) : Promise.resolve()]);
    arrivalRef.current = "outside";
    setArrival("outside");
  }, [camera, exitRoom, outsideCam, fadeReveal]);
  const enterMallRef = useRef(enterMall);
  useEffect(() => {
    enterMallRef.current = enterMall;
  }, [enterMall]);
  // pin the Enter card to the doors' screen position (lower half of the doors, below the in-world ENTER plaque)
  useEffect(() => {
    if (arrival !== "outside" && arrival !== "entering") return;
    const place = () => {
      const el = arrivalPinRef.current;
      const ent = engineApiRef.current?.entrance;
      if (!el || !ent) return;
      const d = ent.door();
      const sp = worldToStagePx(d.x, d.y - 0.78, d.z);
      const s = camera.worldToScreen(sp.x, sp.y);
      const pad = 12;
      const r = el.getBoundingClientRect();
      const x = Math.max(r.width / 2 + pad, Math.min(camera.vw - r.width / 2 - pad, s.x));
      const y = Math.max(r.height / 2 + pad, Math.min(camera.vh - r.height / 2 - pad, s.y));
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.bottom = "auto";
      el.classList.add("is-pinned");
    };
    place();
    const raf = requestAnimationFrame(place);
    const off = camera.onCameraChange(place);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(raf);
      off();
      window.removeEventListener("resize", place);
    };
  }, [arrival, camera, engineApi]);
  // keyboard: Enter (or Space on the page) walks in while outside
  useEffect(() => {
    if (arrival !== "outside") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") return;
      e.preventDefault();
      void enterMallRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [arrival]);

  const openProfile = useCallback(
    (slug: string, tab?: string | null, origin?: DOMRect | null) => {
      const r = getRoom(slug);
      if (!r) return;
      if (focusedRef.current !== slug) void enterRoom(slug, { animate: false });
      setProfile((cur) =>
        cur && cur.slug === slug
          ? { ...cur, tab: tab ?? cur.tab, nonce: cur.nonce + 1 } // already open: just switch tab
          : { slug, tab: tab ?? null, nonce: 0, origin: origin ?? (focusedRef.current === slug ? hotspotRef.current?.getBoundingClientRect() : null) ?? null },
      );
      syncUrl(slug);
    },
    [enterRoom, getRoom],
  );

  const closeProfile = useCallback(() => {
    setProfile(null);
    syncUrl(null);
  }, []);

  useEffect(() => {
    const r = profile ? bySlug.get(profile.slug) : null;
    document.title = r ? `${r.profile.name} · Vibe Tribe` : "Vibe Tribe — World map";
  }, [profile, bySlug]);

  const highlight = useCallback((slugs: string[] | null) => {
    setHighlighted(slugs && slugs.length ? new Set(slugs) : null);
  }, []);

  // ?highlight=slug1,slug2 (collections / tours)
  useEffect(() => {
    const h = new URLSearchParams(window.location.search).get("highlight");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL once on mount
    if (h) highlight(h.split(",").map((s) => s.trim()).filter(Boolean));
  }, [highlight]);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      import("@/extensions/registry")
        .then((m) => !cancelled && setExtensions(m.EXTENSIONS))
        .catch((e) => console.warn("[world] plugins failed to load", e));
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    // engine=3d: plugins wait for the first 3D frame (the host flags it on <html>) so they never delay it
    const delay3d = engine3dHint ? 2500 : 0;
    let started = false;
    const go = () => {
      if (started) return 0;
      started = true;
      return w.requestIdleCallback ? w.requestIdleCallback(load, { timeout: 1500 }) : window.setTimeout(load, 300);
    };
    let id = 0;
    const t3 = window.setTimeout(() => (id = go()), delay3d);
    const poll = engine3dHint
      ? window.setInterval(() => {
          if (document.querySelector(".vt-world.engine-3d-ready")) {
            clearTimeout(t3);
            clearInterval(poll);
            id = go();
          }
        }, 100)
      : 0;
    return () => {
      cancelled = true;
      clearTimeout(t3);
      clearInterval(poll);
      if (!w.requestIdleCallback) clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- engine3dHint is a server prop (stable)
  }, []);

  const [engineExplicit, setEngineExplicit] = useState(false);
  useEffect(() => {
    const c = chooseEngine();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client capability check
    setEngineExplicit(c.explicit);
    if (c.reason && (c.explicit || engine3dHint)) toast(`${c.reason} — showing the 2D map.`, { tone: "plain" });
    setEngineMode(c.mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);
  const onEngineApi = useCallback(
    (a: EngineApi | null) => {
      engineApiRef.current = a;
      const hadAnchors = !!activeAnchors;
      activeAnchors = a?.anchorOf ?? null;
      const b = a?.bounds?.();
      activeBounds = b ? stageBoundsOf(b) : null;
      const fr = a?.frame?.();
      activeFrame = fr ? stageBoundsOf(fr) : null;
      setEngineApi(a);
      // units placed away from their cells (terrace mall): frame the whole mall / the entered unit with the real positions
      if (activeAnchors && !hadAnchors) {
        camera.setBounds(activeBounds ?? worldBounds(roomsRef.current));
        const f = focusedRef.current ? getRoom(focusedRef.current) : undefined;
        if (f && a?.storeView && profileRef.current?.slug === f.slug) {
          // share link /p/<slug>: open in that brand's STORE VIEW with the profile on top (closing it returns to the store view)
          setFocused(null);
          returnCam.current = null;
          camera.set(fitCam());
          setStore(f.slug);
          void a.storeView(f.slug, 0);
        } else void camera.flyTo(f ? roomCam(f) : fitCam(), { duration: 450 });
      } else if (activeBounds) camera.setBounds(activeBounds);
      // the detailed city replaced the massing while in a store view: put the 3D camera back on the store
      const sv = storeViewRef.current;
      if (hadAnchors && sv && a?.storeView && !focusedRef.current) void a.storeView(sv, 0);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [camera],
  );
  const onEngineFail = useCallback(
    (reason: string) => {
      console.warn(`[engine3d] falling back to the 2D map: ${reason}`);
      markEngineFailed(reason);
      engineApiRef.current = null;
      setEngineApi(null);
      setEngineMode("2d");
      toast("Showing the 2D map on this device — you can try 3D from the tools.", { tone: "plain" });
    },
    [toast],
  );
  // fps probe (default-engine devices only): one retry at the low tier, then fall back to 2D
  const probedLow = useRef(false);
  const onProbe = useCallback(
    (fps: number, final: boolean) => {
      if (fps >= MIN_FPS) return;
      if (!final) {
        if (!probedLow.current && qualityRef.current !== "low") {
          probedLow.current = true;
          setQualityAuto("low");
        }
        return;
      }
      onEngineFail(`slow (${Math.round(fps)} fps after two samples)`);
    },
    [onEngineFail],
  );
  const toggleEngine = useCallback(() => {
    const next: EngineMode = engineMode === "3d" ? "2d" : "3d";
    if (next === "3d" && !hasWebGL2()) {
      toast("3D view needs WebGL2 on this device.", { tone: "plain" });
      return;
    }
    setExplicitEngine(next);
    setEngineExplicit(true);
    if (next === "2d") {
      engineApiRef.current = null;
      setEngineApi(null);
    }
    setEngineMode(next);
  }, [engineMode, toast]);
  useEffect(() => {
    if (engineMode === "2d") getEarly()?.dispose();
  }, [engineMode]);
  // the 2D map stays mounted as a crossfading placeholder until 0.6 s after the first 3D frame
  const [twoDGoneRaw, setTwoDGone] = useState(false);
  // 3D first visits never render (= never download) 2D art: the placeholder is a CSS gradient + 3D massing.
  // 2D art appears only if the engine policy actually falls back to 2D.
  const twoDGone = twoDGoneRaw || (engine3dHint && engineMode === "3d");
  useEffect(() => {
    if (!engineApi) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the engine
      setTwoDGone(false);
      return;
    }
    const t = window.setTimeout(() => setTwoDGone(true), 650);
    return () => clearTimeout(t);
  }, [engineApi]);

  // day/night from the viewer's clock (+ ?time=day|night|dusk / ?daylight=0..1 for demos)
  useEffect(() => {
    const tick = () => setDaylightAuto(daylightAt(new Date()));
    tick();
    const fromUrl = daylightFromUrl(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL override, client-only
    if (fromUrl != null) setDaylightOverride(fromUrl);
    setClockReady(true);
    const t = window.setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  // daylight is applied imperatively (the boot script already set it before first paint; React never owns --d)
  const worldRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = worldRef.current;
    if (!w || !clockReady) return;
    w.style.setProperty("--d", String(daylight));
    w.toggleAttribute("data-day", daylight >= 0.5);
    w.querySelectorAll<HTMLImageElement>("img[data-plaza]").forEach((im) => {
      const v = im.dataset.plaza;
      if (!im.getAttribute("src") && (v === "single" || (v === "night" && daylight < 1) || (v === "day" && daylight > 0))) im.src = im.dataset.src!;
    });
  }, [daylight, clockReady]);

  useEffect(() => {
    worldRef.current?.setAttribute("data-quality", quality);
  }, [quality]);

  // pause every CSS animation while the tab is hidden
  useEffect(() => {
    const on = () => worldRef.current?.classList.toggle("is-paused", document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // zoom tier drives label density (CSS): far = hovered only, mid/near = all labels
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    let tier = "";
    const apply = (z: number) => {
      const narrow = camera.vw < 640;
      const next = z < (narrow ? 0.95 : 0.62) ? "far" : z < 1.5 ? "mid" : "near";
      if (next !== tier) {
        tier = next;
        vp.dataset.zoom = next;
      }
    };
    // React state (label LOD, city zoom) only ~140 ms after the camera stops: pan / zoom never re-render React
    let settle = 0;
    const commit = () => {
      const z = camera.getCamera().z;
      setLodTier(z < 1.3 ? 0 : z < 2.5 ? 1 : 2);
      setCityZoom(Math.max(0.25, Math.round(z * 4) / 4));
    };
    apply(camera.getCamera().z);
    commit();
    const off = camera.onCameraChange((c) => {
      apply(c.z);
      clearTimeout(settle);
      settle = window.setTimeout(commit, 140);
    });
    return () => {
      off();
      clearTimeout(settle);
    };
  }, [camera]);

  /* ---------------------------------------- hit testing ---------------------------------------- */
  const sortedForHit = useMemo(() => [...rooms].sort((a, b) => zIndexOf(b.x, b.y) - zIndexOf(a.x, a.y)), [rooms]);
  const lots = useMemo(() => openLots(rooms), [rooms]);
  const lotSet = useMemo(() => new Set(lots.map((l) => `${l.x},${l.y}`)), [lots]);

  const hitTest = useCallback(
    (sx: number, sy: number): Target => {
      const w = camera.screenToWorld(sx, sy);
      let plazaTested = false;
      const testPlaza = () => inPolygon((w.x - PLAZA_BOX.left - PLAZA_OFF.x) / PLAZA_SCALE, (w.y - PLAZA_BOX.top - PLAZA_OFF.y) / PLAZA_SCALE, PLAZA_HIT);
      const eng = engineApiRef.current;
      if (eng) {
        // 3D: the entered room's interior (DOM, on top) first, then the 3D scene's picking
        const f = focusedRef.current ? getRoom(focusedRef.current) : undefined;
        if (f && hitInterior(f, w)) return { kind: "room", slug: f.slug };
        const slug = eng.pick((sx / camera.vw) * 2 - 1, -((sy / camera.vh) * 2 - 1));
        if (slug && getRoom(slug)) return { kind: "room", slug };
        if (activeAnchors) return null; // units off their cells (terrace mall): no iso plaza / lot hit areas
        if (testPlaza()) return { kind: "plaza" };
        const c = worldToCell(w.x, w.y);
        if (lotSet.has(`${Math.floor(c.x)},${Math.floor(c.y)}`)) return { kind: "lot", x: Math.floor(c.x), y: Math.floor(c.y) };
        return null;
      }
      for (const r of sortedForHit) {
        if (!plazaTested && zIndexOf(r.x, r.y) < PLAZA_Z) {
          plazaTested = true;
          if (testPlaza()) return { kind: "plaza" };
        }
        const box = roomArtBox(r.x, r.y);
        const tiles = towerTiles(r.netVotes);
        if (cityModeRef.current && focusedRef.current !== r.slug) {
          // building: the full cell diamond plus its estimated height above it
          const H = buildingHeight(r);
          const bx = w.x - box.left;
          const by = w.y - box.top;
          if (
            inPolygon(bx, by, [
              [0, 192],
              [0, 192 - H],
              [128, 128 - H],
              [256, 192 - H],
              [256, 192],
              [128, 256],
            ])
          )
            return { kind: "room", slug: r.slug };
          continue;
        }
        const lx = (w.x - box.left - PLOT_OFFSET.x) / PLOT_SCALE;
        const ly = (w.y - box.top - PLOT_OFFSET.y) / PLOT_SCALE + towerRaise(r.netVotes);
        if (inPolygon(lx, ly, ROOM_HIT_POLY)) return { kind: "room", slug: r.slug };
        const s = (tiles - 1) * SLAB_H + BASE_H;
        if (
          inPolygon(lx, ly, [
            [0, 384],
            [256, 512],
            [512, 384],
            [512, 384 + s],
            [256, 512 + s],
            [0, 384 + s],
          ])
        )
          return { kind: "room", slug: r.slug };
      }
      if (!plazaTested && testPlaza()) return { kind: "plaza" };
      const c = worldToCell(w.x, w.y);
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      if (lotSet.has(`${cx},${cy}`)) return { kind: "lot", x: cx, y: cy };
      return null;
    },
    [camera, sortedForHit, lotSet, getRoom],
  );

  const activate = useCallback(
    (t: Target) => {
      if (profileRef.current) return;
      const f = focusedRef.current;
      if (!f && engineApiRef.current?.storeView) {
        // terrace mall: click a store -> fly to its front; click it again (the door) -> go inside
        if (t?.kind === "room") {
          if (storeViewRef.current === t.slug) void enterStore(t.slug);
          // no store view yet (the massing city is still loading): go straight inside, as before
          else
            void openStoreView(t.slug).then((ok) => {
              if (!ok) void enterRoom(t.slug);
            });
        }
        return;
      }
      if (!t) {
        if (f) void exitRoom();
        return;
      }
      if (t.kind === "room") {
        if (t.slug === f) {
          // already inside: nudge the visitor toward the mainframe
          const h = hotspotRef.current;
          if (h) {
            h.classList.remove("is-nudge");
            void h.offsetWidth;
            h.classList.add("is-nudge");
          }
          return;
        }
        void enterRoom(t.slug);
      } else if (t.kind === "plaza") {
        if (f) {
          setFocused(null);
          returnCam.current = null;
        }
        const c = cellTop(1, 1);
        void camera.flyTo({ x: c.x, y: c.y - 30, z: Math.max(camera.getCamera().z, Math.min(1.1, (camera.vw * 0.8) / 560)) });
      } else if (t.kind === "lot") {
        if (f) void exitRoom();
        toast("This lot is open — your business could move in here.", { tone: "gold", action: { label: "Open a room", href: "/dashboard" } });
      }
    },
    [camera, enterRoom, exitRoom, toast, enterStore, openStoreView],
  );

  /* ------------------------------------- pointer / gestures ------------------------------------- */
  useEffect(() => {
    const vp = viewportRef.current!;
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { sx: number; sy: number; lx: number; ly: number; lt: number; vx: number; vy: number; moved: boolean; touch: boolean } | null = null;
    let pinch: { d: number; cx: number; cy: number } | null = null;
    let hoverRaf = 0;
    let lastHover = "";

    const rel = (e: { clientX: number; clientY: number }) => {
      const r = vp.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const setHoverIfChanged = (t: Target) => {
      const k = targetKey(t);
      if (k !== lastHover) {
        lastHover = k;
        setHover(t);
        vp.style.cursor = t ? "pointer" : "";
      }
    };
    const pinchInfo = () => {
      const [a, b] = [...pointers.values()];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (profileRef.current) return;
      // let plugin buttons/links inside the stage receive their own clicks
      if ((e.target as Element | null)?.closest?.("button, a, input, select, textarea, [data-interactive]")) return;
      const p = rel(e);
      pointers.set(e.pointerId, p);
      try {
        vp.setPointerCapture(e.pointerId);
      } catch {}
      camera.stopMotion();
      if (pointers.size === 1) {
        drag = { sx: p.x, sy: p.y, lx: p.x, ly: p.y, lt: performance.now(), vx: 0, vy: 0, moved: false, touch: e.pointerType !== "mouse" };
        if (drag.touch) setHoverIfChanged(hitTest(p.x, p.y)); // mobile: press lifts
      } else if (pointers.size === 2) {
        pinch = pinchInfo();
        if (drag) drag.moved = true;
        setHoverIfChanged(null);
      }
    };

    const move = (e: PointerEvent) => {
      const p = rel(e);
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === "mouse" && arrivalRef.current === "outside") {
          // arrival: the doors glow on hover (gold outline, steady ENTER plaque) and take a pointer cursor
          const ent = engineApiRef.current?.entrance;
          const hit = ent?.pick((p.x / camera.vw) * 2 - 1, -((p.y / camera.vh) * 2 - 1)) ?? false;
          ent?.setHover?.(hit);
          vp.style.cursor = hit ? "pointer" : "";
          return;
        }
        if (e.pointerType === "mouse" && storeViewRef.current && !focusedRef.current) {
          const hit = engineApiRef.current?.doorHover?.((p.x / camera.vw) * 2 - 1, -((p.y / camera.vh) * 2 - 1)) ?? false;
          vp.style.cursor = hit ? "pointer" : "";
          return;
        }
        if (e.pointerType === "mouse" && !profileRef.current) {
          cancelAnimationFrame(hoverRaf);
          hoverRaf = requestAnimationFrame(() => setHoverIfChanged(hitTest(p.x, p.y)));
        }
        return;
      }
      pointers.set(e.pointerId, p);
      if (pinch && pointers.size >= 2) {
        const n = pinchInfo();
        camera.zoomAt(n.d / pinch.d, n.cx, n.cy);
        camera.panBy(n.cx - pinch.cx, n.cy - pinch.cy);
        pinch = n;
        setHint(false);
        return;
      }
      if (!drag) return;
      const dx = p.x - drag.lx;
      const dy = p.y - drag.ly;
      if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > (drag.touch ? 9 : 5)) {
        drag.moved = true;
        setHint(false);
        setHoverIfChanged(null);
        vp.classList.add("is-dragging");
      }
      if (drag.moved && storeViewRef.current && !focusedRef.current) {
        drag.lx = p.x;
        drag.ly = p.y;
        return;
      }
      if (drag.moved) {
        camera.panBy(dx, dy);
        const t = performance.now();
        const dt = Math.max(1, t - drag.lt);
        drag.vx = drag.vx * 0.6 + (dx / dt) * 0.4;
        drag.vy = drag.vy * 0.6 + (dy / dt) * 0.4;
        drag.lt = t;
      }
      drag.lx = p.x;
      drag.ly = p.y;
    };

    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = rel(e);
      pointers.delete(e.pointerId);
      vp.classList.remove("is-dragging");
      if (pinch) {
        if (pointers.size < 2) pinch = null;
        if (pointers.size === 1) {
          const [q] = [...pointers.values()];
          drag = { sx: q.x, sy: q.y, lx: q.x, ly: q.y, lt: performance.now(), vx: 0, vy: 0, moved: true, touch: true };
        } else drag = null;
        return;
      }
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.moved) {
        // same sign as panBy(dx, dy): the glide continues the drag (negating it threw the map back)
        if (performance.now() - d.lt < 80) camera.fling(d.vx, d.vy);
        return;
      }
      if (e.type === "pointercancel") {
        setHoverIfChanged(null);
        return;
      }
      if (arrivalRef.current !== "inside" && arrivalRef.current !== "pending") {
        // arrival: the doors are the only thing to tap (the mall behind the glass waits until you're in)
        const ent = engineApiRef.current?.entrance;
        if (arrivalRef.current === "outside" && ent?.pick((p.x / camera.vw) * 2 - 1, -((p.y / camera.vh) * 2 - 1))) void enterMallRef.current();
        return;
      }
      // 3D click-only actions first (mall "Advertise here" screens)
      if (engineApiRef.current?.click?.((p.x / camera.vw) * 2 - 1, -((p.y / camera.vh) * 2 - 1))) return;
      const t = hitTest(p.x, p.y);
      if (d.touch) setHoverIfChanged(null); // mobile: release enters
      // tell world-space plugins (e.g. tap-to-walk) that this tap was a building/room tap
      if (t?.kind === "room") vp.dataset.tapRoom = String(Math.round(performance.now()));
      activate(t);
    };

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (profileRef.current) return;
      if (storeViewRef.current && !focusedRef.current) return;
      camera.stopMotion();
      setHint(false);
      const p = rel(e);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (!e.ctrlKey && Math.abs(e.deltaX) > 0.5 && e.deltaMode === 0) {
        camera.panBy(-e.deltaX, -e.deltaY); // two-finger trackpad pan
        return;
      }
      const k = e.ctrlKey ? 0.012 : 0.0018;
      camera.zoomAt(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * unit)) * k), p.x, p.y);
    };
    const leave = () => {
      if (!drag) setHoverIfChanged(null);
    };
    const prevent = (e: Event) => e.preventDefault();

    vp.addEventListener("pointerdown", down);
    vp.addEventListener("pointermove", move);
    vp.addEventListener("pointerup", up);
    vp.addEventListener("pointercancel", up);
    vp.addEventListener("pointerleave", leave);
    vp.addEventListener("wheel", wheel, { passive: false });
    document.addEventListener("gesturestart", prevent);
    document.addEventListener("gesturechange", prevent);
    return () => {
      cancelAnimationFrame(hoverRaf);
      vp.removeEventListener("pointerdown", down);
      vp.removeEventListener("pointermove", move);
      vp.removeEventListener("pointerup", up);
      vp.removeEventListener("pointercancel", up);
      vp.removeEventListener("pointerleave", leave);
      vp.removeEventListener("wheel", wheel);
      document.removeEventListener("gesturestart", prevent);
      document.removeEventListener("gesturechange", prevent);
    };
  }, [camera, hitTest, activate]);

  /* --------------------------------------------- keys -------------------------------------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (profileRef.current) return;
      const el = e.target as HTMLElement;
      if (el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName)) return;
      if (e.key === "Escape" && focusedRef.current) void exitRoom();
      else if (e.key === "Escape" && storeViewRef.current) void backToMall();
      else if (e.key === "+" || e.key === "=") void camera.zoomTo(camera.getCamera().z * 1.4, { duration: 300 });
      else if (e.key === "-" || e.key === "_") void camera.zoomTo(camera.getCamera().z / 1.4, { duration: 300 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [camera, exitRoom, backToMall]);

  /* ------------------------------------------ live data ------------------------------------------ */
  const applyNet = useCallback(
    (match: (r: LiveRoom) => boolean, net: number) => {
      const r = roomsRef.current.find(match);
      if (!r || r.netVotes === net) return;
      const before = towerTiles(r.netVotes);
      const after = towerTiles(net);
      const next = roomsRef.current.map((x) => (x === r ? { ...x, netVotes: net } : x));
      roomsRef.current = next;
      setRooms(next);
      if (after > before) {
        const owner = r.profile.ownerName;
        const who = owner && owner.toLowerCase() !== r.profile.name.toLowerCase() ? `${owner}'s ${r.profile.name}` : r.profile.name;
        toast(`${net} net votes · ${after} tiles high — ${who} just grew.`, { tone: "gold", action: { label: "Visit", slug: r.slug } });
      }
      if (after !== before) {
        setGrowing((g) => ({ ...g, [r.slug]: true }));
        window.setTimeout(
          () =>
            setGrowing((g) => {
              const n = { ...g };
              delete n[r.slug];
              return n;
            }),
          1600,
        );
      }
    },
    [toast],
  );

  const fetchWorld = useCallback(async (): Promise<LiveRoom[] | null> => {
    try {
      const r = await fetch("/api/world", { cache: "no-store" });
      if (!r.ok) return null;
      return ((await r.json()) as { rooms: LiveRoom[] }).rooms;
    } catch {
      return null;
    }
  }, []);

  const refresh = useCallback(async () => {
    const fresh = await fetchWorld();
    if (fresh) {
      roomsRef.current = fresh;
      setRooms(fresh);
    }
  }, [fetchWorld]);

  const onPlaced = useCallback(
    async (slug?: string) => {
      const fresh = await fetchWorld();
      if (!fresh) return;
      const known = new Set(roomsRef.current.map((r) => r.id));
      const added = fresh.filter((r) => !known.has(r.id));
      if (!added.length) {
        roomsRef.current = fresh;
        setRooms(fresh);
        return;
      }
      const nr = added.find((r) => r.slug === slug) ?? added[0];
      camera.setBounds(worldBounds(fresh));
      if (!focusedRef.current && !profileRef.current && !storeViewRef.current) {
        if (engineApiRef.current?.anchorOf) {
          // terrace mall: fly to the new storefront (its slot comes from the contract, before the city has it)
          const s = cellToTerrace(nr.x, nr.y);
          const p = worldToStagePx(s.position.x, s.position.y + 0.65, s.position.z);
          await camera.flyTo({ x: p.x, y: p.y, z: Math.max(camera.getCamera().z, 1.15) }, { duration: 1000 });
        } else {
          const c = cellCenter(nr.x, nr.y);
          const z = Math.max(camera.getCamera().z, Math.min(0.85, (camera.vw * 0.7) / 600));
          await camera.flyTo({ x: c.x, y: c.y - 60, z }, { duration: 1000 });
        }
      }
      setBuilding((b) => ({ ...b, ...Object.fromEntries(added.map((r) => [r.slug, true as const])) }));
      roomsRef.current = fresh;
      setRooms(fresh);
      // 3D: the scene plays its own construction; the ticker lands when the building does
      const eng = engineApiRef.current;
      // the engine gets the new rooms on the next render: wait (up to 2 s) until it knows the storefront,
      // so construct() reports the real build time and the ticker lands with the finished building
      if (eng?.anchorOf) for (let i = 0; i < 120 && !engineApiRef.current?.anchorOf?.(nr.slug); i++) await new Promise((r) => requestAnimationFrame(r));
      const buildMs = eng?.construct ? await eng.construct(nr.slug) : null;
      const tickerDelay = eng ? Math.max(0, (buildMs ?? 0) - 400) : 0;
      if (eng) {
        window.setTimeout(
          () => toast(`New neighbour moved in: ${nr.profile.name}`, { tone: "teal", action: { label: "Visit", slug: nr.slug }, durationMs: 9000 }),
          tickerDelay,
        );
      }
      if (!eng) window.setTimeout(() => {
        const vp = viewportRef.current;
        if (!vp || camera.reducedMotion) return;
        vp.classList.remove("is-shake");
        void vp.offsetWidth;
        vp.classList.add("is-shake");
        window.setTimeout(() => vp.classList.remove("is-shake"), 500);
      }, 2000);
      if (!eng) toast(`New neighbour moved in: ${nr.profile.name}`, { tone: "teal", action: { label: "Visit", slug: nr.slug }, durationMs: 9000 });
      window.setTimeout(
        () =>
          setBuilding((b) => {
            const n = { ...b };
            for (const r of added) delete n[r.slug];
            return n;
          }),
        4800,
      );
    },
    [camera, fetchWorld, toast],
  );

  // presence: heartbeat-based "N active" (distinct client ids seen in the last 30s)
  const seen = useRef(new Map<string, number>());
  const myId = useRef<string>("");
  const lastPing = useRef(0);
  const replyTimer = useRef(0);
  const ping = useCallback(() => {
    lastPing.current = Date.now();
    void fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: myId.current }), keepalive: true }).catch(
      () => {},
    );
  }, []);
  const recount = useCallback(() => {
    const now = Date.now();
    seen.current.set(myId.current, now);
    for (const [id, t] of seen.current) if (now - t > PRESENCE_WINDOW) seen.current.delete(id);
    setPresence(seen.current.size);
  }, []);

  // ONE EventSource for the whole world; plugins subscribe via onWorldEvent.
  useEffect(() => {
    myId.current = clientId();
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/events");
    } catch {
      return;
    }
    es.addEventListener("open", () => ping());
    es.addEventListener("world", (m) => {
      let evt: WorldEvent;
      try {
        evt = JSON.parse((m as MessageEvent).data);
      } catch {
        return;
      }
      for (const cb of eventListeners.current) {
        try {
          cb(evt);
        } catch (err) {
          console.warn("[world] onWorldEvent listener failed", err);
        }
      }
      if (evt.type === "presence.ping") {
        const id = String(evt.payload.clientId ?? "");
        if (!id) return;
        const isNew = !seen.current.has(id);
        seen.current.set(id, Date.now());
        recount();
        // greet newcomers so they see us quickly (jittered, rate-limited)
        if (isNew && id !== myId.current && !replyTimer.current)
          replyTimer.current = window.setTimeout(() => {
            replyTimer.current = 0;
            ping();
          }, 300 + Math.random() * 1200);
      } else if (evt.type === "room.placed") void onPlaced(typeof evt.payload.slug === "string" ? evt.payload.slug : undefined);
      else if (evt.type === "room.approved") {
        void fetchWorld().then((fresh) => {
          if (!fresh) return;
          roomsRef.current = fresh;
          setRooms(fresh);
          const r = fresh.find((x) => x.id === evt.roomId);
          if (r) toast(`${r.profile.name} just refreshed their room`, { tone: "teal", action: { label: "Visit", slug: r.slug } });
        });
      } else if (evt.type === "room.voted" && evt.roomId) applyNet((r) => r.id === evt.roomId, Number(evt.payload.netVotes ?? 0));
    });
    const beat = window.setInterval(() => {
      if (document.visibilityState === "visible") ping();
    }, PRESENCE_EVERY);
    const tally = window.setInterval(recount, 5000);
    const onVis = () => document.visibilityState === "visible" && ping();
    document.addEventListener("visibilitychange", onVis);
    recount();
    return () => {
      es?.close();
      clearInterval(beat);
      clearInterval(tally);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [applyNet, fetchWorld, onPlaced, toast, ping, recount]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setViewer(d.user ?? null))
      .catch(() => setViewer(null));
  }, []);

  /* ------------------------------------------ public API ------------------------------------------ */
  const cameraApi = useMemo<WorldApi["camera"]>(
    () => ({
      get: () => {
        const c = camera.getCamera();
        return { x: c.x, y: c.y, zoom: c.z };
      },
      panTo: (x, y, opts) => void camera.flyTo({ x, y, ...(opts?.zoom ? { z: opts.zoom } : {}) }, { animate: opts?.animate }),
      focusCell: (x, y, opts) => void camera.focusCell(x, y, { zoom: opts?.zoom, animate: opts?.animate }),
      zoomTo: (zoom) => void camera.zoomTo(zoom, { duration: 320 }),
      onChange: (cb) => camera.onCameraChange((c) => cb({ x: c.x, y: c.y, zoom: c.z })),
      screenToWorld: (clientX, clientY) => {
        const r = viewportRef.current?.getBoundingClientRect();
        return camera.screenToWorld(clientX - (r?.left ?? 0), clientY - (r?.top ?? 0));
      },
    }),
    [camera],
  );

  const api = useMemo<WorldApi>(
    () => ({
      rooms,
      roomBySlug: (slug) => bySlug.get(slug),
      viewer: viewer ?? null,
      refresh,
      camera: cameraApi,
      enteredSlug: focused,
      profileSlug: profile?.slug ?? null,
      enterRoom: (slug) => void enterRoom(slug),
      exitRoom: () => void exitRoom(),
      openProfile: (slug, tab) => openProfile(slug, tab),
      closeProfile,
      onWorldEvent: (cb) => {
        eventListeners.current.add(cb);
        return () => eventListeners.current.delete(cb);
      },
      toast: (message, opts) => toast(message, { tone: TONES[opts?.tone ?? "info"] ?? "plain", durationMs: opts?.durationMs }),
      highlight,
      daylight,
      setDaylightOverride,
      quality,
      engine: engineApi ? "3d" : "2d",
    }),
    [rooms, bySlug, viewer, refresh, cameraApi, focused, profile, enterRoom, exitRoom, openProfile, closeProfile, toast, highlight, daylight, quality, engineApi],
  );

  /* ---------------------------------------------- render ---------------------------------------------- */
  const focusedRoom = focused ? bySlug.get(focused) : undefined;
  const hoverRoom = hover?.kind === "room" ? bySlug.get(hover.slug) : undefined;
  const profileRoom = profile ? bySlug.get(profile.slug) : undefined;
  const bounds = worldBounds(rooms);
  const plazaTop = cellTop(1, 1);

  const moteW = Math.round(bounds.w / 512);
  const moteH = Math.round(bounds.h / 512);
  const motes = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: Math.round(bounds.minX - 150 + rand(i + 1) * (bounds.w + 300)),
        y: Math.round(bounds.minY - 50 + rand(i + 101) * (bounds.h + 150)),
        s: Math.round((0.6 + rand(i + 7) * 1.2) * 10) / 10,
        d: Math.round(9 + rand(i + 3) * 10),
        delay: -Math.round(rand(i + 5) * 18),
        teal: i % 4 === 0,
      })),
    // only reshuffle when the city grows noticeably
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [moteW, moteH],
  );

  const hasTileOverlay = EXTENSIONS.some((e) => e.TileOverlay);
  const hudFor = (dock: HudDock) =>
    EXTENSIONS.filter((e) => e.Hud && (e.hudDock ?? "bottom-left") === dock).map((e) => {
      const Hud = e.Hud!;
      return (
        <SlotBoundary key={e.id} name={`${e.id}.Hud`}>
          <div className="vt-dock-item" data-plugin={e.id}>
            <Hud />
          </div>
        </SlotBoundary>
      );
    });

  const roofPx = (r: LiveRoom) => worldToStagePx(r.x + 0.5, (engineApi?.buildingTopY(r.slug) ?? 0.3) + 0.05, r.y + 0.5);
  const labelAt = (r: LiveRoom) => {
    const box = roomArtBox(r.x, r.y);
    if (engineApi && focused !== r.slug) return unitSignPx(r) ?? roofPx(r);
    if (cityMode && focused !== r.slug) return { x: box.left + box.width / 2, y: box.top + 128 - buildingHeight(r) - 6 };
    return { x: box.left + box.width / 2, y: box.top + PLOT_OFFSET.y + (70 - towerRaise(r.netVotes)) * PLOT_SCALE };
  };

  return (
    <WorldContext.Provider value={api}>
      <div
        id="vt-world"
        ref={worldRef}
        suppressHydrationWarning
        className={`vt-world${focused ? " is-focus" : ""}${profile ? " has-profile" : ""}${highlighted ? " has-highlight" : ""}${railCollapsed ? " rail-collapsed" : ""}${is3d ? " engine-3d" : ""}${engineApi ? " engine-3d-ready" : ""}${engineApi?.anchorOf ? " layout-mall" : ""}${twoDGone ? " engine-3d-only" : ""}${arrival !== "inside" && arrival !== "pending" ? ` is-arrival is-arrival-${arrival}` : ""}${storeView && !focused ? " is-store-view" : ""}`}
      >
        <div ref={viewportRef} className="vt-viewport" aria-label="World map. Drag to pan, scroll or pinch to zoom.">
          {is3d && (
            <SlotBoundary name="engine3d" onError={(e) => onEngineFail(e instanceof Error ? e.message : "crash")}>
              <Suspense fallback={null}>
                <Engine3DHost
                  camera={camera}
                  rooms={rooms}
                  quality={quality}
                  daylight={daylight}
                  focused={focused}
                  hovered={hover?.kind === "room" ? hover.slug : null}
                  onApi={onEngineApi}
                  onFail={onEngineFail}
                  probe={!engineExplicit}
                  early={getEarly()}
                  onProbe={onProbe}
                />
              </Suspense>
              {focused && <div className="vt-3d-dim" />}
              {storeView && !focused && <div className="vt-store-vignette" aria-hidden="true" />}

            </SlotBoundary>
          )}
          <div id="vt-stage" ref={stageRef} className="vt-stage" suppressHydrationWarning>
            {/* ground: grid, plaza glow, open lots, plugin ground layers */}
            <div className="vt-layer vt-layer-ground" aria-hidden>
              {twoDGone ? null : assets.groundNight && assets.groundDay ? <GroundPlane bounds={bounds} night={assets.groundNight} day={assets.groundDay} /> : <GroundGrid bounds={bounds} />}
              <div className="vt-plaza-glow" style={{ left: plazaTop.x, top: plazaTop.y }} />
              {lots.map((l) => {
                const top = cellTop(l.x, l.y);
                const isHover = hover?.kind === "lot" && hover.x === l.x && hover.y === l.y;
                if (assets.lot)
                  return (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={`${l.x},${l.y}`}
                      className={`vt-lot vt-lot-img${isHover ? " is-hover" : ""}`}
                      src={assets.lot}
                      alt=""
                      style={{ left: top.x - TILE_W / 2, top: top.y - TILE_H, width: TILE_W, height: TILE_W }}
                      decoding="async"
                      draggable={false}
                    />
                  );
                return (
                  <svg
                    key={`${l.x},${l.y}`}
                    className={`vt-lot${isHover ? " is-hover" : ""}`}
                    style={{ left: top.x - TILE_W / 2, top: top.y }}
                    width={TILE_W}
                    height={TILE_H}
                    viewBox="0 0 512 256"
                  >
                    <polygon points="256,6 504,128 256,250 8,128" />
                    <path d="M240 128h32M256 112v32" className="vt-lot-plus" />
                  </svg>
                );
              })}
              {EXTENSIONS.map((e) =>
                e.GroundLayer ? (
                  <SlotBoundary key={e.id} name={`${e.id}.GroundLayer`}>
                    <e.GroundLayer />
                  </SlotBoundary>
                ) : null,
              )}
              {EXTENSIONS.map((e) =>
                e.StreetLayer ? (
                  <SlotBoundary key={`${e.id}-street`} name={`${e.id}.StreetLayer`}>
                    <e.StreetLayer />
                  </SlotBoundary>
                ) : null,
              )}
            </div>

            {/* depth: plaza + rooms in painter's order */}
            <div className="vt-layer vt-layer-depth">
              {!twoDGone && (
              <div
                className={`vt-plaza${hover?.kind === "plaza" ? " is-hover" : ""}`}
                style={{ left: PLAZA_BOX.left, top: PLAZA_BOX.top, width: PLAZA_BOX.width, height: PLAZA_BOX.height, zIndex: PLAZA_Z }}
              >
                <div className="vt-plaza-canvas" style={{ transform: `translate(${PLAZA_OFF.x}px, ${PLAZA_OFF.y}px) scale(${PLAZA_SCALE})` }}>
                  {!assets.plaza && !(assets.plazaNight && assets.plazaDay) && <PlazaSlab />}
                  {assets.plazaNight && assets.plazaDay ? (
                    <>
                      {/* src is set by the boot script / daylight effect: only the visible variant is downloaded */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="vt-plaza-img vt-night-img" suppressHydrationWarning data-plaza="night" data-src={assets.plazaNight} src={likelyDaylight < 1 ? assets.plazaNight : undefined} alt="Tribe Center plaza" width={1024} height={1080} decoding="async" fetchPriority="high" draggable={false} />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="vt-plaza-img vt-day-img" suppressHydrationWarning data-plaza="day" data-src={assets.plazaDay} src={likelyDaylight > 0 ? assets.plazaDay : undefined} alt="" width={1024} height={1080} decoding="async" fetchPriority="high" draggable={false} />
                    </>
                  ) : assets.plaza ? (
                    // Lane E plaza: 1024x1080 canvas, diamond unchanged, includes its own plinth sides
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="vt-plaza-img" suppressHydrationWarning data-plaza="single" data-src={assets.plaza} alt="Tribe Center plaza" width={1024} height={1080} decoding="async" fetchPriority="high" draggable={false} />
                  ) : (
                    <PlazaArt />
                  )}
                </div>
              </div>
              )}
              {rooms.map((r) => {
                // engine=3d: the 3D scene draws the city; the DOM only shows the entered room's interior
                if (twoDGone && focused !== r.slug) return null;
                const dist = Math.hypot(r.x - 0.5, r.y - 0.5);
                return (
                  <RoomTile
                    key={r.id}
                    room={r}
                    hovered={hoverRoom?.id === r.id}
                    focused={focused === r.slug}
                    dimmed={(!!focused && focused !== r.slug) || (!focused && !!highlighted && !highlighted.has(r.slug))}
                    building={!!building[r.slug]}
                    growing={!!growing[r.slug]}
                    highlighted={!!highlighted?.has(r.slug)}
                    eager={dist < 4}
                    priority={dist < 1.8}
                    lod={focused === r.slug ? (profile ? 1 : 2) : focused ? 0 : lodTier}
                    revealDelay={Math.round(dist * 110)}
                    assets={slabAssets}
                    hiDpi={quality === "high"}
                    Exterior={Exterior}
                    zoom={cityZoom}
                    shift={engineApi?.anchorOf && focused === r.slug ? unitShift(r) : undefined}
                  />
                );
              })}
              {!cityMode && !twoDGone && <Decor rooms={rooms} lots={lots} sheet={assets.decor} quality={quality} />}
            </div>

            {/* per-room overlays above all art, following the tower height: the host's name pill + plugin TileOverlays.
                Container = roomArtBox (256 world px square); --vt-label-top is where the pill's top sits, so plugins can
                anchor above it. When a plugin renders something, the pill drops below the plugin's sign (CSS :has). */}
            <div className="vt-layer vt-layer-tiles">
              {rooms.map((r) => {
                const box0 = roomArtBox(r.x, r.y);
                // units away from their cells: the box sits on the unit (its floor point (128,192) on the unit floor)
                const uf = engineApi?.anchorOf ? unitFloorPx(r) : null;
                const sh = uf && focused === r.slug ? unitShift(r) : NO_SHIFT;
                const box = uf && focused !== r.slug ? { ...box0, left: uf.x - 128, top: uf.y - 192 } : { ...box0, left: box0.left + sh.x, top: box0.top + sh.y };
                return (
                  <div
                    key={r.id}
                    className={`vt-tile-overlay${cityMode && focused !== r.slug ? " is-city" : ""}${focused && focused !== r.slug ? " is-dimmed" : ""}${focused ? " is-focus" : ""}${hoverRoom?.id === r.id ? " is-hover" : ""}${highlighted && !highlighted.has(r.slug) ? " is-faded" : ""}${highlighted?.has(r.slug) ? " is-on" : ""}`}
                    data-slug={r.slug}
                    style={
                      {
                        left: box.left,
                        top: box.top,
                        width: box.width,
                        height: box.height,
                        transform: engineApi && focused !== r.slug ? undefined : `translateY(${-towerRaise(r.netVotes) * PLOT_SCALE}px)`,
                        "--brand": brandOf(r.profile),
                        "--vt-label-top": `${LABEL_TOP}px`,
                        // terrace mall: where the fascia sits inside this box (launch badges pin to its right corner)
                        ...(uf && focused !== r.slug
                          ? {
                              "--vt-fascia-top": `${(unitSignPx(r)?.y ?? uf.y - 100) - box.top - 4}px`,
                              "--vt-fascia-right": `${128 + cellToTerrace(r.x, r.y).width * 64 - 14}px`,
                            }
                          : null),
                      } as React.CSSProperties
                    }
                  >
                    <div
                      className="vt-pill"
                      style={{
                        left: box.width / 2,
                        top:
                          engineApi && focused !== r.slug
                            ? (unitSignPx(r) ?? roofPx(r)).y - box.top
                            : cityMode && focused !== r.slug
                              ? 128 - buildingHeight(r) - 6
                              : LABEL_TOP + LABEL_H,
                      }}
                    >
                      <button type="button" className="vt-pill-btn" onClick={() => void enterRoom(r.slug)} aria-label={`Visit ${r.profile.name}`}>
                        <i />
                        {r.profile.name}
                      </button>
                    </div>
                    {hasTileOverlay && (
                      <div className="vt-tile-plugins">
                        {EXTENSIONS.map((e) =>
                          e.TileOverlay ? (
                            <SlotBoundary key={e.id} name={`${e.id}.TileOverlay`}>
                              <e.TileOverlay room={r} />
                            </SlotBoundary>
                          ) : null,
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* actors (avatars, visitors) */}
            <div className="vt-layer vt-layer-actors">
              {EXTENSIONS.map((e) =>
                e.ActorsLayer ? (
                  <SlotBoundary key={e.id} name={`${e.id}.ActorsLayer`}>
                    <e.ActorsLayer />
                  </SlotBoundary>
                ) : null,
              )}
            </div>

            {/* host overlay: motes, labels, mainframe hotspot */}
            <div className="vt-layer vt-layer-overlay">
              {motes.map((m, i) => (
                <i
                  key={i}
                  className={`vt-mote${m.teal ? " is-teal" : ""}`}
                  style={{ left: m.x, top: m.y, ["--s" as string]: m.s, animationDuration: `${m.d}s`, animationDelay: `${m.delay}s` }}
                />
              ))}
              {hoverRoom && !profile && (
                <HoverLabel
                  key={hoverRoom.slug}
                  at={labelAt(hoverRoom)}
                  title={hoverRoom.profile.name}
                  sub={hoverRoom.profile.category}
                  cta={focused !== hoverRoom.slug ? "Visit" : undefined}
                  brand={brandOf(hoverRoom.profile)}
                />
              )}
              {hover?.kind === "plaza" && !profile && (
                <HoverLabel key="plaza" at={{ x: plazaTop.x, y: plazaTop.y - 128 }} title="Tribe Center" sub="The plaza at the heart of the world" gold />
              )}
              {hover?.kind === "lot" && (
                <HoverLabel key={`lot${hover.x},${hover.y}`} at={{ ...cellCenter(hover.x, hover.y), y: cellCenter(hover.x, hover.y).y - 16 }} title="Open lot" sub="Your room could be here" gold />
              )}
              {focusedRoom &&
                EXTENSIONS.map((e) => {
                  if (!e.InteriorOverlay) return null;
                  const IO = e.InteriorOverlay;
                  const rb = roomArtBox(focusedRoom.x, focusedRoom.y);
                  const ush = unitShift(focusedRoom);
                  const box = {
                    left: rb.left + PLOT_OFFSET.x + ush.x,
                    top: rb.top + PLOT_OFFSET.y - towerRaise(focusedRoom.netVotes) * PLOT_SCALE + ush.y,
                    width: 512 * PLOT_SCALE,
                    height: 512 * PLOT_SCALE,
                  };
                  return (
                    <div key={e.id} className="vt-interior-overlay" data-plugin={e.id}>
                      <SlotBoundary name={`${e.id}.InteriorOverlay`}>
                        <IO room={focusedRoom} box={box} />
                      </SlotBoundary>
                    </div>
                  );
                })}
              {focusedRoom && (
                <MainframeHotspot ref={hotspotRef} room={focusedRoom} active={!profile} shift={unitShift(focusedRoom)} onOpen={(rect) => openProfile(focusedRoom.slug, null, rect)} />
              )}
            </div>

            {/* sky: plugin effects above everything in the world */}
            <div className="vt-layer vt-layer-sky">
              {EXTENSIONS.map((e) =>
                e.SkyLayer ? (
                  <SlotBoundary key={e.id} name={`${e.id}.SkyLayer`}>
                    <e.SkyLayer />
                  </SlotBoundary>
                ) : null,
              )}
            </div>
          </div>
        </div>

        {/* screen-space plugin overlays (tints, vignettes) */}
        <div className="vt-screen-overlays" aria-hidden>
          {EXTENSIONS.map((e) =>
            e.ScreenOverlay ? (
              <SlotBoundary key={e.id} name={`${e.id}.ScreenOverlay`}>
                <e.ScreenOverlay />
              </SlotBoundary>
            ) : null,
          )}
        </div>

        {storeView && <div className={`vt-store-dip${storeDip ? " is-on" : ""}`} aria-hidden="true" />}
        {storeView && !focused && !storeDip && (
          <div className="vt-store-ui" role="group" aria-label={`${bySlug.get(storeView)?.profile.name ?? storeView} store front`}>
            <button type="button" className="vt-store-back" onClick={() => void backToMall()}>
              ‹ Back to mall
            </button>
            <button type="button" className="vt-store-enter" onClick={() => void enterStore(storeView)}>
              Enter {bySlug.get(storeView)?.profile.name ?? ""}
            </button>
          </div>
        )}

        {/* ------------------------------------------- HUD ------------------------------------------- */}
        <div className="vt-dock vt-dock-top-left">
          <header className="vt-hud-left">
            <Link
              href="/"
              className="vt-wordmark"
              onClick={(e) => {
                e.preventDefault();
                if (focused) void exitRoom();
                else void camera.flyTo(fitCam());
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="vt-logo-mark" src="/brand/vibe-tribe-mark.svg" alt="" width={24} height={24} />
              Vibe Tribe
            </Link>
            {focusedRoom ? (
              <div className="vt-title-row">
                <button className="vt-back" onClick={() => void exitRoom()}>
                  {storeView ? "‹ Store front" : "‹ World map"}
                </button>
                <h1 className="vt-title" key={focusedRoom.slug}>
                  {focusedRoom.profile.name}
                </h1>
              </div>
            ) : arrival !== "inside" && arrival !== "pending" ? (
              <h1 className="vt-title">The Terrace Mall</h1>
            ) : (
              <h1 className="vt-title">World map</h1>
            )}
          </header>
          {hudFor("top-left")}
        </div>

        <div className="vt-dock vt-dock-top-right">
          <div className="vt-hud-right">
            <div className="vt-hud-actions">
              {viewer === undefined ? (
                <span className="vt-signin is-loading" />
              ) : viewer ? (
                <a className="vt-signin" href="/dashboard" title={`Signed in as ${viewer.displayName}`}>
                  <span className="vt-avatar">{viewer.displayName.slice(0, 1).toUpperCase()}</span>
                  <span className="vt-hide-sm">{viewer.displayName}</span>
                </a>
              ) : (
                <a className="vt-signin" href={`/login?next=${encodeURIComponent(profile ? `/p/${profile.slug}` : "/")}`}>
                  Sign in
                </a>
              )}
              <a className="vt-btn vt-btn-gold vt-open-room" href="/dashboard">
                Open a room
              </a>
            </div>
            <div className="vt-active" title="Visitors on the map right now">
              <span className="vt-live-dot" /> {presence ?? 1} active
            </div>
          </div>
          {hudFor("top-right")}
        </div>

        <div className="vt-dock vt-dock-left">{hudFor("left")}</div>
        <div className="vt-dock vt-dock-right">{hudFor("right")}</div>

        <div className="vt-dock vt-dock-bottom-right">
          {EXTENSIONS.some((e) => e.Hud) && (
            <button className="vt-rail-toggle" onClick={toggleRail} aria-expanded={!railCollapsed} aria-label={railCollapsed ? "Show tools" : "Hide tools"} title={railCollapsed ? "Show tools" : "Hide tools"}>
              <RailGlyph open={!railCollapsed} />
            </button>
          )}
          {hudFor("bottom-right")}
          {engineApi?.entrance && arrival === "inside" && (
            <button className="vt-daylight vt-exit-entrance" onClick={() => void exitToEntrance()} aria-label="Exit to entrance" title="Exit to entrance">
              <DoorGlyph />
            </button>
          )}
          <button
            className="vt-daylight vt-engine-btn"
            onClick={toggleEngine}
            aria-pressed={engineMode === "3d"}
            aria-label={engineMode === "3d" ? "Switch to the 2D map" : "Try the 3D city"}
            title={engineMode === "3d" ? "Switch to the 2D map" : "Try the 3D city"}
          >
            <span>{engineMode === "3d" ? "2D" : "3D"}</span>
          </button>
          <div className={`vt-quality${qualityOpen ? " is-open" : ""}`}>
            <button className="vt-daylight vt-quality-btn" onClick={() => setQualityOpen((o) => !o)} aria-expanded={qualityOpen} aria-label={`Render quality: ${qualityPref}`} title={`Quality: ${qualityPref === "auto" ? `Auto (${quality})` : qualityPref}`}>
              <span>{qualityPref === "auto" ? "A" : qualityPref[0].toUpperCase()}</span>
            </button>
            {qualityOpen && (
              <div className="vt-quality-menu" role="menu" aria-label="Render quality">
                {(["auto", "low", "medium", "high"] as const).map((q) => (
                  <button key={q} role="menuitemradio" aria-checked={qualityPref === q} className={qualityPref === q ? "is-on" : ""} onClick={() => chooseQuality(q)}>
                    {q === "auto" ? `Auto · ${qualityAuto}` : q[0].toUpperCase() + q.slice(1)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="vt-daylight"
            onClick={() => setDaylightOverride((o) => (o == null ? (daylightAuto >= 0.5 ? 0 : 1) : o >= 0.5 ? (daylightAuto >= 0.5 ? null : 0) : daylightAuto < 0.5 ? null : 1))}
            aria-label={daylight >= 0.5 ? "Switch to night" : "Switch to day"}
            title={`${daylightOverride == null ? "Following your local time" : "Manual"} · click for ${daylight >= 0.5 ? "night" : "day"}`}
          >
            {daylight >= 0.5 ? <MoonGlyph /> : <SunGlyph />}
          </button>
          {/* T-9 weather (the 3D mall world only): Live or one of six fixed states */}
          {engineApi?.anchorOf && <WeatherPicker className="vt-weather" />}
          <div className="vt-zoom" role="group" aria-label="Zoom">
            <button aria-label="Zoom out" onClick={() => void camera.zoomTo(camera.getCamera().z / 1.5, { duration: 320 })}>
              −
            </button>
            <button aria-label="Zoom in" onClick={() => void camera.zoomTo(camera.getCamera().z * 1.5, { duration: 320 })}>
              +
            </button>
          </div>
        </div>

        {(arrival === "outside" || arrival === "entering") && (
          <div className="vt-arrival" role="region" aria-label="Mall entrance" ref={arrivalPinRef}>
            <span className="vt-arrival-kicker">Welcome to the Terrace Mall</span>
            <button className="vt-enter-mall" onClick={() => void enterMall()} disabled={arrival !== "outside"} autoFocus>
              <DoorGlyph /> Enter the mall
            </button>
            <span className="vt-arrival-sub">
              or <span className="vt-hide-sm">click</span>
              <span className="vt-show-sm">tap</span> the golden doors
            </span>
          </div>
        )}

        <div className="vt-dock vt-dock-bottom-center">
          {hudFor("bottom-center")}
          {focusedRoom && !profile ? (
            <div className="vt-room-hint" key={focusedRoom.slug}>
              Tap the <b>mainframe</b> to meet {focusedRoom.profile.ownerName}
            </div>
          ) : (
            <div className={`vt-hint${hint ? "" : " is-hidden"}`} aria-hidden={!hint}>
              <HandGlyph /> Drag to pan<span className="vt-hide-sm"> · scroll to zoom · click a room</span>
              <span className="vt-show-sm"> · pinch · tap a room</span>
            </div>
          )}
        </div>

        <div className="vt-dock vt-dock-bottom-left">
          {hudFor("bottom-left")}
          <div className="vt-toasts" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className={`vt-toast is-${t.tone ?? "plain"}`}>
                <span className="vt-toast-dot" />
                <span className="vt-toast-text">{t.text}</span>
                {t.action &&
                  (t.action.href ? (
                    <a href={t.action.href} className="vt-toast-action">
                      {t.action.label}
                    </a>
                  ) : (
                    <button className="vt-toast-action" onClick={() => t.action?.slug && void enterRoom(t.action.slug)}>
                      {t.action.label}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </div>

        {/* screen-reader / keyboard access to every room */}
        <nav className="vt-sr" aria-label="Rooms">
          <ul>
            {rooms.map((r) => (
              <li key={r.id}>
                <button onClick={() => openProfile(r.slug)}>
                  {r.profile.name} — {r.profile.tagline}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {children}

        {profileRoom && (
          <ProfilePanel
            key={profileRoom.slug}
            room={profileRoom}
            origin={profile?.origin ?? null}
            initialTab={profile?.tab}
            tabNonce={profile?.nonce}
            signedIn={viewer === undefined ? undefined : !!viewer}
            onClose={closeProfile}
            onToast={(t) => toast(t)}
            onVoted={(slug, net) => applyNet((r) => r.slug === slug, net)}
            extensions={EXTENSIONS}
          />
        )}
      </div>
    </WorldContext.Provider>
  );
}

/* ---------------------------------------------- pieces ---------------------------------------------- */

function HoverLabel({ at, title, sub, cta, gold, brand }: { at: { x: number; y: number }; title: string; sub?: string; cta?: string; gold?: boolean; brand?: string }) {
  return (
    <div className={`vt-label${gold ? " is-gold" : ""}`} style={{ left: at.x, top: at.y, ["--brand" as string]: brand ?? "#F2C06B" }}>
      <div className="vt-label-inner">
        <div className="vt-label-box">
          <strong>{title}</strong>
          {sub && <span>{sub}</span>}
          {cta && <em>{cta} →</em>}
        </div>
        <i className="vt-label-line" />
        <i className="vt-label-dot" />
      </div>
    </div>
  );
}

type HotspotProps = { room: LiveRoom; active: boolean; onOpen: (rect: DOMRect) => void; shift?: { x: number; y: number }; ref?: React.Ref<HTMLButtonElement> };
function MainframeHotspot({ room, active, onOpen, shift = NO_SHIFT, ref }: HotspotProps) {
  const m = room.mainframe;
  const raise = towerRaise(room.netVotes);
  const p0 = plotToWorld(room.x, room.y, m.x, m.y - raise);
  const p = { x: p0.x + shift.x, y: p0.y + shift.y };
  return (
    <button
      ref={ref}
      className={`vt-hotspot${active ? "" : " is-idle"}`}
      style={{ left: p.x, top: p.y, width: m.w * PLOT_SCALE, height: m.h * PLOT_SCALE }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(e.currentTarget.getBoundingClientRect());
      }}
      aria-label={`Meet the owner of ${room.profile.name}`}
    >
      <i className="vt-hotspot-ring" />
      <i className="vt-hotspot-ring is-2" />
      <span className="vt-hotspot-hint">
        <span>Meet the owner</span>
      </span>
    </button>
  );
}

function GroundGrid({ bounds }: { bounds: ReturnType<typeof worldBounds> }) {
  const pad = TILE_W * 3;
  const x = Math.floor((bounds.minX - pad) / TILE_W) * TILE_W;
  const y = Math.floor((bounds.minY - pad) / TILE_H) * TILE_H;
  const w = Math.ceil((bounds.w + pad * 2) / TILE_W + 1) * TILE_W;
  const h = Math.ceil((bounds.h + pad * 2) / TILE_H + 1) * TILE_H;
  return (
    <svg className="vt-grid" style={{ left: x, top: y }} width={w} height={h} viewBox={`${x} ${y} ${w} ${h}`}>
      <defs>
        <pattern id="vtIsoGrid" x={0} y={0} width={TILE_W} height={TILE_H} patternUnits="userSpaceOnUse">
          <path d={`M0 0 L${TILE_W / 2} ${TILE_H / 2} L${TILE_W} 0 M0 ${TILE_H} L${TILE_W / 2} ${TILE_H / 2} L${TILE_W} ${TILE_H}`} fill="none" stroke="#566675" strokeWidth={1} />
        </pattern>
        <radialGradient id="vtGridFade" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.55} />
          <stop offset="65%" stopColor="#fff" stopOpacity={0.18} />
          <stop offset="100%" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
        <mask id="vtGridMask">
          <rect x={x} y={y} width={w} height={h} fill="url(#vtGridFade)" />
        </mask>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill="url(#vtIsoGrid)" mask="url(#vtGridMask)" />
    </svg>
  );
}

function RailGlyph({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M14.5 4.5v15" />
      <path d={open ? "M8 10l2 2-2 2" : "M10 10l-2 2 2 2"} />
    </svg>
  );
}
function SunGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
    </svg>
  );
}
function DoorGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 21V10a7 7 0 0 1 14 0v11" />
      <path d="M12 21V8" />
      <path d="M3 21h18" />
    </svg>
  );
}

function MoonGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
    </svg>
  );
}
function HandGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-6.5v-1a1.5 1.5 0 0 1 3 0V12m0-5.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.5 14a1.6 1.6 0 0 1 2.6-1.8L8 13.5" />
    </svg>
  );
}
