"use client";
/**
 * R-3 — the door, placed on C-3's FIRST room view (mounted lazily by the holo host while a room view is open).
 * Desktop: a panel on the right edge. Phones: a single chip ("Ring the bell" / "Step inside") that opens the
 * panel, so the room card, Back to map and the mainframe button keep their place.
 * STEP INSIDE defaults to /live/<slug>?enter=1 until the host passes R-1's walk-in space as `onEnter`.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LiveDoor, BellIcon } from "./LiveDoor";
import "./live.css";

/** `placement="top"`: phones put the chip/panel under the header (hosts whose room bar sits low, e.g. the 2D FlatWorld). */
export function RoomDoor({ slug, onEnter, placement = "bottom", hideStep = false }: { slug: string; onEnter?: (slug: string) => void; placement?: "bottom" | "top"; hideStep?: boolean }) {
  const [narrow, setNarrow] = useState(false);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === slug;
  const setOpen = (o: boolean) => setOpenFor(o ? slug : null);
  const router = useRouter();
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 720px)");
    const f = () => setNarrow(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  const enter = onEnter ?? ((s: string) => router.push(`/live/${encodeURIComponent(s)}?enter=1`));
  return (
    <div className={`lv-roomdoor${narrow ? " is-narrow" : ""}${placement === "top" ? " is-top" : ""}`} data-testid="live-room-door">
      {narrow && !open ? (
        <button type="button" className="holo-btn holo-btn-sm holo-btn-glass holo-cut holo-cut-br holo-hair holo-hair-gold lv-roomdoor-chip" onClick={() => setOpen(true)} data-testid="live-room-door-chip">
          <BellIcon /> Brand space
        </button>
      ) : (
        <>
          <div className="lv-roomdoor-k">
            <span className="holo-label lv-gold">Brand space · live</span>
            {narrow && (
              <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => setOpen(false)} aria-label="Close brand space door">
                ✕
              </button>
            )}
          </div>
          <LiveDoor slug={slug} onEnter={enter} hideStep={hideStep} />
        </>
      )}
    </div>
  );
}
