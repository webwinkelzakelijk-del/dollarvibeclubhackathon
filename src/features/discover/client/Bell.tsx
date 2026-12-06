"use client";
/**
 * #9 bell inbox panel: your alerts (goes live in 10 min / live now / posted an update / refreshed their room),
 * the brands you follow (fly there, unfollow), and the optional desktop-notification switch.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { LiveRoom } from "@/lib/rooms";
import { loginHref, markInboxSeen } from "@/features/launches/client/store";
import { holoGsap } from "@/features/holo/ui/motion";
import { prefersReducedMotion } from "@/features/holo/tokens";
import { alertsStore, clearAlerts, markAllRead, notifySupported, setNotify } from "./alerts";
import { followStore } from "./follows";
import { FollowButton } from "./FollowButton";
import type { DiscoverHost } from "./host";
import type { AlertItem } from "../types";

const ICON: Record<AlertItem["kind"], string> = { reminder: "◷", live: "●", update: "✎", refresh: "↻", launch: "✦" };

function ago(t: number) {
  const m = Math.max(0, (Date.now() - t) / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${Math.round(m)}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

export function BellPanel({ host, onClose, bySlug }: { host: DiscoverHost; onClose: () => void; bySlug: Map<string, LiveRoom> }) {
  const { items, notify } = useSyncExternalStore(alertsStore.subscribe, alertsStore.get, alertsStore.server);
  const follows = useSyncExternalStore(followStore.subscribe, followStore.list, () => EMPTY);
  const ref = useRef<HTMLDivElement>(null);
  const signedOut = host.viewer === null;
  const followed = useMemo(() => follows.map((s) => bySlug.get(s)).filter((r): r is LiveRoom => !!r), [follows, bySlug]);

  useEffect(() => {
    // opening the bell marks everything seen (here and in Lane G's inbox)
    const t = window.setTimeout(() => {
      markAllRead();
      if (host.viewer) void markInboxSeen();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [host.viewer]);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    holoGsap().fromTo(el, { autoAlpha: 0, x: 24 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: "expo.out" });
    holoGsap().from(el.querySelectorAll("[data-row]"), { autoAlpha: 0, x: 12, duration: 0.4, stagger: 0.03, delay: 0.08, ease: "expo.out", clearProps: "transform" });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div ref={ref} className="holo dsc-panel holo-cut holo-cut-tl holo-cut-br holo-hair" role="dialog" aria-label="Alerts">
      <div className="dsc-panel-head">
        <span className="holo-label">Alerts</span>
        <span className="holo-num holo-dim">{String(items.filter((i) => !i.read).length).padStart(2, "0")}</span>
        <button type="button" className="dsc-x" onClick={onClose} aria-label="Close alerts">
          ✕
        </button>
      </div>
      {signedOut ? (
        <div className="dsc-empty" data-row>
          <p>Sign in and follow a brand: you&apos;ll get an alert 10 minutes before it goes live, when it opens its room, and when it posts an update.</p>
          <a className="holo-btn holo-btn-primary holo-cut holo-cut-tr dsc-btn" href={loginHref()}>
            <span>Sign in ▸</span>
          </a>
        </div>
      ) : (
        <>
          <ul className="dsc-alerts">
            {items.map((a) => (
              <li key={a.key} data-row>
                <button
                  type="button"
                  className={`dsc-alert is-${a.kind}${a.read ? "" : " is-unread"}`}
                  onClick={() => {
                    onClose();
                    host.enterRoom(a.slug);
                  }}
                >
                  <span className="dsc-alert-ic" aria-hidden>
                    {ICON[a.kind]}
                  </span>
                  <span className="dsc-alert-main">
                    <span className="dsc-alert-title">{a.title}</span>
                    {a.body && <span className="dsc-alert-body">{a.body}</span>}
                  </span>
                  <span className="holo-num holo-dim dsc-alert-t">{ago(a.at)}</span>
                </button>
              </li>
            ))}
            {!items.length && (
              <li className="dsc-empty" data-row>
                <p>{followed.length ? "Nothing new yet. Alerts from the brands you follow land here." : "Follow a brand (on its profile, in the tour or in Tribe Charts) to get alerts here."}</p>
              </li>
            )}
          </ul>
          <div className="dsc-sub" data-row>
            <span className="holo-label holo-label-sm holo-dim">Following · {followed.length}</span>
          </div>
          <ul className="dsc-follows">
            {followed.map((r) => (
              <li key={r.slug} data-row>
                <button
                  type="button"
                  className="dsc-follow-row"
                  onClick={() => {
                    onClose();
                    void host.blocks?.flyToBrand?.(r.slug);
                    host.setHover(r.slug);
                  }}
                >
                  <i className="dsc-pin-ic" aria-hidden />
                  <span>{r.profile.name}</span>
                  <span className="holo-dim dsc-follow-cat">{r.profile.category}</span>
                </button>
                <FollowButton slug={r.slug} name={r.profile.name} viewer={host.viewer} compact />
              </li>
            ))}
          </ul>
          <div className="dsc-panel-foot" data-row>
            {notifySupported() && (
              <button type="button" className={`dsc-chipbtn${notify ? " is-on" : ""}`} aria-pressed={notify} onClick={() => void setNotify(!notify)}>
                {notify ? "Desktop alerts on" : "Desktop alerts off"}
              </button>
            )}
            {items.length > 0 && (
              <button type="button" className="dsc-chipbtn" onClick={clearAlerts}>
                Clear
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
const EMPTY: readonly string[] = [];
