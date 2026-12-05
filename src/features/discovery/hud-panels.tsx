"use client";
/**
 * Lane H HUD panels (search, new arrivals, saved + collections). Loaded on demand when a panel opens,
 * so none of this is in the world page's first-paint JS.
 */
import { useEffect, useMemo, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { LiveRoom } from "@/lib/rooms";
import { flyTo, setHighlight } from "./actions";
import { panelCss } from "./css-panel";
import { IconClose, IconLink, IconMap, IconPlus } from "./icons";
import { setSearch, useSearch } from "./search-state";
import { loginHref, panelStore, savedStore, useNow, useStore } from "./store";
import { createCollection, deleteCollection, loadSaved, toggleBookmark } from "./saved";
import { StyleTag } from "./styles";
import { ago, isNewArrival } from "./time";

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const isSmall = () => typeof window !== "undefined" && window.innerWidth < 640;

export default function HudPanel({ panel }: { panel: "search" | "new" | "saved" }) {
  return (
    <>
      <StyleTag id="panel" css={panelCss} />
      {panel === "search" ? <SearchPanel /> : panel === "new" ? <NewPanelLive /> : <SavedPanel />}
    </>
  );
}

function NewPanelLive() {
  const world = useWorld();
  const now = useNow();
  const rooms = useMemo(
    () => (now === null ? [] : world.rooms.filter((r) => isNewArrival(r, now)).sort((a, b) => Date.parse(b.placedAt ?? "") - Date.parse(a.placedAt ?? ""))),
    [world.rooms, now],
  );
  return <NewPanel rooms={rooms} now={now ?? 0} />;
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
  // bookmarks + collections are fetched the first time this panel opens
  useEffect(() => {
    void loadSaved();
  }, [world.viewer?.id]);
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
