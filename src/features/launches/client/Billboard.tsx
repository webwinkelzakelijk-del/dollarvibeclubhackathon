"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useWorld } from "@/extensions/world-context";
import { plazaArtBox } from "@/lib/iso";
import { activeBillboard, BILLBOARD_ROTATE_MS, type SponsorSlotDTO } from "../sponsor-types";
import { useLaunchEvents, useNow, useSponsors } from "./store";
import { onColor } from "./brand";

/** Size of the LED screen in world px (scales with the camera like the rest of the world). */
const W = 224;
const H = 88;
/** Arch top in plaza-art-box coordinates (world px from the box top). */
const ARCH_TOP = 206;

const HOUSE: SponsorSlotDTO = {
  id: "house",
  kind: "billboard",
  roomSlug: "",
  roomName: "Your brand here",
  tagline: "Sponsor the Tribe Center screen and greet every visitor to the district.",
  brand: "#F2C06B",
  accent: null,
  headline: null,
  startsAt: "",
  endsAt: "",
  priceCents: 0,
  isDemo: false,
};

/**
 * Placements tried in order (world px offset down, scale). The billboard takes the first one that
 * overlaps no room/building name pill; if none is clear it fades to 35% so a label is never hidden.
 */
const PLACEMENTS = [
  { dy: 0, s: 1 },
  { dy: 26, s: 0.9 },
  { dy: 52, s: 0.82 },
  { dy: 78, s: 0.74 },
  { dy: 104, s: 0.66 },
] as const;
/** Low quality: a static frame that only changes slot every 5 minutes (no rotation animation). */
const LOW_ROTATE_MS = 5 * 60_000;

type Fit = { i: number; faded: boolean };

/** World rect of the screen at its default placement: centred on the plaza, resting on the arch top. */
function billboardRect() {
  const box = plazaArtBox();
  return { left: box.left + box.width / 2 - W / 2, top: box.top + ARCH_TOP - H, w: W, h: H };
}

/**
 * Keeps the billboard clear of the host's name pills. Pills are measured in screen space and
 * converted to world space (they do not scale with the camera, so the answer depends on zoom).
 * Debounced: runs after the camera settles, on resize and when rooms change; never per frame.
 */
function usePillAvoidance(): Fit {
  const world = useWorld();
  const { camera, rooms } = world;
  const [fit, setFit] = useState<Fit>({ i: 0, faded: false });
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const measure = () => {
      t = null;
      const pills: { x0: number; y0: number; x1: number; y1: number }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(".vt-pill > *, [data-building-pill]")) {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        const host = el.closest<HTMLElement>(".vt-pill") ?? el;
        if (Number(getComputedStyle(host).opacity) < 0.05) continue;
        const a = camera.screenToWorld(b.left, b.top);
        const c = camera.screenToWorld(b.right, b.bottom);
        pills.push({ x0: a.x - 4, y0: a.y - 4, x1: c.x + 4, y1: c.y + 4 });
      }
      const { left, top, w, h } = billboardRect();
      const cx = left + w / 2;
      const hits = (p: (typeof PLACEMENTS)[number]) => {
        const pw = w * p.s;
        const ph = h * p.s;
        const x0 = cx - pw / 2;
        const y0 = top + p.dy + (h - ph); // shrink towards the bottom edge (it rests on the arch)
        return pills.some((q) => q.x0 < x0 + pw && q.x1 > x0 && q.y0 < y0 + ph && q.y1 > y0);
      };
      const i = PLACEMENTS.findIndex((p) => !hits(p));
      const next = i >= 0 ? { i, faded: false } : { i: 0, faded: true };
      setFit((cur) => (cur.i === next.i && cur.faded === next.faded ? cur : next));
    };
    const soon = (ms = 160) => {
      if (t) clearTimeout(t);
      t = setTimeout(measure, ms);
    };
    soon(400);
    const late = setTimeout(measure, 2500); // pills settle after fonts / plugin signs mount
    const off = camera.onChange(() => soon());
    const onResize = () => soon();
    window.addEventListener("resize", onResize);
    return () => {
      off();
      window.removeEventListener("resize", onResize);
      clearTimeout(late);
      if (t) clearTimeout(t);
    };
  }, [camera, rooms]);
  return fit;
}

/**
 * Plaza billboard: a slim LED screen crowning the Tribe Center arch (anchored to plazaArtBox),
 * rotating the active sponsored slots every 8 s. Every viewer sees the same slot (wall clock).
 */
export default function PlazaBillboard() {
  const world = useWorld();
  useLaunchEvents(world);
  const { data } = useSponsors();
  const low = world.quality === "low";
  const step = low ? LOW_ROTATE_MS : BILLBOARD_ROTATE_MS;
  const now = useNow(step);
  const slots = data ? activeBillboard(data.billboard, now) : [];
  const list = slots.length ? slots : [HOUSE];
  const idx = Math.floor(now / step) % list.length;
  const slot = list[idx];
  const day = (world.daylight ?? 0) > 0.5;

  // Crowns the Tribe Center arch: centred on the plaza, bottom edge resting on the arch top.
  const { left, top } = billboardRect();
  const fit = usePillAvoidance();
  const place = PLACEMENTS[fit.i];

  const visit = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (slot.id === "house") {
      window.location.assign(world.viewer?.role === "admin" ? "/admin/sponsors" : "/dashboard");
      return;
    }
    const room = world.roomBySlug(slot.roomSlug);
    if (room) world.camera.focusCell(room.x, room.y, { animate: true });
    world.openProfile(slot.roomSlug);
  };

  return (
    <div
      className={`vtl-bb ${day ? "is-day" : ""}${fit.faded ? " is-faded" : ""}${low ? " is-static" : ""}`}
      style={
        {
          left,
          top,
          width: W,
          height: H,
          transform: `translateY(${place.dy}px) scale(${place.s})`,
          "--bb": slot.brand,
          "--bb-on": onColor(slot.brand),
        } as CSSProperties
      }
    >
      <div className="vtl-bb-beam" aria-hidden />
      <div className="vtl-bb-screen">
        <div key={`${slot.id}-${idx}`} className="vtl-bb-slide vtl-motion">
          <div className="vtl-bb-top">
            <span className="vtl-bb-tag">{slot.id === "house" ? "Advertise here" : "Sponsored"}</span>
            {slot.isDemo && <span className="vtl-bb-demo">Demo</span>}
            {list.length > 1 && (
              <span className="vtl-bb-dots" aria-hidden>
                {list.map((s, i) => (
                  <i key={s.id} className={i === idx ? "on" : ""} />
                ))}
              </span>
            )}
          </div>
          <div className="vtl-bb-main">
            {slot.id === "house" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/brand/vibe-tribe-mark.svg" alt="" width={34} height={34} className="vtl-bb-logo" />
            ) : (
              <span className="vtl-bb-swatch" aria-hidden />
            )}
            <div className="vtl-bb-copy">
              <p className="vtl-bb-name">{slot.roomName}</p>
              <p className="vtl-bb-line">{slot.headline || slot.tagline}</p>
            </div>
          </div>
          <button type="button" className="vtl-bb-cta" onClick={visit} onPointerDown={(e) => e.stopPropagation()} aria-label={`Visit ${slot.roomName}`}>
            {slot.id === "house" ? "Book" : "Visit"} <span aria-hidden>→</span>
          </button>
          {list.length > 1 && !low && <i className="vtl-bb-progress" style={{ animationDuration: `${BILLBOARD_ROTATE_MS}ms` }} aria-hidden />}
        </div>
      </div>
    </div>
  );
}
