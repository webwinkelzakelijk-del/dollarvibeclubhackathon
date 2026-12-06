"use client";
/**
 * HOLO WORLD HOST (H-5). One full-screen canvas that never scrolls: H-2's map + H-3's blocks + H-1's HUD, with the
 * brief's flows kept here: entry (boot -> how-to -> map), hover / click, room view -> mainframe -> profile, close
 * returns to the same spot, /p/<slug> centred with the profile open, votes, SSE world events (live construction
 * on approval), 2D fallback (the classic World, lazily) when the device cannot run it. Contract: ./contract.ts.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WorldEvent } from "@/lib/events";
import type { LiveRoom, Toast, ToastTone, Viewer } from "../types";
import { ProfilePanel } from "../ProfilePanel";
import { towerTiles } from "../iso";
import { engineFailedThisSession, hasWebGL2, markEngineFailed } from "../engine3d/mode";
import type { HoloCameraState, HoloMap, HostBlocks, Tier } from "./contract";
import { loadBlocks, loadClouds, loadMap, loadRoom, loadSpace, STANDINS } from "./lanes";
import { CELL as CELL_M, MAP_HALF } from "@/features/holo/map/district";
import { brandPosition } from "@/features/holo/blocks/layout";
import { Boot, HowTo, Hud, holoToast } from "./lanes-ui";
import { dismissToast } from "@/features/holo/ui/panels";
import { BlocksOverlay } from "@/features/holo/blocks/BlocksOverlay";
import { attachSeason, seasonGreeting, type SeasonAttach } from "@/features/holo/season/host";
import { applySeason } from "@/features/holo/season/state";
import { SEASON_EVENT } from "@/features/holo/season/types";
import { SpaceOverlay } from "@/features/holo/space3d/SpaceOverlay";
import type { SpaceApi } from "@/features/holo/space3d/types";
import type { BlocksHandle } from "@/features/holo/blocks/types";
import type { BillboardsBlocks, BillboardsHandle, BillboardsMap } from "@/features/holo/billboards";
import type { DayNightHandle, DayNightMap } from "@/features/holo/daynight";
import { DayNightToggle } from "@/features/holo/daynight/DayNightToggle";
import type { FlagsBlocks, FlagsHandle, FlagsMap } from "@/features/holo/flags";
import { prefersReducedMotion } from "@/features/holo/tokens";
import { holoSound, useHoloAudioScene, useHoloSound } from "@/features/holo/ui/sound";
import type { LifeHandle } from "@/features/holo/life";
import { CityTicker } from "@/features/holo/life/Ticker";
import { NextLaunchChip } from "@/features/engage/NextLaunchChip";
import { useWelcomeBack } from "@/features/engage/useWelcomeBack";
import { HoloWorldProvider, useHoloWorldApi, useProfileExtensions, useWorldEventHub } from "@/features/holo-profile";
import { HoloHome, homeSkipped, type HomeTvHost } from "@/features/holo/ui/home";
import "../world.css";
import "./holo-world.css";

/** deep link start point: the brand's spot on the ring (same as the map's cellToWorld, before the map exists) */
const startAtOf = (r: LiveRoom, all: readonly LiveRoom[]) => {
  // C-2: brands stand on a ring around the plaza (grouped by category), not on their raw grid cell
  const p = brandPosition(r, all, CELL_M);
  return { x: p.x, y: 0, z: p.z };
};

/** R-3: the brand-space door (open / ring the bell / locked) on the first room view; lazy, never on first paint */
const RoomDoor = lazy(() => import("@/features/live/ui/RoomDoor").then((m) => ({ default: m.RoomDoor })));

/** F-4: the room's Downloads shelf (inside a room) + the owner's private live-build dock; lazy, never on first paint */
const AgentsWorldLayer = lazy(() => import("@/features/agents/ui/WorldLayer").then((m) => ({ default: m.AgentsWorldLayer })));

/** 2D fallback in HOLO style (H-3, no three.js): no WebGL2, software GPU, a failed start, or the 2D engine chosen */
const HoloFlat = lazy(() => import("@/features/holo/flat").then((m) => ({ default: m.HoloFlatWorld })));
/** F-3 discovery + return loops (guided tour, follow pins + alerts, Tribe Charts): DOM only, loaded after the engine */
const DiscoverLayer = lazy(() => import("@/features/discover/client/DiscoverLayer").then((m) => ({ default: m.DiscoverLayer })));

/** the visitor (or e2e) chose the 2D engine: ?engine=2d, or the persisted vt_engine choice */
function chose2d(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get("engine");
    if (q) return q === "2d";
    return localStorage.getItem("vt_engine") === "2d";
  } catch {
    return false;
  }
}

/** C-6: boot (CRT) -> home (landing stage) -> howto -> map; the map canvas stays hidden + paused until the handover */
type Entry = "boot" | "home" | "howto" | "map";
type Props = { initialRooms: LiveRoom[]; initialSlug?: string | null; initialTab?: string | null };

const SEEN_KEY = "vt_holo_seen";
/** descent mode ends below this camera altitude (m): C-8's CLOUD_BASE (kept here so the host does not import the clouds) */
const DESCENT_ABOVE = 1500;
/** entering the district (home dive / boot / how-to) starts this far out: above the cloud layer (= the home strip's END) */
const ENTRY_DIST = 4400;
const DRAG_PX = 6;
/** close-up fly distance (m) for a new neighbour (the map resolves it against its near limit / block collision) */
const FLY_DIST = 220;
/** device tier on <html> so the CSS kit can drop blur etc. on weak devices (src/styles/holo.css) */
const setHtmlTier = (t: number) => document.documentElement.setAttribute("data-holo-tier", String(t));
const TONES: Record<string, ToastTone> = { celebrate: "gold", success: "teal", info: "plain" };

type HostStats = { frames: number; lastFrameMs: number; totalMs: number; firstFrameAt: number; detailAt: number; drawCalls: number; triangles: number; ambientFps: number };

export function HoloWorld({ initialRooms, initialSlug = null, initialTab = null }: Props) {
  const startSlug = initialSlug && initialRooms.some((r) => r.slug === initialSlug) ? initialSlug : null;
  const [rooms, setRooms] = useState<LiveRoom[]>(initialRooms);
  const roomsRef = useRef(rooms);
  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const [entry, setEntry] = useState<Entry>(startSlug ? "map" : "boot");
  /** C-6: the map canvas may paint (deep links: at once; otherwise when the boot / home hand over) */
  const [showMap, setShowMap] = useState(!!startSlug);
  const showMapRef = useRef(showMap);
  const [online, setOnline] = useState(1);
  /** C-6: the home stage follows the boot (it does not need the map), so the boot's bar need not wait for the map */
  const [homeNext, setHomeNext] = useState(false);
  /** H-TV: the home TV is drawing on the map canvas (the canvas shows while the map is otherwise held) */
  const [tvLive, setTvLive] = useState(false);
  /** descent mode after the home's district dive (map above the clouds): shows the 'SCROLL TO DESCEND' hint */
  const [descending, setDescending] = useState(false);
  const tvUsed = useRef(false);
  const [shortBoot, setShortBoot] = useState(false);
  const [progress, setProgress] = useState(0.05);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ slug: string; tab: string | null; nonce: number; origin: DOMRect | null } | null>(
    startSlug ? { slug: startSlug, tab: initialTab, nonce: 0, origin: null } : null,
  );
  const profileRef = useRef(profile);
  const [roomView, setRoomView] = useState<string | null>(null);
  const roomViewRef = useRef(roomView);
  useEffect(() => {
    profileRef.current = profile;
    roomViewRef.current = roomView;
  }, [profile, roomView]);
  /** C-8 cloud layer (no clouds in a room view) */
  const cloudsRef = useRef<{ setRoomView: (open: boolean) => void; setTier: (t: Tier) => void; dispose: () => void; state: unknown } | null>(null);
  useEffect(() => cloudsRef.current?.setRoomView(!!roomView), [roomView]);
  /** the mounted engine, as state (render reads this, never the refs) */
  const [engine, setEngine] = useState<{ map: HoloMap; blocks: HostBlocks } | null>(null);
  const [vpSize, setVpSize] = useState({ w: 1440, h: 900 });
  const [hover, setHover] = useState<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  const [cam, setCam] = useState<HoloCameraState | null>(null);
  const [overlayTick, setOverlayTick] = useState(0);
  const [viewer, setViewer] = useState<Viewer | undefined>(undefined);
  const [highlighted, setHighlighted] = useState<string[] | null>(null);
  /** F-3: bumped by the how-to "Take the tour" button -> the discovery layer starts the guided tour */
  const [tourNonce, setTourNonce] = useState(0);
  const sound = useHoloSound();
  // C-7 ambient score: home bed (+ CRT hum) through the boot and how-to, the city bed on the map, the room bed inside
  useHoloAudioScene(entry === "boot" ? "boot" : entry === "home" || entry === "howto" ? "home" : roomView ? "room" : "city");
  const worldHub = useWorldEventHub(); // C-9: fans the ONE EventSource out to profile plugins

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const hotspotRef = useRef<HTMLButtonElement>(null);
  const mapRef = useRef<HoloMap | null>(null);
  const blocksRef = useRef<HostBlocks | null>(null);
  /** F-2 seasons (snow, lights, tree, wreaths; loads its three.js layer only when a season is on) */
  const seasonRef = useRef<SeasonAttach | null>(null);
  /** C-5 billboards + reflective streets */
  const bbRef = useRef<BillboardsHandle | null>(null);
  /** F-1 living city (presence pulses + trails, construction spectacle, city feed) */
  const lifeRef = useRef<LifeHandle | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const [lifeFeed, setLifeFeed] = useState<LifeHandle["feed"] | null>(null);
  /** D-1 day & night (maquette / neon sweep, sun shadow, light uniforms) */
  const dnRef = useRef<DayNightHandle | null>(null);
  const [dn, setDn] = useState<DayNightHandle | null>(null);
  /** FLAGS lane: rooftop brand flags (cloth near the camera, shader waves far away; never cover signs / labels / screens) */
  const flagsRef = useRef<FlagsHandle | null>(null);

  /* ------------------------------------------------ toasts ------------------------------------------------ */
  const enterRoomRef = useRef<(slug: string) => void>(() => {});
  const toast = useCallback((text: string, o: { tone?: ToastTone; action?: Toast["action"]; durationMs?: number } = {}) => {
    const slug = o.action?.slug;
    holoToast(
      {
        title: text,
        tone: o.tone === "gold" ? "gold" : o.tone === "teal" ? "teal" : "glow",
        action: slug ? { label: o.action?.label ?? "Visit", onClick: () => enterRoomRef.current(slug) } : undefined,
      },
      o.durationMs ?? 6000,
    );
  }, []);

  // F-1: construction as spectacle (crane + scaffold, floor by floor, sparks, confetti, every city screen announces the
  // new neighbour); the camera is never forced: "Watch NAME move in" flies there for whoever wants to see it
  const spectacle = useCallback(
    (nr: LiveRoom) => {
      const b = blocksRef.current;
      const life = lifeRef.current;
      const ms = life ? life.construct(nr.slug) : b ? b.construct(nr.slug) : 0;
      bbRef.current?.takeover?.(nr.slug, Math.max(20_000, (ms || 0) + 14_000));
      if (b && !roomViewRef.current && !profileRef.current) {
        // gone once the building stands (or as soon as Watch is pressed) so the confetti moment stays clear
        const id = holoToast(
          {
            title: `Watch ${nr.profile.name} move in`,
            tone: "gold",
            action: {
              label: "Watch",
              onClick: () => {
                dismissToast(id);
                void (b as unknown as BlocksHandle).flyToBrand?.(nr.slug);
              },
            },
          },
          Math.max(5000, (ms || 0) - 300),
        );
      }
      // the welcome lands after the confetti burst
      window.setTimeout(() => toast(`New neighbour moved in: ${nr.profile.name}`, { tone: "teal", action: { label: "Visit", slug: nr.slug }, durationMs: 9000 }), Math.max(0, (ms || 0) + (lifeRef.current ? 2400 : -400)));
      return ms;
    },
    [toast],
  );
  const spectacleRef = useRef(spectacle);
  useEffect(() => {
    spectacleRef.current = spectacle;
  }, [spectacle]);
  /* ------------------------------------------------- URL -------------------------------------------------- */
  const syncUrl = (slug: string | null) => {
    try {
      const path = slug ? `/p/${slug}` : "/";
      if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path + window.location.search);
    } catch {}
  };

  /* ------------------------------------------------ entry ------------------------------------------------- */
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    // holo is behind ?world=holo until it is the default: remember the choice for this browser
    if (sp.get("world") === "holo" || sp.get("world") === "classic") document.cookie = `vt_world=${sp.get("world")}; path=/; max-age=31536000; samesite=lax`;
    const forced = sp.get("boot") === "1";
    if (sp.get("boot") === "0") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL once on mount
      setEntry("map");
      setShowMap(true);
      return;
    }
    let seen = false;
    try {
      seen = !!localStorage.getItem(SEEN_KEY);
    } catch {}
    setHomeNext(!homeSkipped());
    if (startSlug && !forced) setEntry("map");
    else {
      setEntry("boot");
      setShortBoot(seen && !forced);
    }
  }, [startSlug]);
  const bootPlayed = useRef(false);
  const bootDone = useCallback(() => {
    bootPlayed.current = true;
    let seen = false;
    try {
      seen = !!localStorage.getItem(SEEN_KEY);
    } catch {}
    const forced = new URLSearchParams(window.location.search).get("boot") === "1";
    // C-6: the home stage comes next, unless the visitor ticked "Skip intro" (then straight on, as before)
    if (!homeSkipped()) return setEntry("home");
    setShowMap(true);
    setEntry(seen && !forced ? "map" : "howto");
  }, []);
  /** C-6 home: ENTER (or a launch pick) is half-way through the dive -> the city shows under the home stage */
  const homeEnter = useCallback(() => {
    setShowMap(true);
  }, []);
  /** F-3: the home's "Take the tour" -> after the dive, straight to the map and the guided tour (no how-to) */
  const tourAfterHome = useRef(false);
  const homeGone = useCallback((slug: string | null) => {
    if (tourAfterHome.current && !slug) {
      tourAfterHome.current = false;
      try {
        localStorage.setItem(SEEN_KEY, "1");
      } catch {}
      setEntry("map");
      setTourNonce((n) => n + 1);
      return;
    }
    let seen = false;
    try {
      seen = !!localStorage.getItem(SEEN_KEY);
    } catch {}
    const forced = new URLSearchParams(window.location.search).get("boot") === "1";
    if (slug) {
      // a launch pick: straight into that room
      setEntry("map");
      window.setTimeout(() => enterRoomRef.current(slug), 350);
      return;
    }
    // the district dive lands above the clouds: descent mode (wheel-down / swipe-up carries on down to home zoom)
    mapRef.current?.setDescent?.(true, DESCENT_ABOVE);
    setEntry(seen && !forced ? "map" : "howto");
  }, []);
  const howtoDone = useCallback(() => {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {}
    holoSound.play("whoosh");
    setEntry("map");
  }, []);
  // the tile reveal plays when the visitor actually reaches the map. After the CRT boot the intro match-cuts onto
  // the home view (C-1), so the map is revealed from the home view at the cut and the how-to sits over the finished city;
  // ?boot=0 and share links (no boot) keep the animated reveal.
  // C-6: the map renders nothing on screen until showMap: then it un-pauses and reveals (from the home view after the
  // boot / home stage, with the kinetic pulse when it comes out of the home dive)
  const revealed = useRef(false);
  useEffect(() => {
    showMapRef.current = showMap;
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setPaused?.(!showMap && !tvLive);
    if (tvLive) tvUsed.current = true;
    if (!showMap || revealed.current) return;
    revealed.current = true;
    const afterBoot = bootPlayed.current;
    // boot (home stage skipped) -> how-to / map: start above the clouds too, the descent carries on down to home zoom
    // (the home dive lands there by itself; share links and ?boot=0 never get here with afterBoot)
    if (afterBoot && entry !== "home" && !startSlug) {
      const k = Math.min(1.5, Math.max(1, Math.sqrt(1.25 / (window.innerWidth / Math.max(1, window.innerHeight))))); // phones: a little further (= the strip)
      m.aimCamera?.(0, 0, Math.min(6200, ENTRY_DIST * k), 0, true);
      m.setDescent?.(true, DESCENT_ABOVE);
    }
    void m.reveal(afterBoot ? { fromHome: true, ms: 500 } : undefined);
    // H-TV: the TV dive plays its own pulse across the handover
    if (afterBoot && entry === "home" && !tvUsed.current) m.kineticPulse?.(1, 0.95, 0.85);
  }, [showMap, entry, ready, tvLive, startSlug]);
  // H-TV: film grain rides in the map's output pass on the map (the CSS grain covers boot / home / how-to)
  useEffect(() => {
    if (!ready) return;
    mapRef.current?.setGrain?.(entry === "map");
  }, [entry, ready]);

  /* ----------------------------------------- room view / profile ------------------------------------------ */
  const enterRoom = useCallback(async (slug: string) => {
    const b = blocksRef.current;
    if (!b || !roomsRef.current.some((r) => r.slug === slug)) return;
    // C-7: fly-to whoosh, a riser under the dive, the room "opens" (scan) on arrival
    holoSound.play("whoosh");
    holoSound.play("riser", { delay: 0.35 });
    setRoomView(slug);
    await b.focus(slug);
    if (roomViewRef.current === slug) holoSound.play("door", { gain: 0.8 });
  }, []);
  useEffect(() => {
    enterRoomRef.current = (slug: string) => void enterRoom(slug);
  }, [enterRoom]);
  const openProfile = useCallback((slug: string, tab: string | null = null, origin: DOMRect | null = null) => {
    holoSound.play("open");
    setProfile((p) => ({ slug, tab, nonce: (p?.nonce ?? 0) + 1, origin }));
    syncUrl(slug);
  }, []);
  const closeProfile = useCallback(() => {
    holoSound.play("close");
    setProfile(null);
    syncUrl(null);
  }, []);
  const exitRoom = useCallback(async () => {
    if (profileRef.current) closeProfile();
    holoSound.play("back");
    holoSound.play("whoosh", { gain: 0.6, pitch: 0.85, delay: 0.05 });
    setRoomView(null);
    await blocksRef.current?.focus(null);
    setOverlayTick((n) => n + 1); // the map camera is back: refresh the per-room boxes
  }, [closeProfile]);

  /* ----------------------------------------------- engine ------------------------------------------------- */
  const placeAnchorsRef = useRef<() => void>(() => {});
  useEffect(() => {
    const canvas = canvasRef.current!;
    let disposed = false;
    let overlayTimer = 0;
    const offs: Array<() => void> = [];
    const t0 = performance.now();
    const size = (v: { width: number; height: number }) => ({ width: Math.max(1, v.width), height: Math.max(1, v.height) });
    if (chose2d()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the persisted engine choice once on mount
      setFailed("2D engine chosen");
      return;
    }
    (async () => {
      try {
        if (!hasWebGL2()) throw new Error("no WebGL2");
        if (engineFailedThisSession() && new URLSearchParams(window.location.search).get("world") !== "holo") throw new Error("3D failed earlier this session");
        const T = await import("@/features/terrace/perf/tiers");
        const dev = T.detectTier();
        if (dev.why === "software renderer") throw new Error("no hardware GPU");
        const qp = new URLSearchParams(window.location.search).get("quality");
        const startTier: import("@/features/terrace/perf/tiers").Tier = qp === "low" || qp === "medium" || qp === "high" ? qp : dev.tier;
        const tierIdx = (t: typeof startTier) => T.TIER_ORDER.indexOf(t) as Tier;
        setHtmlTier(tierIdx(startTier));
        setProgress(0.2);
        const [createMap, mountBlocks, withRoom, mountClouds, withSpace] = await Promise.all([loadMap(), loadBlocks(), loadRoom(), loadClouds(), loadSpace()]);
        const startRoom = startSlug ? roomsRef.current.find((r) => r.slug === startSlug) : null;
        if (disposed) return;
        setProgress(0.5);
        const vp = () => ({ width: canvas.clientWidth || window.innerWidth, height: canvas.clientHeight || window.innerHeight });
        const map = await createMap(canvas, { rooms: roomsRef.current, tier: tierIdx(startTier), reducedMotion: prefersReducedMotion(), ...size(vp()), startAt: startRoom ? startAtOf(startRoom, roomsRef.current) : null });
        if (disposed) return map.dispose();
        mapRef.current = map;
        // C-6: hidden behind the boot / home stage: draw one warm-up frame, then hold
        map.setPaused?.(!showMapRef.current);
        setProgress(0.75);
        const rawBlocks = mountBlocks(map.layer("blocks"), {
          rooms: roomsRef.current,
          tier: tierIdx(startTier),
          camera: map.camera,
          requestRender: map.requestRender,
          setAnimating: map.setAnimating,
          onFrame: map.onFrame,
          timeUniform: map.timeUniform,
          cellToWorld: map.cellToWorld,
          cellSize: map.cellSize,
          groundY: map.groundY,
          camera3: map.camera3,
          viewport: vp,
          onHover: (s) => {
            hoverRef.current = s;
            setHover(s);
          },
          onOpenProfile: (s) => openProfile(s, null, hotspotRef.current?.getBoundingClientRect() ?? null),
          onRoomView: (s) => setRoomView(s),
        });
        // C-3: the room view (fly -> the building opens -> dive into the room; back reverses it)
        const roomed = withRoom(rawBlocks as HostBlocks & Parameters<typeof withRoom>[0], map, {
          rooms: roomsRef.current,
          reducedMotion: prefersReducedMotion(),
          viewport: vp,
          tier: tierIdx(startTier),
          canvas,
          onOpenProfile: (s) => openProfile(s, null, hotspotRef.current?.getBoundingClientRect() ?? null),
        });
        // R-1: the walk-in brand space (STEP INSIDE from the first room view; Back / Escape -> room -> city)
        const blocks = withSpace(roomed as typeof roomed & Parameters<typeof withSpace>[0], map, {
          rooms: roomsRef.current,
          reducedMotion: prefersReducedMotion(),
          viewport: vp,
          tier: tierIdx(startTier),
          canvas,
          onOpenProfile: (s) => openProfile(s, null, null),
        });
        blocksRef.current = blocks;
        // C-8: clouds between the far view and the home view (hidden in room views)
        const mx = map as typeof map & { shared?: import("@/features/holo/map").SharedUniforms };
        const clouds = mountClouds(map.scene, {
          camera: map.camera,
          tier: tierIdx(startTier),
          timeUniform: map.timeUniform,
          bounds: MAP_HALF,
          requestRender: map.requestRender,
          setAnimating: map.setAnimating,
          shared: mx.shared,
          onFrame: map.onFrame,
        });
        cloudsRef.current = clouds;
        offs.push(() => {
          clouds.dispose();
          cloudsRef.current = null;
        });
        // C-5: billboards + reflective streets (own layer; brand screens fly to the building, ads open the store / /pricing)
        try {
          if (new URLSearchParams(window.location.search).get("bb") === "0") throw new Error("disabled by ?bb=0");
          const { mountBillboards } = await import("@/features/holo/billboards");
          if (disposed) return;
          bbRef.current = mountBillboards(map.layer("billboards"), {
            rooms: roomsRef.current,
            tier: tierIdx(startTier),
            map: map as unknown as BillboardsMap,
            blocks: blocks as unknown as BillboardsBlocks,
            reducedMotion: prefersReducedMotion(),
            onOpenUrl: (u) => (u.startsWith("/") ? window.location.assign(u) : void window.open(u, "_blank", "noopener,noreferrer")),
          });
        } catch (e) {
          console.warn("[holo] billboards failed", e);
        }
        // FLAGS: brand flags on every roof (own layer, 2 draw calls; ?flags=0 switches them off for A/B)
        if (new URLSearchParams(window.location.search).get("flags") !== "0") {
          try {
            const { mountFlags } = await import("@/features/holo/flags");
            if (disposed) return;
            flagsRef.current = mountFlags(map.layer("flags"), {
              rooms: roomsRef.current,
              tier: tierIdx(startTier),
              map: map as unknown as FlagsMap,
              blocks: blocks as unknown as FlagsBlocks,
              billboards: bbRef.current,
              viewport: vp,
              reducedMotion: prefersReducedMotion(),
            });
          } catch (e) {
            console.warn("[holo] flags failed", e);
          }
        }
        // F-1: living city (own layer; presence beats + /api/feed backfill; SSE events are forwarded below)
        try {
          const { mountLife } = await import("@/features/holo/life");
          if (disposed) return;
          const life = mountLife(map, blocks as unknown as Parameters<typeof mountLife>[1], {
            rooms: roomsRef.current,
            tier: tierIdx(startTier),
            reducedMotion: prefersReducedMotion(),
            viewport: vp,
            chipRoot: chipsRef.current,
            layer: map.layer("life"),
          });
          lifeRef.current = life;
          setLifeFeed(life.feed);
          (window as unknown as { __vtLife?: unknown }).__vtLife = {
            presence: () => life.presence(),
            stats: () => life.scene.stats(),
            feed: () => life.feed.getSnapshot(),
            /** dev / screenshots: a visitor trail, the construction spectacle, a fake event through the feed */
            visitor: (slug: string) => life.scene.visitor(slug),
            construct: (slug: string) => life.construct(slug),
            /** the whole room.placed spectacle on a live building (construction + screen takeover + toasts) */
            spectacle: (slug: string) => {
              const r = roomsRef.current.find((x) => x.slug === slug);
              return r ? spectacleRef.current(r) : 0;
            },
            event: (evt: WorldEvent) => life.onEvent(evt),
          };
        } catch (e) {
          console.warn("[holo] living city failed", e);
        }
        // D-1: maquette by day / neon by night (after the clouds: it drives their colours); the sky is its one draw call, the sun shadow renders on demand
        try {
          const { mountDayNight } = await import("@/features/holo/daynight");
          if (disposed) return;
          const d = mountDayNight(map as unknown as DayNightMap, { tier: tierIdx(startTier), reducedMotion: prefersReducedMotion() });
          dnRef.current = d;
          setDn(d);
          offs.push(() => {
            d.dispose();
            dnRef.current = null;
          });
        } catch (e) {
          console.warn("[holo] day/night failed", e);
        }
        // camera -> HUD (settled only, so React never renders per frame) + DOM anchors (every frame, no React)
        offs.push(
          map.onCamera((s) => {
            placeAnchorsRef.current();
            if (s.settled) {
              setCam({ ...s, target: { ...s.target } });
              setOverlayTick((n) => n + 1);
            }
            // camera moves that end without a settled event (e.g. the room exit restoring a saved camera) still
            // refresh the per-room boxes: one trailing update 250 ms after the last move
            window.clearTimeout(overlayTimer);
            overlayTimer = window.setTimeout(() => setOverlayTick((n) => n + 1), 250);
          }),
          () => window.clearTimeout(overlayTimer),
        );
        // anchors also follow block / panel animation (frames only run while something moves)
        offs.push(map.onFrame(() => (roomViewRef.current || hoverRef.current) && placeAnchorsRef.current()));
        // F-2 seasons: off = one listener; on = its own layer + the snow-cap uniform (live over SSE)
        seasonRef.current = attachSeason(map, blocks, {
          rooms: roomsRef.current,
          tier: tierIdx(startTier),
          reducedMotion: prefersReducedMotion(),
          onSeason: (s) => bbRef.current?.setGreeting?.(seasonGreeting(s)),
        });
        // perf probes (scripts/perf/measure.mjs, e2e): window.__vt3d
        const stats: HostStats = { frames: 0, lastFrameMs: 0, totalMs: 0, firstFrameAt: 0, detailAt: 0, drawCalls: 0, triangles: 0, ambientFps: 30 };
        const offDrawn = map.onDrawn?.((t) => {
          stats.frames = map.stats.frames;
          stats.drawCalls = map.stats.drawCalls;
          stats.triangles = map.stats.triangles;
          stats.totalMs = map.stats.totalMs ?? 0;
          if (!stats.firstFrameAt) stats.firstFrameAt = performance.now();
          void t;
        });
        if (offDrawn) offs.push(offDrawn);
        (window as unknown as { __vt3d?: unknown }).__vt3d = {
          stats,
          mountMs: () => stats.firstFrameAt - t0,
          ctx: { THREE: map.THREE, scene: map.scene, renderer: map.renderer, requestRender: map.requestRender, setAnimating: map.setAnimating },
          standins: STANDINS,
          clouds: () => cloudsRef.current,
          daynight: () => dnRef.current,
          /** e2e / shots: the blocks layer (flyToBrand, info, all) and the camera hooks (flyTo with distance / tilt) */
          blocks: () => blocksRef.current,
          camera3: map.camera3,
          /** e2e: which building (slug, "__hub") or null is under a CSS-px screen point — the same pick a click uses */
          pick: (clientX: number, clientY: number) => {
            const r = canvas.getBoundingClientRect();
            const x = ((clientX - r.left) / r.width) * 2 - 1;
            const y = -((clientY - r.top) / r.height) * 2 + 1;
            // same order as the click handler: a billboard card with an action takes the click before the buildings
            const bh = !blocksRef.current?.focused ? (bbRef.current?.pick(x, y) ?? null) : null;
            if (bh && bh.kind !== "brand" && bh.action) return "__billboard";
            return blocksRef.current?.pick(x, y) ?? null;
          },
        };
        // T-8 fps governor with hysteresis (drops / raises the tier from full-rate frames only)
        if (map.onDrawn && !qp) {
          const { createGovernor } = await import("@/features/terrace/perf/governor");
          if (disposed) return;
          const gov = createGovernor({
            start: startTier,
            max: dev.tier,
            onTier: (t, why) => {
              console.info(`[holo] governor: ${t} (${why})`);
              seasonRef.current?.setTier(tierIdx(t));
              T.setActiveTier(t);
              stats.ambientFps = T.TIERS[t].ambientFps || 30;
              map.setTier(tierIdx(t));
              setHtmlTier(tierIdx(t));
              blocks.setTier?.(tierIdx(t));
              clouds.setTier(tierIdx(t));
              bbRef.current?.setTier(tierIdx(t));
              lifeRef.current?.setTier(tierIdx(t));
              dnRef.current?.setTier(tierIdx(t));
              flagsRef.current?.setTier(tierIdx(t));
            },
          });
          offs.push(map.onDrawn((t, full) => gov.frame(t, full)), () => gov.dispose());
        }
        map.requestRender();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (disposed) return;
        stats.detailAt = performance.now();
        setProgress(1);
        setEngine({ map, blocks });
        const offDescent = (map as HoloMap).onDescent?.(setDescending);
        if (offDescent) offs.push(offDescent);
        setVpSize({ w: canvas.clientWidth || window.innerWidth, h: canvas.clientHeight || window.innerHeight });
        setReady(true);
        // share link: centred on the room (room view behind the open profile)
        if (startSlug) void blocks.focus(startSlug, { instant: true }).then(() => setRoomView(startSlug));
      } catch (e) {
        console.warn("[holo] failed to start, falling back to 2D", e);
        if (!disposed) {
          const why = e instanceof Error ? e.message : String(e);
          markEngineFailed(why);
          setFailed(why);
        }
      }
    })();
    const ro = new ResizeObserver(() => {
      mapRef.current?.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
      setVpSize({ w: canvas.clientWidth || 1, h: canvas.clientHeight || 1 });
    });
    ro.observe(canvas);
    return () => {
      disposed = true;
      ro.disconnect();
      for (const off of offs) off();
      bbRef.current?.dispose();
      seasonRef.current?.dispose();
      seasonRef.current = null;
      bbRef.current = null;
      flagsRef.current?.dispose();
      flagsRef.current = null;
      lifeRef.current?.dispose();
      lifeRef.current = null;
      blocksRef.current?.dispose();
      blocksRef.current = null;
      mapRef.current?.dispose();
      mapRef.current = null;
      document.documentElement.removeAttribute("data-holo-tier");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* --------------------------------- DOM anchors (label chip, mainframe) ---------------------------------- */
  const placeAnchors = useCallback(() => {
    const b = blocksRef.current;
    if (!b) return;
    const lab = labelRef.current;
    const hs = hoverRef.current;
    if (lab) {
      const a = hs && hs !== "__hub" && hs !== b.focused ? b.labelAnchor(hs) : null;
      if (a) {
        lab.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)`;
        lab.style.opacity = "1";
      } else lab.style.opacity = "0";
    }
    const hot = hotspotRef.current;
    if (hot) {
      const m = b.mainframeAnchor?.() ?? null;
      if (m) {
        hot.classList.add("is-anchored");
        hot.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;
        hot.style.width = `${m.width}px`;
        hot.style.height = `${m.height}px`;
        // keep the "Meet the owner of NAME" chip inside the screen (390 px: the anchor sits right of centre)
        const chip = hot.firstElementChild as HTMLElement | null;
        if (chip) {
          const half = chip.offsetWidth / 2;
          const vw = window.innerWidth;
          const cx = m.x + m.width / 2;
          const shift = half * 2 + 24 > vw ? vw / 2 - cx : Math.min(vw - 12 - half, Math.max(12 + half, cx)) - cx;
          chip.style.transform = `translateX(${shift.toFixed(1)}px)`;
        }
      } else {
        hot.classList.remove("is-anchored");
        const chip = hot.firstElementChild as HTMLElement | null;
        if (chip) chip.style.transform = "";
      }
    }
  }, []);
  useEffect(() => {
    placeAnchorsRef.current = placeAnchors;
  }, [placeAnchors]);
  useEffect(() => {
    blocksRef.current?.hover(hover);
    flagsRef.current?.hover(hover);
    placeAnchors();
  }, [hover, placeAnchors]);
  useEffect(() => placeAnchors(), [roomView, placeAnchors]);
  // F-1: an anonymous presence beat while a room view is open (pulses + headcount on that building for everyone)
  useEffect(() => {
    lifeRef.current?.setInside(roomView);
  }, [roomView, lifeFeed]);

  /* ------------------------------------------- pointer: hover / click ------------------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    let down: { x: number; y: number; id: number } | null = null;
    let moved = false;
    let raf = 0;
    let last: { x: number; y: number } | null = null;
    const ndc = (x: number, y: number) => {
      const r = canvas.getBoundingClientRect();
      return [((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1] as const;
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      moved = false;
    };
    const onMove = (e: PointerEvent) => {
      if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX) moved = true;
      if (e.pointerType !== "mouse" || down) return;
      if (e.target === canvas) holoSound.trafficBlip(); // C-7: soft data blips while the cursor roams the streets
      last = { x: e.clientX, y: e.clientY };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          const b = blocksRef.current;
          if (!b || !last) return;
          const [x, y] = ndc(last.x, last.y);
          const s = b.pick(x, y);
          const next = s && s !== b.focused ? s : null;
          if (next !== hoverRef.current) {
            hoverRef.current = next;
            setHover(next);
            if (next) holoSound.play("hover");
          }
          // C-5: billboards (a brand's facade screen counts as its building)
          const bh = !next && !b.focused ? (bbRef.current?.pick(x, y) ?? null) : null;
          bbRef.current?.hover(bh && bh.kind !== "brand" ? bh : null);
          canvas.style.cursor = next || (bh && bh.action) ? "pointer" : "";
        });
    };
    const onUp = (e: PointerEvent) => {
      if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX) moved = true;
    };
    const onClick = (e: MouseEvent) => {
      const wasDrag = moved;
      down = null;
      moved = false;
      if (wasDrag) return;
      const b = blocksRef.current;
      const m = mapRef.current;
      if (!b || !m) return;
      const [x, y] = ndc(e.clientX, e.clientY);
      if (b.focused && b.click(x, y)) return; // mainframe pillar: H-3 calls onOpenProfile
      if (!b.focused && bbRef.current?.click(x, y)) return; // C-5: billboard -> fly to the brand / sponsor store / pricing
      const s = b.pick(x, y);
      if (!s) return;
      if (s === "__hub") {
        // the Tribe Center is the district core: back to the home framing (brands around it in view)
        m.home?.();
        return;
      }
      if (s !== b.focused) void enterRoom(s);
    };
    const onLeave = () => {
      if (hoverRef.current) {
        hoverRef.current = null;
        setHover(null);
      }
    };
    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [enterRoom]);

  // Escape: profile -> room view -> nothing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (profileRef.current) closeProfile(); // room view: BlocksOverlay's Escape -> onBack
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeProfile]);

  /* ----------------------------------------------- live data ---------------------------------------------- */
  const fetchWorld = useCallback(async (): Promise<LiveRoom[] | null> => {
    try {
      const r = await fetch("/api/world", { cache: "no-store" });
      if (!r.ok) return null;
      const j = (await r.json()) as { rooms: LiveRoom[]; season?: unknown };
      if (j.season !== undefined) applySeason(j.season); // F-2: also catches up after a dropped SSE connection
      return j.rooms;
    } catch {
      return null;
    }
  }, []);
  const setAll = useCallback((next: LiveRoom[]) => {
    roomsRef.current = next;
    setRooms(next);
    blocksRef.current?.update(next);
    bbRef.current?.update(next);
    flagsRef.current?.update(next);
    seasonRef.current?.update(next);
    lifeRef.current?.update(next);
    (mapRef.current as (HoloMap & { setRooms?: (r: LiveRoom[]) => void }) | null)?.setRooms?.(next);
  }, []);
  const applyNet = useCallback(
    (match: (r: LiveRoom) => boolean, net: number) => {
      const r = roomsRef.current.find(match);
      if (!r || r.netVotes === net) return;
      const before = towerTiles(r.netVotes);
      const after = towerTiles(net);
      const next = roomsRef.current.map((x) => (x === r ? { ...x, netVotes: net } : x));
      roomsRef.current = next;
      setRooms(next);
      blocksRef.current?.update(next); // animates the vote floors
      bbRef.current?.update(next);
      flagsRef.current?.update(next);
      seasonRef.current?.update(next);
      lifeRef.current?.update(next);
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
      setAll(fresh);
      if (!added.length) return;
      const nr = added.find((r) => r.slug === slug) ?? added[0];
      spectacleRef.current(nr);
    },
    [fetchWorld, setAll],
  );
  // C-6: people online (home stats): our own heartbeat + distinct clients pinging in the last 35 s
  const seenClientsRef = useRef(new Map<string, number>());
  const countOnline = useCallback(() => {
    const now = Date.now();
    let n = 0;
    for (const [id, at] of seenClientsRef.current) {
      if (now - at > 35_000) seenClientsRef.current.delete(id);
      else n++;
    }
    setOnline(Math.max(1, n));
  }, []);
  useEffect(() => {
    let id = "";
    try {
      id = sessionStorage.getItem("vt_client") ?? "";
      if (!id) {
        id = `c${Math.random().toString(36).slice(2, 12)}`;
        sessionStorage.setItem("vt_client", id);
      }
    } catch {
      id = `c${Math.random().toString(36).slice(2, 12)}`;
    }
    seenClientsRef.current.set(id, Date.now());
    const ping = () => {
      seenClientsRef.current.set(id, Date.now());
      void fetch("/api/presence", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId: id }) }).catch(() => {});
      countOnline();
    };
    ping();
    const t = window.setInterval(ping, 20_000);
    return () => window.clearInterval(t);
  }, [countOnline]);
  // ONE EventSource for the world
  useEffect(() => {
    const seenClients = seenClientsRef.current;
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
      lifeRef.current?.onEvent(evt); // F-1 city feed + presence
      worldHub.emit(evt); // C-9: profile plugins (launch countdown, guestbook, chat, ...) listen through useWorld()
      // F-3 (and any DOM layer): the same event as a window CustomEvent, so nobody opens a second EventSource
      window.dispatchEvent(new CustomEvent("vt:world", { detail: evt }));
      if (evt.type === "room.placed") void onPlaced(typeof evt.payload.slug === "string" ? evt.payload.slug : undefined);
      // C-9: e.g. an admin hid/showed the fictional demo brands: reload the room list (no toast)
      else if (evt.type === "world.refresh") void fetchWorld().then((fresh) => fresh && setAll(fresh));
      else if (evt.type === "room.approved")
        void fetchWorld().then((fresh) => {
          if (!fresh) return;
          setAll(fresh);
          const r = fresh.find((x) => x.id === evt.roomId);
          if (r) toast(`${r.profile.name} just refreshed their room`, { tone: "teal", action: { label: "Visit", slug: r.slug } });
        });
      else if (evt.type === "room.voted" && evt.roomId) applyNet((r) => r.id === evt.roomId, Number(evt.payload.netVotes ?? 0));
      else if (evt.type === "presence.ping" && typeof evt.payload.clientId === "string") {
        seenClients.set(evt.payload.clientId, Date.now());
        countOnline();
      } else if (evt.type === SEASON_EVENT) applySeason(evt.payload.season); // F-2: live, no reload
      else if (evt.type === "toast" && typeof evt.payload.text === "string") toast(evt.payload.text, { tone: TONES[String(evt.payload.tone)] ?? "plain" });
    });
    return () => es?.close();
  }, [applyNet, countOnline, fetchWorld, onPlaced, setAll, toast, worldHub]);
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
  const filterKey = highlighted ? highlighted.join(",") : "";
  const lastFilter = useRef(filterKey);
  useEffect(() => {
    // filter jump: a short pull-out pulse (the reveal already pulses on the boot -> map handoff)
    if (filterKey !== lastFilter.current) mapRef.current?.kineticPulse?.(0.6, 0.7, -0.4);
    lastFilter.current = filterKey;
  }, [filterKey]);
  useEffect(() => {
    blocksRef.current?.highlight(highlighted);
    (mapRef.current as (HoloMap & { setFilter?: (s: string[] | null) => void }) | null)?.setFilter?.(highlighted);
  }, [highlighted]);

  /* ------------------------------- e2e / a11y: per-room overlay boxes (no pointer events) ------------------ */
  const overlays = useMemo(() => {
    void overlayTick;
    if (!engine) return [];
    const { map: m, blocks: b } = engine;
    const cam3 = m.camera();
    const v = new m.THREE.Vector3();
    const vp = vpSize;
    const out: { slug: string; name: string; x: number; y: number; w: number; h: number }[] = [];
    for (const r of rooms) {
      const i = b.info(r.slug);
      if (!i) continue;
      const half = m.cellSize * 0.28;
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        behind = false;
      for (const dx of [-half, half])
        for (const dz of [-half, half])
          for (const y of [i.base.y, i.top.y]) {
            v.set(i.base.x + dx, y, i.base.z + dz).project(cam3);
            if (v.z > 1) behind = true;
            const sx = ((v.x + 1) / 2) * vp.w;
            const sy = ((1 - v.y) / 2) * vp.h;
            x0 = Math.min(x0, sx);
            y0 = Math.min(y0, sy);
            x1 = Math.max(x1, sx);
            y1 = Math.max(y1, sy);
          }
      if (!behind) out.push({ slug: r.slug, name: r.profile.name, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }, [rooms, engine, vpSize, overlayTick]);

  /* ------------------------------ C-9: plugin profile tabs + actions (useWorld) ------------------------------ */
  const worldApi = useHoloWorldApi({
    rooms,
    viewer,
    enteredSlug: roomView,
    profileSlug: profile?.slug ?? null,
    hub: worldHub,
    enterRoom: (slug) => void enterRoom(slug),
    exitRoom: () => void exitRoom(),
    openProfile: (slug, tab) => openProfile(slug, tab ?? null, null),
    closeProfile,
    toast,
    highlight: setHighlighted,
    refresh: async () => {
      const fresh = await fetchWorld();
      if (fresh) setAll(fresh);
    },
    flyToCell: (x, y) => {
      const m = mapRef.current;
      if (m) void m.camera3.flyTo(m.cellToWorld(x, y), { distance: FLY_DIST, ms: 1000 });
    },
  });
  const profileExtensions = useProfileExtensions(ready || !!profile);
  useWelcomeBack(rooms, ready && entry === "map", toast); // C-9: "N new neighbours since your last visit"

  /* ------------------------------------------------ render ------------------------------------------------ */
  if (failed)
    return (
      <Suspense fallback={<div className="hw-root" />}>
        <HoloFlat initialRooms={initialRooms} initialSlug={startSlug} initialTab={initialTab} />
      </Suspense>
    );

  const roomViewRoom = roomView ? bySlug.get(roomView) : null;
  const profileRoom = profile ? bySlug.get(profile.slug) : null;
  const minimap = engine?.map.minimap?.() ?? null;

  return (
    <div
      ref={rootRef}
      className={`hw-root holo${lifeFeed ? " has-life-ticker" : ""}${ready ? " is-ready" : ""}${roomView ? " is-room" : ""}${profile ? " has-profile" : ""}${entry !== "map" ? " is-entry" : ""}${showMap ? "" : " is-map-held"}${tvLive ? " is-tv" : ""}`}
      role="application"
      aria-label="World map"
    >
      <canvas ref={canvasRef} className="hw-canvas" aria-hidden />
      {/* F-1 headcount chips over buildings with people inside (placed per frame by the life layer) */}
      <div ref={chipsRef} className="life-chips" aria-hidden />

      {/* per-room boxes in screen space: e2e + screen readers; never take pointer events */}
      <div className="hw-overlays" aria-hidden>
        {overlays.map((o) => (
          <div key={o.slug} className="vt-tile-overlay hw-tile-overlay" data-slug={o.slug} style={{ transform: `translate3d(${o.x}px, ${o.y}px, 0)`, width: o.w, height: o.h }} />
        ))}
      </div>

      {entry === "map" && (
        <Hud
          rooms={rooms}
          camera={cam}
          soundOn={sound.on}
          onSound={sound.set}
          onZoom={(n) => engine?.map.zoomBy?.(n)}
          onHome={() => engine?.map.home?.()}
          onOpenRoom={(s) => void enterRoom(s)}
          onHighlight={setHighlighted}
          minimap={minimap}
          inRoom={!!roomView}
          subscribeCamera={engine?.map.onCamera}
          onHoverRoom={(s) => {
            hoverRef.current = s;
            setHover(s);
          }}
        />
      )}

      {/* C-9: "come back for a launch": the next launch in the district, click = its profile on the Launch tab */}
      {entry === "map" && ready && !roomView && !profile && <NextLaunchChip onOpen={(slug, tab) => openProfile(slug, tab, null)} subscribe={worldHub.subscribe} />}
      {/* C-10: DAY / DUSK / NIGHT / AUTO (+ cycle) */}
      {entry === "map" && <DayNightToggle dn={dn} />}

      {/* descent mode: the map starts above the clouds after the home's district dive */}
      {descending && entry === "map" && !roomView && (
        <div className="hw-descend" role="status" data-testid="holo-descend-hint">
          <span className="hw-descend-l">
            <span className="hw-descend-m">Scroll up</span>
            <span className="hw-descend-t">Swipe up</span> to descend
          </span>
          <i className="hw-descend-a" aria-hidden />
        </div>
      )}

      {/* H-3's DOM layer: hover chip, room-view HUD (Back to map), the room art in the hologram panel */}
      <BlocksOverlay
        blocks={(engine?.blocks ?? null) as BlocksHandle | null}
        hovered={hover}
        focused={roomView}
        onBack={() => {
          if (!profileRef.current) void exitRoom();
        }}
        onOpenProfile={(slug) => openProfile(slug, null, hotspotRef.current?.getBoundingClientRect() ?? null)}
        onOpenRoom={(slug) => void enterRoom(slug)}
        mainframeButton={false}
      />

      {/* R-1: STEP INSIDE + the walk-in brand space DOM (name tags, chips, Back) */}
      <SpaceOverlay space={(engine?.blocks ?? null) as unknown as (SpaceApi & { readonly inSpace: string | null }) | null} focused={roomView} profileOpen={!!profile} />

      {roomViewRoom && (
        // the MAINFRAME hotspot: a real DOM button over H-3's mainframe pillar (anchored every frame), or a visible
        // button at the bottom of the screen when the blocks layer has no anchor
        <button
          ref={hotspotRef}
          type="button"
          className="vt-hotspot hw-hotspot holo-btn holo-cut holo-cut-br"
          aria-label={`Meet the owner of ${roomViewRoom.profile.name}`}
          onClick={(e) => openProfile(roomViewRoom.slug, null, e.currentTarget.getBoundingClientRect())}
        >
          <span>Meet the owner of {roomViewRoom.profile.name} ›</span>
        </button>
      )}

      {roomViewRoom && entry === "map" && !profileRoom && (
        <Suspense fallback={null}>
          <RoomDoor
            slug={roomViewRoom.slug}
            onEnter={(s) => void (engine?.blocks as unknown as SpaceApi | undefined)?.enterSpace(s)}
            // R-1's gold STEP INSIDE is the one entry; R-3's panel keeps the ring / host switch only
            hideStep={typeof (engine?.blocks as unknown as Partial<SpaceApi> | undefined)?.enterSpace === "function"}
          />
        </Suspense>
      )}
      {entry === "map" && ready && !profileRoom && (roomViewRoom || viewer) && (
        <Suspense fallback={null}>
          <AgentsWorldLayer roomSlug={roomViewRoom?.slug ?? null} roomName={roomViewRoom?.profile.name ?? null} signedIn={!!viewer} />
        </Suspense>
      )}

      {/* F-1 city feed ticker (bottom gutter); click an item -> fly to that building */}
      <CityTicker
        feed={lifeFeed}
        hidden={entry !== "map" || !!roomView || !!profile}
        onPick={(slug) => {
          holoSound.play("whoosh");
          void (engine?.blocks as unknown as BlocksHandle | undefined)?.flyToBrand?.(slug);
        }}
      />

      {/* C-6: the CRT power-off frame in plain CSS, server-rendered: the very first paint, under the boot's GL tube */}
      {entry === "boot" && (
        <div className="hw-curtain" aria-hidden>
          <i className="hw-curtain-glass" />
        </div>
      )}
      {entry === "boot" && <Boot short={shortBoot} progress={homeNext ? 1 : progress} onDone={bootDone} rooms={rooms} toHome={homeNext} />}
      {entry === "home" && (
        <HoloHome
          rooms={rooms}
          online={online}
          onEnter={homeEnter}
          onGone={homeGone}
          // H-TV: the TV presents the live map (null: an engine without a presenter gets the old monument)
          tv={ready && engine ? (engine.map.setPresenter && engine.map.aimCamera ? (engine.map as unknown as HomeTvHost) : null) : undefined}
          onTvLive={setTvLive}
          onTour={() => (tourAfterHome.current = true)}
        />
      )}
      {entry === "howto" && (
        <HowTo
          onEnter={howtoDone}
          onTour={() => {
            howtoDone();
            setTourNonce((n) => n + 1);
          }}
        />
      )}

      {engine && (
        <Suspense fallback={null}>
          <DiscoverLayer
            host={{
              rooms,
              map: engine.map,
              blocks: engine.blocks as HostBlocks & { flyToBrand?: (slug: string) => Promise<void> },
              active: entry === "map" && ready,
              roomView,
              profileOpen: !!profile,
              viewer,
              enterRoom: (s) => void enterRoom(s),
              setHover: (s) => {
                hoverRef.current = s;
                setHover(s);
              },
              tourNonce,
            }}
          />
        </Suspense>
      )}

      {profileRoom && (
        <HoloWorldProvider api={worldApi}>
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
          extensions={profileExtensions}
        />
        </HoloWorldProvider>
      )}
    </div>
  );
}
