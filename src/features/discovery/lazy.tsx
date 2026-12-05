"use client";
/**
 * Lane H first-paint shells. Each one is a few lines and pulls its real module with next/dynamic only
 * when it is needed: the walkways after the page is idle (or on the first pointer move / room entry),
 * the tour when it starts, the profile tab and actions when a profile opens.
 */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { tourStore, useStore } from "./store";

const Walkways = dynamic(() => import("./walkways"), { ssr: false });
const TourCard = dynamic(() => import("./tour").then((m) => m.TourOverlay), { ssr: false });
const NeighboursTabImpl = dynamic(() => import("./profile").then((m) => m.NeighboursTab), {
  ssr: false,
  loading: () => <p style={{ opacity: 0.6, padding: "8px 0" }}>Finding neighbours…</p>,
});
const ActionsImpl = dynamic(() => import("./profile").then((m) => m.DiscoveryActions), { ssr: false });

/** SkyLayer: mount the walkways once the page is idle, or as soon as the visitor interacts. */
export function WalkwaysGate() {
  const { enteredSlug, profileSlug } = useWorld();
  const tour = useStore(tourStore);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (idle) return;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      setIdle(true);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const arm = () => (w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 4000 }) : window.setTimeout(go, 2500));
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    const first = (e: PointerEvent) => e.pointerType === "mouse" && go();
    window.addEventListener("pointermove", first, { passive: true, once: true });
    return () => {
      window.removeEventListener("load", arm);
      window.removeEventListener("pointermove", first);
    };
  }, [idle]);
  const wanted = idle || Boolean(enteredSlug || profileSlug) || tour.status !== "idle";
  return wanted ? <Walkways /> : null;
}

/** ScreenOverlay: nothing until a tour starts. */
export function TourGate() {
  const tour = useStore(tourStore);
  return tour.status === "idle" ? null : <TourCard />;
}

export function NeighboursTab(props: RoomProps) {
  return <NeighboursTabImpl {...props} />;
}

export function DiscoveryActions(props: RoomProps) {
  return <ActionsImpl {...props} />;
}
