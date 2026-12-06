"use client";
/**
 * #9 personal markers: a small cream pin with a teal core over every building the visitor follows. DOM only (zero
 * draw calls): positions come from blocks.labelAnchor and are written straight to style.transform from the map's
 * camera feed (no React render per frame, no allocations of our own). A pin blinks when an alert for that brand
 * arrives and pulses while the brand's launch is live.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { DiscoverHost } from "./host";
import { followStore } from "./follows";
import { onPing } from "./alerts";

const MAX_PINS = 24;
const PING_MS = 5200;

export function FollowMarkers({ host, liveSlugs }: { host: DiscoverHost; liveSlugs: ReadonlySet<string> }) {
  const { map, blocks, active, roomView, rooms } = host;
  const slugs = useSyncExternalStore(followStore.subscribe, followStore.list, () => EMPTY);
  const shown = slugs.filter((s) => rooms.some((r) => r.slug === s)).slice(0, MAX_PINS);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const place = useRef<() => void>(() => {});

  useEffect(() => {
    place.current = () => {
      if (!blocks) return;
      for (const [slug, el] of refs.current) {
        const a = blocks.labelAnchor(slug);
        if (!a) {
          if (el.style.opacity !== "0") el.style.opacity = "0";
          continue;
        }
        el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${(a.y - 14).toFixed(1)}px, 0)`;
        if (el.style.opacity !== "1") el.style.opacity = "1";
      }
    };
    place.current();
  });

  useEffect(() => {
    if (!map) return;
    return map.onCamera(() => place.current());
  }, [map]);

  // blink on alerts
  useEffect(
    () =>
      onPing((slug) => {
        const el = refs.current.get(slug);
        if (!el) return;
        el.classList.remove("is-ping");
        void el.offsetWidth; // restart the CSS animation
        el.classList.add("is-ping");
        window.setTimeout(() => el.classList.remove("is-ping"), PING_MS);
      }),
    [],
  );

  if (!blocks || !shown.length) return null;
  return (
    <div className={`dsc-pins${active && !roomView ? "" : " is-hidden"}`} aria-hidden>
      {shown.map((slug) => (
        <div
          key={slug}
          className={`dsc-pin${liveSlugs.has(slug) ? " is-live" : ""}`}
          data-slug={slug}
          ref={(el) => {
            if (el) refs.current.set(slug, el);
            else refs.current.delete(slug);
          }}
        >
          <i />
        </div>
      ))}
    </div>
  );
}
const EMPTY: readonly string[] = [];
