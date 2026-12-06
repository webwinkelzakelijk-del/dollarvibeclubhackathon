"use client";
/**
 * R-3 — standalone brand space page (/live/<slug>): the door first (open / ring / locked), then the space with the
 * 2D floor + the full realtime HUD. Used as the fallback for STEP INSIDE until (and wherever) R-1's 3D space is not
 * mounted, and by the two-browser e2e.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LiveDoor } from "./LiveDoor";
import { LiveSpace } from "./LiveSpace";
import { Floor2D } from "./Floor2D";
import "./live.css";

export function LiveBrandSpace({ slug, name, ownerName, category, enter }: { slug: string; name: string; ownerName: string; category: string; enter: boolean }) {
  const [inside, setInside] = useState(enter);
  const router = useRouter();
  const back = () => {
    if (inside) setInside(false);
    else router.push(`/p/${encodeURIComponent(slug)}`);
  };
  return (
    <main className="lv-page holo" data-testid="live-page">
      {inside ? (
        <>
          <Floor2D roomName={name} />
          <LiveSpace slug={slug} onLeave={() => setInside(false)} />
        </>
      ) : (
        <div className="lv-center">
          <div className="lv-hall">
            <div className="holo-label lv-dim">{category || "Brand"} · brand space</div>
            <h1 className="holo-h lv-hall-h">{name}</h1>
            {ownerName && (
              <div className="holo-label lv-dim">
                Hosted by <span className="lv-gold">{ownerName}</span>
              </div>
            )}
            <LiveDoor slug={slug} onEnter={() => setInside(true)} />
            <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={back}>
              ◂ Back to the city
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
