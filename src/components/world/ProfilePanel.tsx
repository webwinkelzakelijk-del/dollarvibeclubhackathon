"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import type { RoomProps, WorldExtension } from "@/extensions/types";
import { NextDoor } from "@/features/engage/NextDoor";
import type { LiveRoom, VoteState } from "./types";
import { towerTiles, VOTES_PER_TILE } from "./iso";
import { SlotBoundary } from "./SlotBoundary";
import { brandOf } from "./daylight";
import { track } from "@/lib/track";

type Tab = string;
/** C-6: phones show this many tabs; the rest sit under a "More" tab (the bar never scrolls sideways at 390 px) */
const PHONE_TABS = 3;
const PHONE_MQ = "(max-width: 640px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia?.(PHONE_MQ);
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
};
type TabDef = { id: string; label: string; Component?: ComponentType<RoomProps>; owner?: string };
/** Plugin ProfileActions shown inline next to CTA / Contact / vote; all others live in the "More" menu. */
const INLINE_ACTIONS = new Set(["launches", "showcase"]);
const HOST_TABS: TabDef[] = [
  { id: "story", label: "Story" },
  { id: "work", label: "Featured work" },
  { id: "updates", label: "Updates" },
];
/** Host tabs first; a plugin tab with the same id REPLACES the host's (e.g. Lane G's "updates"). */
function buildTabs(EXTENSIONS: WorldExtension[]): TabDef[] {
  const tabs: TabDef[] = HOST_TABS.map((t) => ({ ...t }));
  for (const ext of EXTENSIONS)
    for (const t of ext.profileTabs ?? []) {
      const i = tabs.findIndex((x) => x.id === t.id);
      const def = { id: t.id, label: t.label, Component: t.Component, owner: ext.id };
      if (i >= 0) tabs[i] = def;
      else tabs.push(def);
    }
  return tabs;
}
type Update = { at: string; kind: string; text: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-03" -> "3 Dec 2026" (no timezone drift). */
export function formatAsOf(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export function ProfilePanel({
  room,
  origin,
  initialTab,
  tabNonce,
  signedIn,
  onClose,
  onToast,
  onVoted,
  extensions,
}: {
  room: LiveRoom;
  /** Screen rect of the mainframe the profile expands from. */
  origin: DOMRect | null;
  initialTab?: string | null;
  /** Bumped by the host on every openProfile() so the same tab can be re-selected. */
  tabNonce?: number;
  /** From the host's viewer state; undefined while unknown. */
  signedIn?: boolean;
  onClose: () => void;
  onToast: (text: string) => void;
  onVoted: (slug: string, netVotes: number) => void;
  /** Plugins (loaded lazily by the host; empty on first paint). */
  extensions: WorldExtension[];
}) {
  const EXTENSIONS = extensions;
  const p = room.profile;
  const ref = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const tabs = useMemo(() => buildTabs(EXTENSIONS), [EXTENSIONS]);
  const [tab, setTab] = useState<Tab>(initialTab ?? "story");
  // owner analytics (/dashboard/analytics): one profile_open per opened profile
  useEffect(() => track("profile_open", room.slug), [room.slug]);
  // openProfile(slug, tab) while already open, or ?tab= once plugin tabs arrive
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follow the host's requested tab
    if (initialTab) setTab(initialTab);
  }, [initialTab, tabNonce]);
  const activeTab = tabs.find((t) => t.id === tab) ?? tabs[0];
  const [vote, setVote] = useState<VoteState | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia?.(PHONE_MQ).matches ?? false, () => false);
  const [tabMoreOpen, setTabMoreOpen] = useState(false);
  // phones: the first tabs + the active one stay in the bar; the rest go under "More"
  const { shownTabs, moreTabs } = useMemo(() => {
    if (!phone || tabs.length <= PHONE_TABS + 1) return { shownTabs: tabs, moreTabs: [] as TabDef[] };
    const head = tabs.slice(0, PHONE_TABS);
    const act = tabs.find((t) => t.id === tab);
    const shown = act && !head.includes(act) ? [...head.slice(0, PHONE_TABS - 1), act] : head;
    return { shownTabs: shown, moreTabs: tabs.filter((t) => !shown.includes(t)) };
  }, [phone, tabs, tab]);
  // the "More" menu closes on a tap/click outside it
  useEffect(() => {
    if (!moreOpen) return;
    const down = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".vt-more")) setMoreOpen(false);
    };
    window.addEventListener("pointerdown", down);
    return () => window.removeEventListener("pointerdown", down);
  }, [moreOpen]);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const closing = useRef(false);

  // expand from the mainframe to the full canvas width
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (origin && !reduce) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const from = `inset(${origin.top}px ${vw - origin.right}px ${vh - origin.bottom}px ${origin.left}px round 18px)`;
      el.animate([{ clipPath: from, opacity: 0.6 }, { clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 }], {
        duration: 560,
        easing: "cubic-bezier(.2,.8,.2,1)",
      });
    } else {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduce ? 1 : 220 });
    }
    closeBtn.current?.focus({ preventScroll: true });
  }, [origin]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const el = ref.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduce) return onClose();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const to = origin
      ? `inset(${origin.top}px ${vw - origin.right}px ${vh - origin.bottom}px ${origin.left}px round 18px)`
      : `inset(${vh / 2}px ${vw / 2}px ${vh / 2}px ${vw / 2}px round 18px)`;
    const a = el.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 }, { clipPath: to, opacity: 0 }], {
      duration: 380,
      easing: "cubic-bezier(.4,0,.2,1)",
      fill: "forwards",
    });
    a.onfinish = onClose;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // A modal opened from the profile (Book a call, demo, share sheet, checkout…) closes itself first.
        const modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
        if (Array.from(modals).some((d) => d !== ref.current && d.getClientRects().length > 0)) return;
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the viewer's current vote
  useEffect(() => {
    let alive = true;
    fetch(`/api/rooms/${room.slug}/vote`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => alive && v && setVote(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [room.slug]);

  // keep the net count in sync with live votes from others
  const net = room.netVotes;
  const myVote = vote?.vote ?? 0;

  useEffect(() => {
    if (tab !== "updates" || updates || activeTab.Component) return;
    fetch(`/api/rooms/${room.slug}/updates`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { updates: [] }))
      .then((d) => setUpdates(d.updates ?? []))
      .catch(() => setUpdates([]));
  }, [tab, updates, room.slug, activeTab.Component]);

  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/p/${room.slug}` : `/p/${room.slug}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast("Profile link copied");
    } catch {
      window.prompt("Copy this profile link", shareUrl);
    }
  };
  const share = async () => {
    const data = { title: `${p.name} on Vibe Tribe`, text: p.tagline, url: shareUrl };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    await copyLink();
  };

  const castVote = async (value: 1 | -1) => {
    if (busy) return;
    if (signedIn === false || (vote && !vote.signedIn)) {
      setSignInPrompt(true);
      return;
    }
    const next = myVote === value ? 0 : value;
    setBusy(true);
    try {
      const r = await fetch(`/api/rooms/${room.slug}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: next }),
      });
      if (r.status === 401) {
        setSignInPrompt(true);
        return;
      }
      if (!r.ok) throw new Error();
      const v = (await r.json()) as VoteState;
      setVote(v);
      onVoted(room.slug, v.netVotes);
    } catch {
      onToast("Couldn't save your vote — try again");
    } finally {
      setBusy(false);
    }
  };

  const tiles = towerTiles(net);
  const toNext = VOTES_PER_TILE * tiles - Math.max(0, net);
  const loginHref = `/login?next=${encodeURIComponent(`/p/${room.slug}`)}`;
  const place = [p.region, p.country].filter(Boolean).join(", ");

  return (
    <div ref={ref} className="vt-profile" role="dialog" aria-modal="true" aria-label={`Public profile: ${p.name}`}>
      <div className="vt-profile-bar">
        <span className="vt-profile-bar-title">
          <span className="vt-dot" /> Public profile
        </span>
        <div className="vt-profile-bar-actions">
          <button className="vt-btn vt-btn-ghost" onClick={copyLink} aria-label="Copy profile link">
            <IconLink /> <span className="vt-hide-sm">Copy profile link</span>
          </button>
          <button className="vt-btn vt-btn-ghost" onClick={share} aria-label="Share">
            <IconShare /> <span className="vt-hide-sm">Share</span>
          </button>
          <button ref={closeBtn} className="vt-btn vt-btn-icon" onClick={close} aria-label="Close profile">
            ×
          </button>
        </div>
      </div>

      <div className="vt-profile-scroll">
        <div className="vt-profile-inner" style={{ ["--brand" as string]: brandOf(p) }}>
          <section className="vt-hero">
            <div className="vt-hero-text">
              {p.brand?.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="vt-brand-logo" src={p.brand.logo} alt={`${p.name} logo`} width={56} height={56} />
              )}
              <p className="vt-eyebrow">{p.headline ?? `Inside ${p.name}`}</p>
              <h2 className="vt-hero-name">{p.name}</h2>
              <p className="vt-hero-owner">
                {p.ownerName}
                {place && <> · {place}</>}
                <span className="vt-chip">{p.category}</span>
                {room.isDemo && (
                  <span className="vt-chip vt-chip-demo" title="A fictional business that shows what a room in Vibe Tribe can look like">
                    DEMO
                  </span>
                )}
              </p>
              <p className="vt-hero-tagline">{p.tagline}</p>
              {p.metric && (
                <p className="vt-metric">
                  <strong>{p.metric.value}</strong> {p.metric.label} <span>· as of {formatAsOf(p.metric.asOf)}</span>
                </p>
              )}
              <div className="vt-hero-actions">
                <a className="vt-btn vt-btn-gold vt-cta" href={p.cta.url} target="_blank" rel="noopener noreferrer nofollow" onClick={() => track("cta_click", room.slug)}>
                  {p.cta.label} →
                </a>
                {(p.contact.email || p.contact.url || p.website) && (
                  <a
                    className="vt-btn vt-btn-outline"
                    href={p.contact.email ? `mailto:${p.contact.email}` : (p.contact.url ?? p.website)}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                  >
                    {p.contact.label ?? "Contact"}
                  </a>
                )}
                <div className="vt-vote-group" role="group" aria-label="Vote">
                  <button className={`vt-vote${myVote === 1 ? " is-on" : ""}`} onClick={() => castVote(1)} disabled={busy} aria-pressed={myVote === 1} title="Upvote" aria-label="Upvote">
                    ▲ <span>Upvote</span>
                  </button>
                  <span className="vt-net" aria-live="polite" title="Net votes">
                    {net > 0 ? `+${net}` : net}
                  </span>
                  <button className={`vt-vote is-down${myVote === -1 ? " is-on" : ""}`} onClick={() => castVote(-1)} disabled={busy} aria-pressed={myVote === -1} title="Downvote" aria-label="Downvote">
                    ▼ <span>Downvote</span>
                  </button>
                </div>
                {/* primary plugin action (Follow) stays inline; everything else goes into one "More" menu */}
                {EXTENSIONS.filter((ext) => ext.ProfileActions && INLINE_ACTIONS.has(ext.id)).map((ext) => {
                  const A = ext.ProfileActions!;
                  return (
                    <SlotBoundary key={ext.id} name={`${ext.id}.ProfileActions`}>
                      <A room={room} />
                    </SlotBoundary>
                  );
                })}
                {EXTENSIONS.some((ext) => ext.ProfileActions && !INLINE_ACTIONS.has(ext.id)) && (
                  <div className={`vt-more${moreOpen ? " is-open" : ""}`}>
                    <button type="button" className="vt-btn vt-btn-outline vt-more-btn" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
                      More <span aria-hidden>▾</span>
                    </button>
                    {/* kept mounted (hidden) so plugin modals opened from the menu survive closing it */}
                    <div
                      className="vt-more-menu"
                      role="menu"
                      hidden={!moreOpen}
                      // picking an item closes the menu (so it doesn't float above a modal backdrop or cover the
                      // tab it switched to); a toggle for an inline popover (aria-expanded) and the popover itself keep it open
                      onClick={(e) => {
                        const item = (e.target as HTMLElement).closest?.("button, a");
                        if (item && !item.hasAttribute("aria-expanded") && !item.closest('[role="dialog"]')) setMoreOpen(false);
                      }}
                    >
                      {EXTENSIONS.filter((ext) => ext.ProfileActions && !INLINE_ACTIONS.has(ext.id)).map((ext) => {
                        const A = ext.ProfileActions!;
                        return (
                          <SlotBoundary key={ext.id} name={`${ext.id}.ProfileActions`}>
                            <A room={room} />
                          </SlotBoundary>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              {signInPrompt && (
                <p className="vt-signin-prompt">
                  Members vote rooms up into towers. <a href={loginHref}>Sign in to vote</a> — it only takes a moment.
                </p>
              )}
              <div className="vt-tower-meter">
                <div className="vt-tower-stack" aria-hidden>
                  {Array.from({ length: Math.min(tiles, 6) }, (_, i) => (
                    <i key={i} />
                  ))}
                </div>
                <span>
                  Tower: {tiles} tile{tiles === 1 ? "" : "s"} high · {toNext} more net vote{toNext === 1 ? "" : "s"} to grow
                </span>
              </div>
            </div>
            <div className="vt-hero-art">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={room.thumbUrl2x ?? room.artUrl} alt="" width={512} height={512} decoding="async" />
            </div>
          </section>

          <div className={`vt-tabs${moreTabs.length ? " has-more" : ""}`} role="tablist">
            {shownTabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
            {moreTabs.length > 0 && (
              <div className={`vt-tab-more${tabMoreOpen ? " is-open" : ""}`}>
                <button type="button" className="vt-tab-more-btn" aria-haspopup="menu" aria-expanded={tabMoreOpen} onClick={() => setTabMoreOpen((o) => !o)}>
                  More <span aria-hidden>{tabMoreOpen ? "▴" : "▾"}</span>
                </button>
                {tabMoreOpen && (
                  <div className="vt-tab-more-menu" role="menu">
                    {moreTabs.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setTab(t.id);
                          setTabMoreOpen(false);
                        }}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <section className="vt-tabpanel" role="tabpanel">
            {activeTab.Component ? (
              <SlotBoundary key={activeTab.id} name={`${activeTab.owner}.profileTabs.${activeTab.id}`}>
                <activeTab.Component room={room} />
              </SlotBoundary>
            ) : null}
            {!activeTab.Component && tab === "story" && (
              <div className="vt-story">
                <p className="vt-story-text">{p.story}</p>
                <dl className="vt-facts">
                  {p.audience && (
                    <div>
                      <dt>Who it&apos;s for</dt>
                      <dd>{p.audience}</dd>
                    </div>
                  )}
                  {p.problem && (
                    <div>
                      <dt>The problem</dt>
                      <dd>{p.problem}</dd>
                    </div>
                  )}
                  {p.price && (
                    <div>
                      <dt>Price</dt>
                      <dd>{p.price}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Based in</dt>
                    <dd>{place || p.country}</dd>
                  </div>
                  {p.website && (
                    <div>
                      <dt>Website</dt>
                      <dd>
                        <a href={p.website} target="_blank" rel="noopener noreferrer nofollow">
                          {p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
            {!activeTab.Component && tab === "work" &&
              (p.featuredWork.length ? (
                <ul className="vt-work">
                  {p.featuredWork.map((w, i) => (
                    <li key={i}>
                      {w.url ? (
                        <a href={w.url} target="_blank" rel="noopener noreferrer nofollow">
                          <strong>{w.title}</strong>
                          {w.description && <span>{w.description}</span>}
                          <em>↗</em>
                        </a>
                      ) : (
                        <div>
                          <strong>{w.title}</strong>
                          {w.description && <span>{w.description}</span>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="vt-empty">No featured work yet — {p.ownerName} is still unpacking.</p>
              ))}
            {!activeTab.Component && tab === "updates" &&
              (updates === null ? (
                <p className="vt-empty">Loading…</p>
              ) : updates.length ? (
                <ol className="vt-updates">
                  {updates.map((u, i) => (
                    <li key={i} className={`is-${u.kind}`}>
                      <time>{fmtDate(u.at)}</time>
                      <span>{u.text}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="vt-empty">No updates yet.</p>
              ))}
          </section>
          {/* C-9: explore one more room (brief p.4) */}
          <NextDoor room={room} />
        </div>
      </div>
    </div>
  );
}

function IconLink() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" />
      <path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
    </svg>
  );
}
function IconShare() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M7 8l5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}
