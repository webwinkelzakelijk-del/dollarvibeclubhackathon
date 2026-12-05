"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { LiveRoom } from "@/lib/rooms";
import { flyTo, goRandom, setHighlight, startTour } from "./actions";
import { IconBookmark, IconClose, IconDice, IconLink, IconMap, IconPlus, IconSearch, IconSpark, IconTour } from "./icons";
import { ago, isNewArrival } from "./match";
import {
  createCollection,
  deleteCollection,
  loadSaved,
  loginHref,
  markVisited,
  panelStore,
  prefetchTour,
  savedStore,
  toggleBookmark,
  useNow,
  tourStore,
  useStore,
  type Panel,
} from "./store";
import { DiscoveryStyles } from "./styles";

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const isSmall = () => typeof window !== "undefined" && window.innerWidth < 640;

export function DiscoveryHud() {
  const world = useWorld();
  const panel = useStore(panelStore);
  const tour = useStore(tourStore);
  const saved = useStore(savedStore);
  const now = useNow();
  const [rollKey, setRollKey] = useState(0);
  const [shared, setShared] = useState<string[] | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // remember visited rooms (for the dice)
  useEffect(() => {
    if (world.enteredSlug) markVisited(world.enteredSlug);
  }, [world.enteredSlug]);

  // bookmarks/collections for signed-in viewers
  useEffect(() => {
    void loadSaved(true);
  }, [world.viewer?.id]);

  // warm the tour script in the background (lets a Claude-written script land before anyone clicks)
  useEffect(() => {
    const t = setTimeout(() => void prefetchTour().catch(() => {}), 2500);
    return () => clearTimeout(t);
  }, []);

  // ?highlight=slug1,slug2 (from a shared collection's "Open on the map")
  const roomsReady = world.rooms.length > 0;
  useEffect(() => {
    if (!roomsReady) return;
    const raw = new URLSearchParams(window.location.search).get("highlight");
    if (!raw) return;
    const slugs = raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => world.roomBySlug(s));
    if (!slugs.length) return;
    // one-off sync from the URL once rooms are known
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShared(slugs);
    setHighlight(world, "shared", slugs);
    const first = world.roomBySlug(slugs[0]);
    if (first && slugs.length === 1) flyTo(world, first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomsReady]);

  // close panels on outside tap / Escape
  useEffect(() => {
    if (!panel) return;
    const down = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) panelStore.set(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && panelStore.set(null);
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [panel]);

  const newRooms = useMemo(
    () => (now === null ? [] : world.rooms.filter((r) => isNewArrival(r, now)).sort((a, b) => Date.parse(b.placedAt ?? "") - Date.parse(a.placedAt ?? ""))),
    [world.rooms, now],
  );

  const toggle = (p: Panel) => panelStore.set((cur) => (cur === p ? null : p));
  const touring = tour.status !== "idle";

  const clearShared = () => {
    setShared(null);
    setHighlight(world, "shared", null);
    const url = new URL(window.location.href);
    url.searchParams.delete("highlight");
    window.history.replaceState(null, "", url.toString());
  };

  const iconButtons = (where: "top" | "bottom") => (
    <span className={`vtd-icons vtd-icons-${where}`}>
        <button
          type="button"
          className="vtd-btn icon"
          title="Visit a random business"
          aria-label="Visit a random business"
          onClick={() => {
            setRollKey((k) => k + 1);
            panelStore.set(null);
            const r = goRandom(world);
            if (r) world.toast(`Visiting ${r.profile.name}`, { tone: "info", durationMs: 2200 });
          }}
        >
          <span key={rollKey} className={rollKey ? "vtd-roll" : undefined} style={{ display: "inline-flex" }}>
            <IconDice />
          </span>
        </button>
        <button type="button" className="vtd-btn icon" title="New arrivals" aria-label="New arrivals" aria-expanded={panel === "new"} onClick={() => toggle("new")}>
          <IconSpark />
          {newRooms.length > 0 && <span className="vtd-badge">{newRooms.length}</span>}
        </button>
        <button type="button" className="vtd-btn icon" title="Saved rooms & collections" aria-label="Saved" aria-expanded={panel === "saved"} onClick={() => toggle("saved")}>
          <IconBookmark filled={saved.bookmarks.length > 0} />
        </button>
    </span>
  );

  return (
    <div className="vtd vtd-hud" ref={rootRef} data-vt-ui>
      <DiscoveryStyles />
      <div className="vtd-bar vtd-bar-top">
        <SearchBox onFocus={() => panelStore.set("search")} />
        {iconButtons("top")}
      </div>
      <div className="vtd-bar">
        <button
          type="button"
          className="vtd-btn primary"
          disabled={touring}
          aria-pressed={touring}
          onClick={() => {
            panelStore.set(null);
            void startTour(world);
          }}
        >
          <IconTour size={18} />
          {tour.status === "loading" ? "Preparing tour…" : touring ? "Tour in progress" : "Guided tour"}
        </button>
        {iconButtons("bottom")}
        {shared && (
          <span className="vtd-chipbar">
            <IconMap size={16} />
            <span>
              {shared.length} room{shared.length === 1 ? "" : "s"} highlighted
            </span>
            <button type="button" className="vtd-btn sm ghost icon" aria-label="Clear highlight" onClick={clearShared}>
              <IconClose size={14} />
            </button>
          </span>
        )}
      </div>
      {panel === "search" && <SearchPanel />}
      {panel === "new" && <NewPanel rooms={newRooms} now={now ?? 0} />}
      {panel === "saved" && <SavedPanel />}
    </div>
  );
}

/* ----------------------------------- search ----------------------------------- */

const searchState = { q: "", cat: null as string | null, country: null as string | null };
const listeners = new Set<() => void>();
function setSearch(patch: Partial<typeof searchState>) {
  Object.assign(searchState, patch);
  for (const l of listeners) l();
}
function useSearch() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return searchState;
}

function SearchBox({ onFocus }: { onFocus: () => void }) {
  const s = useSearch();
  return (
    <label className="vtd-search">
      <IconSearch size={18} />
      <input
        className="vtd-input"
        type="search"
        enterKeyHint="search"
        placeholder="Search skill, industry, country"
        aria-label="Search rooms by name, skill, industry or country"
        value={s.q}
        onFocus={onFocus}
        onChange={(e) => {
          setSearch({ q: e.target.value });
          panelStore.set("search");
        }}
      />
    </label>
  );
}

function matches(r: LiveRoom, terms: string[]): number {
  const p = r.profile;
  const name = fold(p.name);
  const hay = fold([p.name, p.tagline, p.category, p.country, p.region ?? "", p.ownerName, p.headline ?? "", p.story, p.audience ?? ""].join(" "));
  let score = 0;
  for (const t of terms) {
    if (!hay.includes(t)) return 0;
    if (name.startsWith(t)) score += 6;
    else if (name.includes(t)) score += 4;
    else if (fold(p.category).includes(t)) score += 3;
    else if (fold(p.country).includes(t) || fold(p.region ?? "").includes(t)) score += 2.5;
    else if (fold(p.tagline).includes(t)) score += 2;
    else score += 1;
  }
  return score;
}

function SearchPanel() {
  const world = useWorld();
  const s = useSearch();
  const terms = fold(s.q).split(/\s+/).filter(Boolean);
  const filtered = s.cat || s.country || terms.length > 0;

  const facets = useMemo(() => {
    const cats = new Map<string, number>();
    const countries = new Map<string, number>();
    for (const r of world.rooms) {
      cats.set(r.profile.category, (cats.get(r.profile.category) ?? 0) + 1);
      countries.set(r.profile.country, (countries.get(r.profile.country) ?? 0) + 1);
    }
    const sort = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return { cats: sort(cats), countries: sort(countries) };
  }, [world.rooms]);

  const results = useMemo(() => {
    return world.rooms
      .filter((r) => (!s.cat || r.profile.category === s.cat) && (!s.country || r.profile.country === s.country))
      .map((r) => ({ r, sc: terms.length ? matches(r, terms) : 1 }))
      .filter((x) => x.sc > 0)
      .sort((a, b) => b.sc - a.sc || a.r.profile.name.localeCompare(b.r.profile.name))
      .map((x) => x.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world.rooms, s.q, s.cat, s.country]);

  // live highlight of the results on the map
  const key = filtered ? results.map((r) => r.slug).join(",") : "";
  useEffect(() => {
    const t = setTimeout(() => setHighlight(world, "search", key ? key.split(",") : null), 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => setHighlight(world, "search", null), [world]);

  const go = (r: LiveRoom) => {
    setHighlight(world, "search", [r.slug]);
    flyTo(world, r);
    if (isSmall()) panelStore.set(null);
  };

  const byCountry = useMemo(() => {
    const m = new Map<string, LiveRoom[]>();
    for (const r of world.rooms) (m.get(r.profile.country) ?? m.set(r.profile.country, []).get(r.profile.country)!).push(r);
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [world.rooms]);

  return (
    <div className="vtd-panel" role="dialog" aria-label="Search rooms">
      <div className="vtd-sec">
        <h3>Skill or industry</h3>
        <div className="vtd-chips">
          {facets.cats.map(([c, n]) => (
            <button key={c} type="button" className="vtd-chip" aria-pressed={s.cat === c} onClick={() => setSearch({ cat: s.cat === c ? null : c })}>
              {c}
              <small>{n}</small>
            </button>
          ))}
        </div>
        <h3 style={{ marginTop: 12 }}>Country</h3>
        <div className="vtd-chips">
          {facets.countries.map(([c, n]) => (
            <button key={c} type="button" className="vtd-chip" aria-pressed={s.country === c} onClick={() => setSearch({ country: s.country === c ? null : c })}>
              {c}
              <small>{n}</small>
            </button>
          ))}
        </div>
      </div>
      {filtered ? (
        <div>
          <div className="vtd-sec" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 6, borderBottom: 0 }}>
            <h3>
              {results.length} room{results.length === 1 ? "" : "s"}
            </h3>
            <button type="button" className="vtd-btn sm ghost" onClick={() => setSearch({ q: "", cat: null, country: null })}>
              Clear
            </button>
          </div>
          {results.length === 0 ? (
            <p className="vtd-empty">Nobody matches that yet. Try a broader word, like &ldquo;design&rdquo; or a country.</p>
          ) : (
            results.map((r) => <RoomRow key={r.slug} room={r} onClick={() => go(r)} />)
          )}
        </div>
      ) : (
        <div>
          <div className="vtd-sec" style={{ paddingBottom: 4, borderBottom: 0 }}>
            <h3>Browse by country</h3>
          </div>
          {byCountry.map(([country, list]) => (
            <div key={country}>
              <button type="button" className="vtd-row" style={{ minHeight: 36, paddingTop: 10, paddingBottom: 2 }} onClick={() => setSearch({ country })}>
                <span className="m">
                  <span className="t" style={{ fontSize: 13 }}>
                    {country} <span style={{ opacity: 0.6, fontWeight: 500 }}>· {list.length}</span>
                  </span>
                </span>
              </button>
              {list.map((r) => (
                <RoomRow key={r.slug} room={r} onClick={() => go(r)} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RoomRow({ room, onClick, extra, sub }: { room: LiveRoom; onClick: () => void; extra?: React.ReactNode; sub?: string }) {
  const p = room.profile;
  return (
    <button type="button" className="vtd-row" onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="vtd-thumb" src={room.artUrl} alt="" loading="lazy" />
      <span className="m">
        <span className="t">{p.name}</span>
        <span className="s">{sub ?? `${p.category} · ${[p.region, p.country].filter(Boolean).join(", ")}`}</span>
      </span>
      {extra}
    </button>
  );
}

/* --------------------------------- new arrivals -------------------------------- */

function NewPanel({ rooms, now }: { rooms: LiveRoom[]; now: number }) {
  const world = useWorld();
  return (
    <div className="vtd-panel" role="dialog" aria-label="New arrivals">
      <div className="vtd-sec" style={{ borderBottom: 0, paddingBottom: 4 }}>
        <h3>New arrivals · last 7 days</h3>
      </div>
      {rooms.length === 0 ? (
        <p className="vtd-empty">
          No new rooms this week. The next one could be yours: <a href="/dashboard">open a room</a>.
        </p>
      ) : (
        rooms.map((r) => (
          <RoomRow
            key={r.slug}
            room={r}
            sub={`${r.profile.category} · moved in ${ago(r.placedAt, now)}`}
            extra={<span className="vtd-tag">NEW</span>}
            onClick={() => {
              setHighlight(world, "new", [r.slug]);
              flyTo(world, r);
              if (isSmall()) panelStore.set(null);
            }}
          />
        ))
      )}
    </div>
  );
}

/* ------------------------------------ saved ----------------------------------- */

function SavedPanel() {
  const world = useWorld();
  const saved = useStore(savedStore);
  const [name, setName] = useState("");
  const [withBookmarks, setWithBookmarks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!world.viewer)
    return (
      <div className="vtd-panel" role="dialog" aria-label="Saved">
        <p className="vtd-empty">
          Bookmark rooms you love and bundle them into public collections to share.
          <br />
          <a href={loginHref()}>Sign in</a> to start saving.
        </p>
      </div>
    );

  const bookmarks = saved.bookmarks.map((s) => world.roomBySlug(s)).filter((r): r is LiveRoom => Boolean(r));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const c = await createCollection(name.trim(), withBookmarks ? saved.bookmarks : []);
      setName("");
      world.toast(`Collection "${c.name}" created`, { tone: "success" });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Couldn't create it");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (id: string) => {
    const url = `${window.location.origin}/c/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      world.toast("Link copied", { tone: "success" });
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  return (
    <div className="vtd-panel" role="dialog" aria-label="Saved rooms and collections">
      <div className="vtd-sec" style={{ borderBottom: 0, paddingBottom: 4 }}>
        <h3>Bookmarks</h3>
      </div>
      {bookmarks.length === 0 ? (
        <p className="vtd-empty" style={{ paddingTop: 6 }}>
          Nothing saved yet. Open a room&apos;s profile and tap <b>Bookmark</b>.
        </p>
      ) : (
        bookmarks.map((r) => (
          <RoomRow
            key={r.slug}
            room={r}
            onClick={() => flyTo(world, r)}
            extra={
              <span
                role="button"
                tabIndex={0}
                className="vtd-btn sm ghost icon"
                aria-label={`Remove ${r.profile.name} from bookmarks`}
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleBookmark(r.slug);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    void toggleBookmark(r.slug);
                  }
                }}
              >
                <IconClose size={14} />
              </span>
            }
          />
        ))
      )}
      <div className="vtd-sec" style={{ borderTop: "1px solid rgba(244,241,233,.08)" }}>
        <h3>Collections</h3>
        {saved.collections.length === 0 && <p style={{ fontSize: 13, opacity: 0.7, margin: "8px 0 0" }}>Group rooms into a public list, like &ldquo;Belgian builders&rdquo;, and share the link.</p>}
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          {saved.collections.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <a href={`/c/${c.id}`} className="vtd-link" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14 }}>
                {c.name} <span style={{ opacity: 0.6, fontWeight: 500, color: "#F4F1E9" }}>· {c.slugs.length}</span>
              </a>
              <button type="button" className="vtd-btn sm ghost icon" title="Show on the map" aria-label={`Show ${c.name} on the map`} onClick={() => setHighlight(world, "collection", c.slugs.length ? c.slugs : null)}>
                <IconMap size={15} />
              </button>
              <button type="button" className="vtd-btn sm ghost icon" title="Copy share link" aria-label={`Copy link to ${c.name}`} onClick={() => void copy(c.id)}>
                <IconLink size={15} />
              </button>
              <button
                type="button"
                className="vtd-btn sm ghost icon"
                title="Delete collection"
                aria-label={`Delete ${c.name}`}
                onClick={() => {
                  if (window.confirm(`Delete "${c.name}"?`)) void deleteCollection(c.id);
                }}
              >
                <IconClose size={14} />
              </button>
            </div>
          ))}
        </div>
        <form onSubmit={create} style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="vtd-input" style={{ paddingLeft: 14, height: 38, fontSize: 14 }} placeholder="New collection name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} aria-label="New collection name" />
            <button type="submit" className="vtd-btn primary sm" style={{ height: 38 }} disabled={busy || !name.trim()}>
              <IconPlus size={15} /> Create
            </button>
          </div>
          {saved.bookmarks.length > 0 && (
            <label style={{ fontSize: 12.5, opacity: 0.85, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={withBookmarks} onChange={(e) => setWithBookmarks(e.target.checked)} /> Start with my {saved.bookmarks.length} bookmark{saved.bookmarks.length === 1 ? "" : "s"}
            </label>
          )}
          {err && <p style={{ color: "#F2C06B", fontSize: 12.5, margin: 0 }}>{err}</p>}
        </form>
      </div>
    </div>
  );
}
