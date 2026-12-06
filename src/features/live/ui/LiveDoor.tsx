"use client";
/**
 * R-3 — THE DOOR on the first room view (C-3's iso room, after one click on a brand building).
 * Shows who is inside and the room's access mode, and the one action that fits:
 *   OPEN    -> STEP INSIDE (and an optional "ring" to tell the hosts you are here)
 *   RING    -> RING THE BELL -> "waiting…" -> admitted (steps inside) / declined / no answer
 *   LOCKED  -> locked notice
 *   hosts   -> STEP INSIDE + the OPEN / RING / LOCKED switch
 * `onEnter` is the host's STEP INSIDE (R-1's walk-in space, or /live/<slug>); it is only called when the door is open.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DoorState, LiveAccess } from "../shared";
import { ACCESS_LABEL, NAME_MAX } from "../shared";
import { bell, cancelRing, clearRing, fetchDoor, liveApi, ringBell, saveGuestName, savedGuestName, useLive } from "../client/store";
import "./live.css";

type Props = {
  slug: string;
  onEnter: (slug: string) => void;
  /** compact = one row (phones / tight HUDs) */
  compact?: boolean;
  className?: string;
  /** the host shows its own STEP INSIDE (R-1's gold button): leave ours out so there is only one */
  hideStep?: boolean;
};

export function LiveDoor({ slug, onEnter, compact = false, className = "", hideStep = false }: Props) {
  const [door, setDoor] = useState<DoorState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { myRing } = useLive();
  const ring = myRing && myRing.slug === slug ? myRing : null;
  const entered = useRef(false);

  const load = useCallback(() => {
    fetchDoor(slug)
      .then((d) => {
        setDoor(d);
        setErr(null);
      })
      .catch((e) => setErr(e.message));
  }, [slug]);
  useEffect(() => {
    void Promise.resolve().then(() => setName((n) => n || savedGuestName()));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 15_000);
    return () => clearInterval(id);
  }, [load]);

  // countdown while waiting
  useEffect(() => {
    if (ring?.status !== "pending") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [ring?.status]);

  // admitted -> step inside
  useEffect(() => {
    if (ring?.status === "admitted" && !entered.current) {
      entered.current = true;
      const id = setTimeout(() => {
        clearRing();
        onEnter(slug);
      }, 900);
      return () => clearTimeout(id);
    }
  }, [ring?.status, onEnter, slug]);

  const needName = door && !door.signedIn;
  const nameOk = !needName || name.trim().length >= 2;

  const doRing = async () => {
    if (!door || busy) return;
    if (!nameOk) {
      setErr("Type your name so the host knows who is at the door");
      return;
    }
    setBusy(true);
    setErr(null);
    entered.current = false;
    if (needName) saveGuestName(name.trim());
    bell();
    try {
      await ringBell(slug, name.trim());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not ring");
    } finally {
      setBusy(false);
    }
  };

  const enter = () => {
    if (!nameOk) {
      setErr("Type a display name first");
      return;
    }
    if (needName) saveGuestName(name.trim());
    onEnter(slug);
  };

  const setAccess = async (access: LiveAccess) => {
    if (!door) return;
    setDoor({ ...door, access });
    try {
      await liveApi("manage", { room: slug, action: "access", access });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not change access");
      load();
    }
  };

  if (!door) {
    return (
      <div className={`lv-door holo ${compact ? "is-compact" : ""} ${className}`} data-testid="live-door" aria-busy>
        <div className="lv-door-row">
          <span className="holo-label lv-dim">{err ?? "Checking the door…"}</span>
        </div>
      </div>
    );
  }

  const open = door.access === "open" || door.hasPass;
  const left = ring?.status === "pending" ? Math.max(0, Math.ceil((Date.parse(ring.expiresAt) - now) / 1000)) : 0;

  return (
    <div className={`lv-door holo holo-glass holo-cut holo-cut-br holo-hair ${compact ? "is-compact" : ""} ${className}`} data-testid="live-door" data-access={door.access}>
      <div className="lv-door-head">
        <span className={`lv-access lv-access-${door.access}`} data-testid="live-access">
          <i aria-hidden /> {ACCESS_LABEL[door.access]}
        </span>
        <span className="holo-label lv-dim" data-testid="live-inside">
          {door.inside} inside
        </span>
      </div>

      {door.welcome && (
        <p className="lv-note lv-welcome" data-testid="live-welcome">
          “{door.welcome}”
        </p>
      )}

      {door.canManage ? (
        <>
          {!hideStep && (
            <div className="lv-door-row">
              <button type="button" className="holo-btn holo-btn-primary holo-cut holo-cut-br lv-grow" onClick={() => onEnter(slug)} data-testid="live-step-inside">
                Step inside
              </button>
            </div>
          )}
          <div className="lv-seg" role="radiogroup" aria-label="Who can enter">
            {(["open", "ring", "locked"] as const).map((a) => (
              <button key={a} type="button" role="radio" aria-checked={door.access === a} className={door.access === a ? "is-on" : ""} onClick={() => void setAccess(a)} data-testid={`live-set-${a}`}>
                {ACCESS_LABEL[a]}
              </button>
            ))}
          </div>
          <p className="lv-note">You host this space. Rings pop up wherever you are on the site.</p>
        </>
      ) : door.blocked ? (
        <p className="lv-note">The host removed you from this space.</p>
      ) : ring?.status === "pending" ? (
        <div className="lv-wait" data-testid="live-waiting" role="status" aria-live="polite">
          <span className="lv-bell is-ringing" aria-hidden>
            <BellIcon />
          </span>
          <div className="lv-grow">
            <div className="lv-wait-t">Waiting for {door.room.ownerName || "the host"}…</div>
            <div className="holo-label lv-dim">The bell rang · {left}s</div>
          </div>
          <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => void cancelRing()}>
            Cancel
          </button>
        </div>
      ) : ring?.status === "admitted" ? (
        <div className="lv-wait is-in" data-testid="live-admitted" role="status">
          <span className="lv-bell" aria-hidden>
            <BellIcon />
          </span>
          <div className="lv-wait-t">You are in. Stepping inside…</div>
        </div>
      ) : (
        <>
          {ring && (ring.status === "declined" || ring.status === "expired") && (
            <p className="lv-note lv-note-gold" data-testid={`live-${ring.status}`} role="status">
              {ring.status === "declined" ? "The host can't let you in right now. Try again later." : "No answer at the door. You can ring again."}
            </p>
          )}
          {needName && (door.access !== "locked" || open) && (
            <label className="lv-name holo-cut holo-cut-sm">
              <span className="holo-label lv-dim">Your name</span>
              <input
                className="holo-input"
                value={name}
                maxLength={NAME_MAX}
                placeholder="Display name"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (open ? enter() : void doRing())}
                data-testid="live-guest-name"
                autoComplete="nickname"
              />
            </label>
          )}
          {door.access === "locked" && !door.hasPass ? (
            <p className="lv-note" data-testid="live-locked">
              <LockIcon /> {door.room.name} is locked right now. The host is not taking visitors.
            </p>
          ) : open ? (
            <div className="lv-door-row">
              {!hideStep && (
                <button type="button" className="holo-btn holo-btn-primary holo-cut holo-cut-br lv-grow" onClick={enter} data-testid="live-step-inside">
                  Step inside
                </button>
              )}
              <button type="button" className="holo-btn holo-btn-sm holo-btn-gold holo-cut holo-cut-br lv-grow" onClick={() => void doRing()} disabled={busy} title="Ring the bell: tell the host you are here" aria-label="Ring the bell" data-testid="live-ring-open">
                <BellIcon /> Ring the bell
              </button>
            </div>
          ) : (
            <button type="button" className="holo-btn holo-btn-gold holo-btn-lg holo-cut holo-cut-br lv-ring" onClick={() => void doRing()} disabled={busy} data-testid="live-ring">
              <BellIcon /> Ring the bell
            </button>
          )}
        </>
      )}
      {err && (
        <p className="lv-err" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

export function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  );
}
export function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="5" y="11" width="14" height="9" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
