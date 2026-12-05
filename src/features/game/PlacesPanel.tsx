"use client";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import type { LiveRoom } from "@/lib/rooms";
import { alpha, brandColor } from "./looks";
import { game, setUi, useGame } from "./store";
import { trailLabel } from "./passport-sync";
import s from "./game.module.css";

/** "Places you've been" panel — loaded on first open (next/dynamic). */
function PlaceRow({ room, visited, at, onGo }: { room: LiveRoom; visited: boolean; at?: string; onGo: () => void }) {
  const c = brandColor(room);
  return (
    <button type="button" onClick={onGo} className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/[0.04]">
      <span
        className="relative grid h-10 w-10 flex-none place-items-center overflow-hidden rounded-lg"
        style={{ background: visited ? alpha(c, 0.16) : "transparent", border: `1px ${visited ? "solid" : "dashed"} ${visited ? alpha(c, 0.7) : "rgba(244,241,233,0.22)"}` }}
      >
        {visited ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={room.artUrl} alt="" className="h-[150%] w-[150%] max-w-none object-cover" style={{ marginTop: "10%" }} loading="lazy" />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: c, opacity: 0.6 }} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] font-medium ${visited ? "text-[#F4F1E9]" : "text-[#F4F1E9]/70"}`}>{room.profile.name}</span>
        <span className="block truncate text-[11px] text-[#F4F1E9]/45">
          {room.profile.category}
          {visited && at ? ` · ${new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}
        </span>
      </span>
      {visited ? (
        <svg width="16" height="16" viewBox="0 0 20 20" aria-label="Visited" className="flex-none">
          <circle cx="10" cy="10" r="8.5" fill="none" stroke={c} strokeWidth="1.4" />
          <path d="M6.2 10.3 L8.8 12.8 L13.8 7.4" fill="none" stroke="#F4F1E9" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span className="flex-none text-[11px] text-[#F4F1E9]/40 opacity-0 transition-opacity group-hover:opacity-100">Show →</span>
      )}
    </button>
  );
}

/** The panel (bottom sheet on phones, side card on desktop). */
export function PlacesPanel() {
  const world = useWorld();
  const open = useGame((u) => u.panel === "passport");
  const stamps = useGame((u) => u.stamps);
  const rooms = useMemo(() => [...world.rooms].sort((a, b) => a.profile.name.localeCompare(b.profile.name)), [world.rooms]);
  if (!open || typeof document === "undefined") return null;
  const visited = rooms.filter((r) => stamps[r.slug]);
  const notYet = rooms.filter((r) => !stamps[r.slug]);
  const total = rooms.length;
  const nextRoom = (() => {
    const { me } = game().sim;
    return [...notYet].sort((a, b) => Math.hypot(a.x + 0.5 - me.x, a.y + 0.5 - me.y) - Math.hypot(b.x + 0.5 - me.x, b.y + 0.5 - me.y))[0];
  })();
  const show = (r: LiveRoom) => {
    setUi({ panel: null });
    world.camera.focusCell(r.x, r.y, { animate: true });
    world.highlight([r.slug]);
    setTimeout(() => world.highlight(null), 3500);
  };
  const next = typeof location !== "undefined" ? encodeURIComponent(location.pathname + location.search) : "%2F";
  return createPortal(
    <div data-game-ui className="fixed inset-0 z-[70] flex items-end justify-center sm:items-stretch sm:justify-end sm:p-4" onPointerDown={(e) => e.target === e.currentTarget && setUi({ panel: null })}>
      <div
        role="dialog"
        aria-label="Places you've been"
        className={`${s.sheetIn} flex max-h-[62vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#F4F1E9]/12 bg-[#10151D]/92 text-[#F4F1E9] shadow-[0_24px_70px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:max-h-none sm:w-[360px] sm:rounded-2xl`}
      >
        <div className="px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Places you&apos;ve been</h2>
              <p className="mt-0.5 text-[12.5px] text-[#F4F1E9]/60">{trailLabel(visited.length, total)}</p>
            </div>
            <button type="button" aria-label="Close" onClick={() => setUi({ panel: null })} className="grid h-8 w-8 place-items-center rounded-full text-lg text-[#F4F1E9]/70 hover:bg-white/10">
              ×
            </button>
          </div>
          <div className="mt-4 h-[3px] overflow-hidden rounded-full bg-[#F4F1E9]/10" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={visited.length}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#72C6BD] to-[#F2C06B] transition-[width] duration-700" style={{ width: `${total ? (visited.length / total) * 100 : 0}%` }} />
          </div>
          {!world.viewer ? (
            <p className="mt-3 text-[11.5px] text-[#F4F1E9]/50">
              Saved in this browser.{" "}
              <a className="text-[#F2C06B] hover:underline" href={`/login?next=${next}`}>
                Sign in
              </a>{" "}
              to keep it on every device.
            </p>
          ) : null}
        </div>
        <div className="flex-1 overflow-y-auto border-t border-[#F4F1E9]/8 px-3 py-2">
          {visited.length ? <p className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F4F1E9]/40">Visited</p> : null}
          {visited.map((r) => (
            <PlaceRow key={r.slug} room={r} visited at={stamps[r.slug]} onGo={() => show(r)} />
          ))}
          {notYet.length ? <p className="px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#F4F1E9]/40">Not yet</p> : null}
          {notYet.map((r) => (
            <PlaceRow key={r.slug} room={r} visited={false} onGo={() => show(r)} />
          ))}
        </div>
        <div className="border-t border-[#F4F1E9]/8 p-4">
          {nextRoom ? (
            <button
              type="button"
              onClick={() => {
                show(nextRoom);
                world.toast(`Next: ${nextRoom.profile.name}. Tap it to visit.`, { tone: "info" });
              }}
              className="w-full rounded-xl bg-[#F2C06B] px-4 py-3 text-[14px] font-semibold text-[#10151D] transition-[filter] hover:brightness-105"
            >
              Next place to visit: {nextRoom.profile.name} →
            </button>
          ) : (
            <p className="text-center text-[13px] text-[#F4F1E9]/70">You&apos;ve visited every place in the district.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
