"use client";
/**
 * Lane H HUD bar: the only discovery UI on the world page's first paint.
 * Panels (search results, new arrivals, saved/collections) and the tour are loaded on demand.
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { flyTo, goRandom, setHighlight, startTour } from "./actions";
import { coreCss } from "./css-core";
import { IconBookmark, IconClose, IconDice, IconMap, IconSearch, IconSpark, IconTour } from "./icons-hud";
import { setSearch, useSearch } from "./search-state";
import { markVisited, panelStore, pausedStore, prefetchTour, savedStore, tourStore, useNow, useStore, type Panel } from "./store";
import { StyleTag } from "./styles";
import { isNewArrival } from "./time";

const HudPanel = dynamic(() => import("./hud-panels"), {
  ssr: false,
  loading: () => <div className="vtd-panel-skeleton" aria-busy />,
});

const loadPanels = () => void import("./hud-panels");

export function DiscoveryHud() {
  const world = useWorld();
  const panel = useStore(panelStore);
  const tour = useStore(tourStore);
  const saved = useStore(savedStore);
  const now = useNow();
  const search = useSearch();
  const [rollKey, setRollKey] = useState(0);
  const [shared, setShared] = useState<string[] | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // remember visited rooms (for the dice)
  useEffect(() => {
    if (world.enteredSlug) markVisited(world.enteredSlug);
  }, [world.enteredSlug]);

  // One shared switch that pauses every discovery animation when the tab is hidden or the map is far zoomed out.
  const { camera } = world;
  useEffect(() => {
    let zoomedOut = (camera.get().zoom || 1) < 0.42;
    const apply = () => {
      const paused = document.hidden || zoomedOut;
      if (paused) document.documentElement.dataset.vtdPaused = "";
      else delete document.documentElement.dataset.vtdPaused;
      pausedStore.set(paused);
    };
    apply();
    const off = camera.onChange((c) => {
      const z = (c.zoom || 1) < 0.42;
      if (z !== zoomedOut) {
        zoomedOut = z;
        apply();
      }
    });
    document.addEventListener("visibilitychange", apply);
    return () => {
      off();
      document.removeEventListener("visibilitychange", apply);
    };
  }, [camera]);

  // Quality tier (host-owned): CSS reads html[data-vtd-q] to drop sweeps/pulses/filters on slow devices.
  const quality = world.quality ?? "high";
  useEffect(() => {
    document.documentElement.dataset.vtdQ = quality;
  }, [quality]);

  // ?highlight=slug1,slug2 (from a shared collection's "Open on the map")
  const roomsReady = world.rooms.length > 0;
  useEffect(() => {
    if (!roomsReady) return;
    const raw = new URLSearchParams(window.location.search).get("highlight");
    if (!raw) return;
    const slugs = raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => world.roomBySlug(s));
    if (!slugs.length) return;
    // one-off sync from the URL once rooms are known
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShared(slugs);
    setHighlight(world, "shared", slugs);
    const first = world.roomBySlug(slugs[0]);
    if (first && slugs.length === 1) flyTo(world, first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomsReady]);

  // close panels on outside tap / Escape
  useEffect(() => {
    if (!panel) return;
    const down = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) panelStore.set(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && panelStore.set(null);
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [panel]);

  const newCount = useMemo(() => (now === null ? 0 : world.rooms.filter((r) => isNewArrival(r, now)).length), [world.rooms, now]);

  const toggle = (p: Panel) => panelStore.set((cur) => (cur === p ? null : p));
  const touring = tour.status !== "idle";

  const clearShared = () => {
    setShared(null);
    setHighlight(world, "shared", null);
    const url = new URL(window.location.href);
    url.searchParams.delete("highlight");
    window.history.replaceState(null, "", url.toString());
  };

  const iconButtons = (where: "top" | "bottom") => (
    <span className={`vtd-icons vtd-icons-${where}`}>
      <button
        type="button"
        className="vtd-btn icon"
        title="Visit a random business"
        aria-label="Visit a random business"
        onClick={() => {
          setRollKey((k) => k + 1);
          panelStore.set(null);
          const r = goRandom(world);
          if (r) world.toast(`Visiting ${r.profile.name}`, { tone: "info", durationMs: 2200 });
        }}
      >
        <span key={rollKey} className={rollKey ? "vtd-roll" : undefined} style={{ display: "inline-flex" }}>
          <IconDice />
        </span>
      </button>
      <button type="button" className="vtd-btn icon" title="New arrivals" aria-label="New arrivals" aria-expanded={panel === "new"} onPointerEnter={loadPanels} onClick={() => toggle("new")}>
        <IconSpark />
        {newCount > 0 && <span className="vtd-badge">{newCount}</span>}
      </button>
      <button type="button" className="vtd-btn icon" title="Saved rooms & collections" aria-label="Saved" aria-expanded={panel === "saved"} onPointerEnter={loadPanels} onClick={() => toggle("saved")}>
        <IconBookmark filled={saved.bookmarks.length > 0} />
      </button>
    </span>
  );

  return (
    <div className="vtd vtd-hud" ref={rootRef} data-vt-ui>
      <StyleTag id="core" css={coreCss} />
      <div className="vtd-bar vtd-bar-top">
        <label className="vtd-search">
          <IconSearch size={18} />
          <input
            className="vtd-input"
            type="search"
            enterKeyHint="search"
            placeholder="Search skill, industry, country"
            aria-label="Search rooms by name, skill, industry or country"
            value={search.q}
            onPointerEnter={loadPanels}
            onFocus={() => panelStore.set("search")}
            onChange={(e) => {
              setSearch({ q: e.target.value });
              panelStore.set("search");
            }}
          />
        </label>
        {iconButtons("top")}
      </div>
      <div className="vtd-bar">
        <button
          type="button"
          className="vtd-btn primary"
          disabled={touring}
          aria-pressed={touring}
          onPointerEnter={() => {
            void import("./tour");
            void prefetchTour().catch(() => {});
          }}
          onClick={() => {
            panelStore.set(null);
            void startTour(world);
          }}
        >
          <IconTour size={18} />
          {tour.status === "loading" ? (
            "Preparing…"
          ) : touring ? (
            <>
              <span className="vtd-hide-sm">Tour in progress</span>
              <span className="vtd-show-sm">Tour</span>
            </>
          ) : (
            <>
              <span className="vtd-hide-sm">Guided tour</span>
              <span className="vtd-show-sm">Tour</span>
            </>
          )}
        </button>
        {iconButtons("bottom")}
        {shared && (
          <span className="vtd-chipbar">
            <IconMap size={16} />
            <span>
              {shared.length} room{shared.length === 1 ? "" : "s"} highlighted
            </span>
            <button type="button" className="vtd-btn sm ghost icon" aria-label="Clear highlight" onClick={clearShared}>
              <IconClose size={14} />
            </button>
          </span>
        )}
      </div>
      {panel && <HudPanel panel={panel} />}
    </div>
  );
}
