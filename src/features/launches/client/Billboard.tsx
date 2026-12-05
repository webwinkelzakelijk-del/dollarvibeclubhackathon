"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useWorld } from "@/extensions/world-context";
import { plazaArtBox } from "@/lib/iso";
import { worldToStagePx } from "@/lib/city3d";
import { mallWorldToStagePx } from "@/lib/mall";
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
 * Placements tried in order (on-screen px offset UP, scale). The billboard takes the first one that
 * overlaps no room/building name pill; if none is clear it fades to 35% so a label is never hidden.
 */
const PLACEMENTS = [
  { dy: 0, s: 1 },
  { dy: -24, s: 0.92 },
  { dy: -48, s: 0.84 },
  { dy: -72, s: 0.76 },
  { dy: -96, s: 0.7 },
] as const;
/** On-screen scale: the sign keeps this constant size at every zoom (host integration). */
const K = 0.72;
/** Phones get a smaller sign. */
const kScale = () => (typeof window !== "undefined" && window.innerWidth < 640 ? 0.56 : K);
/** engine=3d: anchor height above the plaza centre (world units), just over the arch's signal beacon. */
const ARCH_Y3D = 0.74;
/** Low quality: a static frame that only changes slot every 5 minutes (no rotation animation). */
const LOW_ROTATE_MS = 5 * 60_000;

type Fit = { i: number; faded: boolean };

/** Anchor (bottom-centre of the sign) in world px: on the 2D arch top, or above the 3D arch. */
function billboardAnchor(is3d: boolean, mall = false) {
  // host integration: engine=mall puts the screen above the atrium (main plaza) with the mall projection
  if (mall) return mallWorldToStagePx(1, 1.05, 1);
  if (is3d) return worldToStagePx(1, ARCH_Y3D, 1);
  const box = plazaArtBox();
  return { x: box.left + box.width / 2, y: box.top + ARCH_TOP };
}

/**
 * Keeps the billboard clear of the host's name pills. Pills are measured in screen space and
 * converted to world space (they do not scale with the camera, so the answer depends on zoom).
 * Debounced: runs after the camera settles, on resize and when rooms change; never per frame.
 */
function usePillAvoidance(ref: React.RefObject<HTMLDivElement | null>, is3d: boolean): Fit {
  const world = useWorld();
  const { camera, rooms } = world;
  const [fit, setFit] = useState<Fit>({ i: 0, faded: false });
  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  }, [fit]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const measure = () => {
      t = null;
      const el = ref.current;
      if (!el) return;
      // everything in SCREEN px: the sign and the pills both keep a constant on-screen size
      const pills: DOMRect[] = [];
      for (const p of document.querySelectorAll<HTMLElement>(".vt-pill > *, [data-building-pill]")) {
        const b = p.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        const host = p.closest<HTMLElement>(".vt-pill") ?? p;
        if (Number(getComputedStyle(host).opacity) < 0.05) continue;
        pills.push(b);
      }
      const r = el.getBoundingClientRect();
      const cur = PLACEMENTS[fitRef.current.i];
      const ax = r.left + r.width / 2;
      const ab = r.bottom - cur.dy;
      const hits = (p: (typeof PLACEMENTS)[number]) => {
        const pw = W * kScale() * p.s;
        const ph = H * kScale() * p.s;
        const x0 = ax - pw / 2;
        const y1 = ab + p.dy;
        const y0 = y1 - ph;
        return pills.some((q) => q.left - 4 < x0 + pw && q.right + 4 > x0 && q.top - 4 < y1 && q.bottom + 4 > y0);
      };
      const i = PLACEMENTS.findIndex((p) => !hits(p));
      const next = i >= 0 ? { i, faded: false } : { i: 0, faded: true };
      setFit((c) => (c.i === next.i && c.faded === next.faded ? c : next));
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
  }, [camera, rooms, ref, is3d]);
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

  // Crowns the Tribe Center arch (above the 3D arch in engine=3d); constant on-screen size.
  const is3d = world.engine === "3d" || world.engine === "mall";
  const anchor = billboardAnchor(is3d, world.engine === "mall");
  const ref = useRef<HTMLDivElement>(null);
  const fit = usePillAvoidance(ref, is3d);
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
      ref={ref}
      className={`vtl-bb ${day ? "is-day" : ""}${fit.faded ? " is-faded" : ""}${low ? " is-static" : ""}`}
      style={
        {
          left: anchor.x,
          top: anchor.y,
          width: W,
          height: H,
          // bottom-centre on the anchor, constant on-screen size (var(--iz) = 1 / camera zoom)
          transform: `translate(-50%, -100%) translateY(calc(${place.dy}px * var(--iz, 1))) scale(calc(var(--iz, 1) * ${kScale() * place.s}))`,
          transition: "opacity 0.3s ease",
          // inside a room the sign steps aside entirely
          ...(world.enteredSlug ? { opacity: 0, visibility: "hidden" as const } : null),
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
