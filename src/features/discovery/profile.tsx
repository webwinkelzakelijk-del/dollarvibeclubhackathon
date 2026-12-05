"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { flyTo, setHighlight } from "./actions";
import { IconBookmark, IconCollection, IconHandshake, IconPlus, IconWalk } from "./icons";
import { ensureMatches, loginHref, matchesStore, savedStore, useStore } from "./store";
import { createCollection, loadSaved, setInCollection, toggleBookmark } from "./saved";
import { coreCss } from "./css-core";
import { panelCss } from "./css-panel";
import { profileCss } from "./css-profile";
import { StyleTag } from "./styles";

/** Profile tab "Neighbours you should meet". */
export function NeighboursTab({ room }: RoomProps) {
  const world = useWorld();
  const worldKey = useMemo(() => world.rooms.map((r) => `${r.slug}:${r.versionId}:${r.x},${r.y}`).sort().join("|"), [world.rooms]);
  useEffect(() => ensureMatches(worldKey), [worldKey]);
  const data = useStore(matchesStore);
  const list = data?.matches[room.slug] ?? null;

  const walk = (slug: string) => {
    const target = world.roomBySlug(slug);
    if (!target) return;
    world.closeProfile();
    setHighlight(world, "walk", [room.slug, slug]);
    flyTo(world, target);
    window.setTimeout(() => {
      world.enterRoom(slug);
      window.setTimeout(() => setHighlight(world, "walk", null), 2500);
    }, 700);
  };

  return (
    <div className="vtd" style={{ display: "grid", gap: 14 }}>
      <StyleTag id="core" css={coreCss} />
      <StyleTag id="profile" css={profileCss} />
      <StyleTag id="panel" css={panelCss} />
      <div>
        <div style={{ fontSize: 20, fontWeight: 750, lineHeight: 1.2 }}>Neighbours you should meet</div>
        <div style={{ fontSize: 13.5, opacity: 0.72, marginTop: 4 }}>
          Recommended connections for {room.profile.name}, based on what each business offers, who it serves and what it needs.{" "}
          {data?.source === "claude" || data?.source === "mixed" ? "Introductions written by Claude." : "Follow the lit walkways on the map."}
        </div>
      </div>
      {list === null ? (
        <div className="vtd-nb" aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className="vtd-nb-card" style={{ height: 120, opacity: 0.4 }} />
          ))}
        </div>
      ) : list.length === 0 ? (
        <p style={{ opacity: 0.75 }}>Once more rooms open nearby, we&apos;ll introduce {room.profile.name} to them here.</p>
      ) : (
        <div className="vtd-nb">
          {list.map((m) => {
            const r = world.roomBySlug(m.slug);
            if (!r) return null;
            const p = r.profile;
            return (
              <article key={m.slug} className="vtd-nb-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.artUrl} alt={`${p.name}'s room`} loading="lazy" />
                <div style={{ minWidth: 0 }}>
                  <h4>{p.name}</h4>
                  <div className="c">
                    {p.category} · {[p.region, p.country].filter(Boolean).join(", ")}
                  </div>
                  <p>
                    <span className="why">Why you two should meet</span>
                    <br />
                    {m.intro}
                  </p>
                  {m.reasons.length > 0 && (
                    <div className="vtd-reasons">
                      {m.reasons.slice(0, 3).map((x) => (
                        <span key={x}>{x}</span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="vtd-btn sm primary" onClick={() => walk(m.slug)}>
                      <IconWalk size={16} /> Walk there
                    </button>
                    <button type="button" className="vtd-btn sm ghost" style={{ color: "inherit" }} onClick={() => world.openProfile(m.slug)}>
                      View profile
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Profile action row: Introduce me · Bookmark · Collect. */
export function DiscoveryActions({ room }: RoomProps) {
  const world = useWorld();
  const saved = useStore(savedStore);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const marked = saved.bookmarks.includes(room.slug);

  useEffect(() => {
    if (!saved.loaded) void loadSaved();
  }, [saved.loaded]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", down);
    return () => window.removeEventListener("pointerdown", down);
  }, [open]);

  const introduce = () => {
    // The host keys its profile panel by slug, so re-opening the same profile doesn't switch tabs: click the tab instead.
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((b) => b.textContent?.trim() === "Neighbours");
    if (world.profileSlug === room.slug && tab) {
      tab.click();
      tab.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else world.openProfile(room.slug, "neighbours");
  };

  const needLogin = (what: string) => {
    world.toast(`Sign in to ${what}.`, { tone: "info" });
    window.setTimeout(() => (window.location.href = loginHref()), 900);
  };

  return (
    <div className="vtd" ref={ref} style={{ display: "contents" }}>
      <StyleTag id="core" css={coreCss} />
      <StyleTag id="profile" css={profileCss} />
      <StyleTag id="panel" css={panelCss} />
      <button type="button" className="vtd-btn" onClick={() => introduce()} title="Neighbours this business should meet">
        <IconHandshake size={18} /> Introduce me
      </button>
      <button
        type="button"
        className="vtd-btn"
        aria-pressed={marked}
        onClick={async () => {
          if (!world.viewer) return needLogin("bookmark rooms");
          try {
            const on = await toggleBookmark(room.slug);
            world.toast(on ? `Saved ${room.profile.name}` : `Removed ${room.profile.name} from bookmarks`, { tone: on ? "success" : "info" });
          } catch {
            world.toast("Couldn't save that, try again.", { tone: "info" });
          }
        }}
      >
        <IconBookmark size={18} filled={marked} /> {marked ? "Saved" : "Bookmark"}
      </button>
      <span style={{ position: "relative", display: "inline-flex" }}>
        <button
          type="button"
          className="vtd-btn"
          aria-expanded={open}
          onClick={() => {
            if (!world.viewer) return needLogin("make collections");
            setOpen((o) => !o);
          }}
        >
          <IconCollection size={18} /> Add to collection
        </button>
        {open && <CollectPopover slug={room.slug} name={room.profile.name} />}
      </span>
    </div>
  );
}

function CollectPopover({ slug, name }: { slug: string; name: string }) {
  const world = useWorld();
  const saved = useStore(savedStore);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="vtd-panel vtd-pop" role="dialog" aria-label="Add to collection" data-vt-ui>
      <div className="vtd-sec">
        <h3>Add {name} to</h3>
        <div style={{ display: "grid", gap: 2, marginTop: 6 }}>
          {saved.collections.length === 0 && <span style={{ fontSize: 13, opacity: 0.7 }}>No collections yet.</span>}
          {saved.collections.map((c) => {
            const inIt = c.slugs.includes(slug);
            return (
              <label key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 34, fontSize: 14, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={inIt}
                  onChange={async (e) => {
                    try {
                      await setInCollection(c.id, slug, e.target.checked);
                    } catch {
                      world.toast("Couldn't update the collection.", { tone: "info" });
                    }
                  }}
                />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                <a href={`/c/${c.id}`} className="vtd-link" style={{ fontSize: 12 }}>
                  open
                </a>
              </label>
            );
          })}
        </div>
      </div>
      <form
        className="vtd-sec"
        style={{ display: "flex", gap: 6 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          setBusy(true);
          try {
            const c = await createCollection(title.trim(), [slug]);
            setTitle("");
            world.toast(`Added to "${c.name}"`, { tone: "success" });
          } catch (err) {
            world.toast(err instanceof Error ? err.message : "Couldn't create it", { tone: "info" });
          } finally {
            setBusy(false);
          }
        }}
      >
        <input className="vtd-input" style={{ paddingLeft: 12, height: 36, fontSize: 13.5 }} placeholder="New collection" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New collection name" />
        <button type="submit" className="vtd-btn sm primary" style={{ height: 36 }} disabled={busy || !title.trim()}>
          <IconPlus size={14} />
        </button>
      </form>
    </div>
  );
}
