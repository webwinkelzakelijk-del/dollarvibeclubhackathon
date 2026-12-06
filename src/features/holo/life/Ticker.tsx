"use client";
/**
 * F-1 CITY FEED TICKER — a slim HOLO strip at the bottom of the map with real city events (new neighbours, updates,
 * launches, people inside, vote milestones). Click an item -> fly to that building. Pauses on hover / focus.
 * Reduced motion: a static list (newest first), no marquee.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ago, launchText, type FeedItem } from "./feed";
import type { FeedStore } from "./index";
import "./life.css";

const EMPTY: FeedItem[] = [];
const SPEED_PX_S = 46;

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setR(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return r;
}

const KIND_LABEL: Record<FeedItem["kind"], string> = {
  neighbor: "NEW",
  update: "POST",
  launch: "LAUNCH",
  votes: "VOTES",
  presence: "LIVE",
  donation: "TIP",
  guestbook: "GUEST",
  goal: "GOAL",
  refresh: "UPDATE",
};

function Item({ it, now, onPick, hidden }: { it: FeedItem; now: number; onPick: (slug: string) => void; hidden?: boolean }) {
  const text = it.launch ? launchText(it.launch, now) : it.text;
  const when = it.launch || it.kind === "presence" ? null : ago(it.at, now);
  const fresh = !hidden && now - Date.parse(it.at) < 20_000 && !it.launch;
  return (
    <li className={`life-tk-item is-${it.tone}${fresh ? " is-fresh" : ""}`} aria-hidden={hidden || undefined}>
      <button
        type="button"
        className="life-tk-btn"
        disabled={!it.slug}
        tabIndex={hidden ? -1 : undefined}
        onClick={() => it.slug && onPick(it.slug)}
        title={it.slug ? `${text} · fly there` : text}
      >
        <span className="life-tk-kind">{KIND_LABEL[it.kind]}</span>
        <span className="life-tk-text">{text}</span>
        {when && <span className="life-tk-when">{when}</span>}
      </button>
    </li>
  );
}

export function CityTicker({ feed, onPick, hidden = false }: { feed: FeedStore | null; onPick: (slug: string) => void; hidden?: boolean }) {
  const items = useSyncExternalStore(feed?.subscribe ?? noopSub, feed?.getSnapshot ?? emptySnap, emptySnap);
  const now = useNow(30_000);
  const reduced = useReducedMotion();
  const trackRef = useRef<HTMLUListElement>(null);
  const [dur, setDur] = useState(40);
  const marquee = !reduced && items.length > 0;

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el || !marquee) return;
    const measure = () => setDur(Math.max(18, el.scrollWidth / 2 / SPEED_PX_S));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [marquee, items]);

  if (!feed) return null;
  return (
    <section className={`life-ticker${hidden ? " is-hidden" : ""}${reduced ? " is-static" : ""}`} aria-label="City feed" data-life-ticker>
      <div className="life-tk-head" aria-hidden>
        <i className="life-tk-dot" />
        <span>CITY FEED</span>
      </div>
      <div className="life-tk-view">
        {items.length === 0 ? (
          <p className="life-tk-empty">Listening to the city…</p>
        ) : (
          <ul ref={trackRef} className={`life-tk-track${marquee ? " is-run" : ""}`} style={marquee ? ({ "--life-dur": `${dur.toFixed(1)}s` } as React.CSSProperties) : undefined}>
            {items.map((it) => (
              <Item key={it.id} it={it} now={now} onPick={onPick} />
            ))}
            {/* second copy for a seamless loop (not for screen readers / keyboard) */}
            {marquee && items.map((it) => <Item key={`b-${it.id}`} it={it} now={now} onPick={onPick} hidden />)}
          </ul>
        )}
      </div>
    </section>
  );
}

const noopSub = () => () => {};
const emptySnap = () => EMPTY;
