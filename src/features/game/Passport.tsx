"use client";
import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import type { WorldApi } from "@/extensions/types";
import type { LiveRoom } from "@/lib/rooms";
import { roomColor } from "./looks";
import { game, safeSet, setUi, useGame } from "./store";
import s from "./game.module.css";

export const BADGES = [
  { at: 3, name: "Explorer", blurb: "Stamped 3 rooms" },
  { at: 5, name: "Regular", blurb: "Stamped 5 rooms" },
  { at: 10, name: "Tribe Elder", blurb: "Stamped 10 rooms" },
] as const;
export const ALL_BADGE = { name: "Tribe Legend", blurb: "Every room on the map" };

const LS_STAMPS = "vt_passport";

function readLocal(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(LS_STAMPS) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function earnedBadges(count: number, total: number): string[] {
  const out: string[] = BADGES.filter((b) => count >= b.at).map((b) => b.name);
  if (total > 0 && count >= total) out.push(ALL_BADGE.name);
  return out;
}

/** Postal-stamp art for a room: perforated ring in the room's colour, the room art inside, name on the rim. */
export function StampArt({ room, size = 96, stamped }: { room: LiveRoom; size?: number; stamped: boolean }) {
  const c = roomColor(room.slug);
  const id = `st-${room.slug}`;
  const name = room.profile.name.toUpperCase().slice(0, 22);
  if (!stamped)
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" aria-label={`${room.profile.name}: not stamped yet`}>
        <circle cx="50" cy="50" r="44" fill="rgba(244,241,233,0.03)" stroke="#566675" strokeWidth="2.5" strokeDasharray="6 5" />
        <text x="50" y="58" textAnchor="middle" fontSize="24" fontWeight="700" fill="#566675">?</text>
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ transform: "rotate(-8deg)" }} aria-label={`${room.profile.name}: stamped`}>
      <defs>
        <clipPath id={`${id}-clip`}>
          <circle cx="50" cy="50" r="27" />
        </clipPath>
        <path id={`${id}-arc`} d="M 50 50 m -36 0 a 36 36 0 1 1 72 0 a 36 36 0 1 1 -72 0" />
      </defs>
      <circle cx="50" cy="50" r="46" fill="#10151D" stroke={c} strokeWidth="3" strokeDasharray="2.2 2.6" />
      <circle cx="50" cy="50" r="42" fill="none" stroke={c} strokeWidth="1.5" />
      <circle cx="50" cy="50" r="29" fill="#1B2430" stroke={c} strokeWidth="2" />
      <image href={room.artUrl} x="14" y="2" width="72" height="72" clipPath={`url(#${id}-clip)`} preserveAspectRatio="xMidYMid slice" />
      <text fontSize="8.5" fontWeight="800" letterSpacing="1.4" fill={c}>
        <textPath href={`#${id}-arc`} startOffset="50%" textAnchor="middle">
          {`★ ${name} ★`}
        </textPath>
      </text>
    </svg>
  );
}

/** Stamp on entering a room or opening its profile; sync guests (localStorage) and members (DB). */
export function usePassportSync(world: WorldApi) {
  const signedIn = !!world.viewer;
  const lastSlug = useRef<string | null>(null);

  // Load + merge on mount / sign-in.
  useEffect(() => {
    let cancelled = false;
    const local = readLocal();
    if (!signedIn) {
      setUi({ stamps: local });
      return;
    }
    (async () => {
      try {
        const pending = Object.keys(local);
        const res = await fetch("/api/game/passport", {
          method: pending.length ? "POST" : "GET",
          headers: { "content-type": "application/json" },
          body: pending.length ? JSON.stringify({ slugs: pending }) : undefined,
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { stamps: Array<{ slug: string; stampedAt: string }> };
        if (cancelled) return;
        const merged: Record<string, string> = {};
        for (const st of data.stamps) merged[st.slug] = st.stampedAt;
        setUi({ stamps: merged });
        if (pending.length) safeSet(LS_STAMPS, "{}");
      } catch {
        if (!cancelled) setUi({ stamps: local });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const slug = world.enteredSlug ?? world.profileSlug;
  useEffect(() => {
    if (!slug || slug === lastSlug.current) return;
    lastSlug.current = slug;
    const room = world.roomBySlug(slug);
    if (!room) return;
    const { stamps } = game().ui;
    if (stamps[slug]) return;
    const live = new Set(world.rooms.map((r) => r.slug));
    const before = Object.keys(stamps).filter((k) => live.has(k)).length;
    const next = { ...stamps, [slug]: new Date().toISOString() };
    setUi({ stamps: next, stampFx: { slug, at: Date.now() } });
    setTimeout(() => setUi((u) => (u.stampFx?.slug === slug ? { stampFx: null } : {})), 2700);
    if (signedIn) {
      void fetch("/api/game/passport", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slugs: [slug] }) }).catch(() => {});
    } else safeSet(LS_STAMPS, JSON.stringify(next));
    const total = world.rooms.length;
    const had = earnedBadges(before, total);
    const now = earnedBadges(before + 1, total);
    const fresh = now.filter((b) => !had.includes(b));
    world.toast(`Passport stamped: ${room.profile.name} (${before + 1}/${total})`, { tone: "success" });
    for (const b of fresh) setTimeout(() => world.toast(`Badge unlocked: ${b}!`, { tone: "celebrate", durationMs: 5000 }), 900);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
}

function BadgeArt({ name, earned, i }: { name: string; earned: boolean; i: number }) {
  const colors = ["#72C6BD", "#F2C06B", "#E58A7B", "#A98BE0"];
  const c = earned ? colors[i % colors.length] : "#566675";
  return (
    <div className="flex flex-col items-center gap-1" title={name}>
      <svg width="46" height="52" viewBox="0 0 46 52" aria-hidden>
        <path d="M23 2 L42 11 V27 C42 39 33 46 23 50 C13 46 4 39 4 27 V11 Z" fill={earned ? "#10151D" : "none"} stroke={c} strokeWidth="2.5" strokeDasharray={earned ? undefined : "4 3"} strokeLinejoin="round" />
        {earned ? <path d="M15 26 L21 32 L32 19" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /> : <text x="23" y="31" textAnchor="middle" fontSize="13" fill={c} fontWeight="700">{i < 3 ? BADGES[i].at : "∞"}</text>}
      </svg>
      <span className={`text-[10.5px] font-semibold leading-tight text-center ${earned ? "text-[#F4F1E9]" : "text-[#8b97a3]"}`}>{name}</span>
    </div>
  );
}

/** The passport book (bottom sheet on phones, card on desktop). */
export function PassportBook() {
  const world = useWorld();
  const open = useGame((u) => u.panel === "passport");
  const stamps = useGame((u) => u.stamps);
  const rooms = useMemo(() => [...world.rooms].sort((a, b) => a.y + a.x - (b.y + b.x) || a.x - b.x), [world.rooms]);
  if (!open || typeof document === "undefined") return null;
  const count = rooms.filter((r) => stamps[r.slug]).length;
  const total = rooms.length;
  const earned = earnedBadges(count, total);
  const nextRoom = (() => {
    const { me } = game().sim;
    return rooms.filter((r) => !stamps[r.slug]).sort((a, b) => Math.hypot(a.x + 0.5 - me.x, a.y + 0.5 - me.y) - Math.hypot(b.x + 0.5 - me.x, b.y + 0.5 - me.y))[0];
  })();
  const goNext = () => {
    if (!nextRoom) return;
    setUi({ panel: null });
    world.camera.focusCell(nextRoom.x, nextRoom.y, { animate: true });
    world.highlight([nextRoom.slug]);
    setTimeout(() => world.highlight(null), 4000);
    world.toast(`Next stop: ${nextRoom.profile.name} — tap it to step inside`, { tone: "info" });
  };
  const nextBadge = BADGES.find((b) => count < b.at);
  return createPortal(
    <div data-game-ui className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" onPointerDown={(e) => e.target === e.currentTarget && setUi({ panel: null })}>
      <div
        role="dialog"
        aria-label="Tribe Passport"
        className={`${s.sheetIn} relative m-0 flex max-h-[64vh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-3xl border border-[#F4F1E9]/15 bg-[#121a2c]/95 text-[#F4F1E9] shadow-[0_20px_60px_rgba(0,0,0,0.6)] backdrop-blur-md sm:max-h-[80vh] sm:rounded-3xl`}
      >
        <div className="flex items-center gap-3 border-b border-[#F4F1E9]/10 px-5 pb-3 pt-4">
          <svg width="34" height="40" viewBox="0 0 34 40" aria-hidden>
            <rect x="2" y="2" width="30" height="36" rx="4" fill="#F2C06B" stroke="#10151D" strokeWidth="2" />
            <circle cx="17" cy="17" r="7.5" fill="none" stroke="#10151D" strokeWidth="1.8" />
            <path d="M9.5 17 H24.5 M17 9.5 C13 14 13 20 17 24.5 C21 20 21 14 17 9.5" fill="none" stroke="#10151D" strokeWidth="1.5" />
            <path d="M10 31 H24" stroke="#10151D" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-tight">Tribe Passport</h2>
            <p className="text-xs text-[#b9c3cc]">
              {count}/{total} rooms stamped{nextBadge ? ` · ${nextBadge.at - count} more for “${nextBadge.name}”` : ""}
              {!world.viewer ? (
                <>
                  {" · "}
                  <a className="text-[#F2C06B] underline" href={`/login?next=${encodeURIComponent(typeof location !== "undefined" ? location.pathname + location.search : "/")}`}>
                    Sign in to keep it
                  </a>
                </>
              ) : null}
            </p>
          </div>
          <button type="button" aria-label="Close passport" onClick={() => setUi({ panel: null })} className="grid h-9 w-9 place-items-center rounded-full border border-[#F4F1E9]/20 text-xl hover:bg-white/10">
            ×
          </button>
        </div>
        <div className="mx-5 mt-3 h-2 overflow-hidden rounded-full bg-[#F4F1E9]/10">
          <div className="h-full rounded-full bg-gradient-to-r from-[#72C6BD] to-[#F2C06B] transition-[width] duration-700" style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
        </div>
        <div className="flex justify-around gap-2 px-5 pt-3">
          {BADGES.map((b, i) => (
            <BadgeArt key={b.name} name={b.name} earned={earned.includes(b.name)} i={i} />
          ))}
          <BadgeArt name={ALL_BADGE.name} earned={earned.includes(ALL_BADGE.name)} i={3} />
        </div>
        <div className="grid grid-cols-3 gap-x-2 gap-y-3 overflow-y-auto px-4 py-4 sm:grid-cols-4">
          {rooms.map((r) => (
            <button
              key={r.slug}
              type="button"
              className="flex flex-col items-center gap-1 rounded-xl p-1 hover:bg-white/5"
              onClick={() => {
                setUi({ panel: null });
                world.camera.focusCell(r.x, r.y, { animate: true });
              }}
            >
              <StampArt room={r} size={78} stamped={!!stamps[r.slug]} />
              <span className={`line-clamp-1 text-[11px] ${stamps[r.slug] ? "text-[#F4F1E9]" : "text-[#8b97a3]"}`}>{r.profile.name}</span>
            </button>
          ))}
        </div>
        <div className="border-t border-[#F4F1E9]/10 p-4">
          {nextRoom ? (
            <button
              type="button"
              onClick={goNext}
              className="w-full rounded-2xl bg-gradient-to-b from-[#F7CF85] to-[#E2A94A] px-4 py-3 text-[15px] font-bold text-[#10151D] shadow-[0_4px_0_#8a6420] active:translate-y-[2px] active:shadow-[0_2px_0_#8a6420]"
            >
              Next unstamped room: {nextRoom.profile.name} →
            </button>
          ) : (
            <p className="text-center text-sm font-semibold text-[#F2C06B]">Every room stamped. You are a Tribe Legend.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
