"use client";
import type { CSSProperties } from "react";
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
 * Plaza billboard: a slim LED screen floating above the back of Tribe Center, rotating the active
 * sponsored slots every 8 s. Every viewer sees the same slot (derived from the wall clock).
 */
export default function PlazaBillboard() {
  const world = useWorld();
  useLaunchEvents(world);
  const { data } = useSponsors();
  const now = useNow(BILLBOARD_ROTATE_MS);
  const slots = data ? activeBillboard(data.billboard, now) : [];
  const list = slots.length ? slots : [HOUSE];
  const idx = Math.floor(now / BILLBOARD_ROTATE_MS) % list.length;
  const slot = list[idx];
  const day = (world.daylight ?? 0) > 0.5;

  const box = plazaArtBox();
  // Crowns the Tribe Center arch: centred on the plaza, bottom edge resting on the arch top.
  const left = box.left + box.width / 2 - W / 2;
  const top = box.top + ARCH_TOP - H;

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
      className={`vtl-bb ${day ? "is-day" : ""}`}
      style={{ left, top, width: W, height: H, "--bb": slot.brand, "--bb-on": onColor(slot.brand) } as CSSProperties}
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
          {list.length > 1 && <i className="vtl-bb-progress" style={{ animationDuration: `${BILLBOARD_ROTATE_MS}ms` }} aria-hidden />}
        </div>
      </div>
    </div>
  );
}
