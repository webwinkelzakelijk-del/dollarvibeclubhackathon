"use client";
/**
 * R-3 — the OWNER POP-UP, anywhere on the site: "NAME is at the door of BRAND" with LET IN / DECLINE.
 * Mount once (root layout). It only opens the live stream for signed-in people who own or co-own a live room;
 * everyone else costs one small GET. Optional desktop notification when the tab is in the background.
 */
import { useEffect, useState } from "react";
import { answerRing, startInbox, useLive } from "../client/store";
import { BellIcon } from "./LiveDoor";
import "./live.css";

export function LiveInbox() {
  const { rings, answered, managed } = useLive();
  const [now, setNow] = useState(() => Date.now());
  const [perm, setPerm] = useState<NotificationPermission | "na">("na");

  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const go = () => void startInbox();
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 3000 });
    else setTimeout(go, 1500);
    setPerm(typeof Notification === "undefined" ? "na" : Notification.permission);
  }, []);

  const live = rings.filter((r) => Date.parse(r.expiresAt) > now);
  useEffect(() => {
    if (!rings.length) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [rings.length]);

  if (!live.length && !answered.length) return null;
  return (
    <div className="lv-inbox holo" aria-live="assertive" data-testid="live-inbox">
      {live.map((r) => {
        const left = Math.max(0, Math.ceil((Date.parse(r.expiresAt) - now) / 1000));
        return (
          <div key={r.id} className="lv-pop holo-glass holo-cut holo-cut-br holo-hair holo-hair-gold" role="alertdialog" aria-label={`${r.name} is at the door of ${r.roomName}`} data-testid="live-ring-popup">
            <div className="lv-pop-top">
              <span className="lv-bell is-ringing" aria-hidden>
                <BellIcon />
              </span>
              <div className="lv-grow">
                <div className="lv-pop-t">
                  <b>{r.name}</b> is at the door of <span className="lv-gold">{r.roomName}</span>
                </div>
                <div className="holo-label lv-dim">
                  {r.member ? "Member" : "Guest"} · {left}s
                </div>
              </div>
            </div>
            <div className="lv-door-row">
              <button type="button" className="holo-btn holo-btn-primary holo-btn-sm holo-cut holo-cut-br lv-grow" onClick={() => void answerRing(r.id, true)} data-testid="live-let-in">
                Let in
              </button>
              <button type="button" className="holo-btn holo-btn-sm lv-grow" onClick={() => void answerRing(r.id, false)} data-testid="live-decline">
                Decline
              </button>
            </div>
            {perm === "default" && (
              <button
                type="button"
                className="lv-link"
                onClick={() =>
                  void Notification.requestPermission()
                    .then(setPerm)
                    .catch(() => {})
                }
              >
                Also alert me when this tab is in the background
              </button>
            )}
          </div>
        );
      })}
      {answered.map((a) => (
        <div key={a.id} className="lv-pop lv-pop-done holo-glass holo-cut holo-cut-br" role="status">
          <span className="holo-label lv-dim">
            {a.status === "admitted" ? `${a.name ?? "Guest"} let in${a.by ? ` by ${a.by}` : ""}` : a.status === "declined" ? `${a.name ?? "Guest"} declined${a.by ? ` by ${a.by}` : ""}` : "The guest stopped ringing"}
            {managed.length > 1 ? ` · ${managed.find((m) => m.slug === a.roomSlug)?.name ?? ""}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
