/**
 * F-1 LIVING CITY — client controller. The host mounts it once the map + blocks exist:
 *
 *   const life = mountLife(map, blocks, { rooms, tier, reducedMotion, viewport, chipRoot });
 *   SSE handler:            life.onEvent(evt)               (the host's ONE EventSource; never a second one)
 *   room view open / close: life.setInside(slug | null)     (anonymous presence beat, 15 s while inside)
 *   room.placed:            life.construct(slug) -> ms      (crane + scaffold + floor-by-floor + confetti)
 *   rooms changed:          life.update(rooms)   governor: life.setTier(t)   unmount: life.dispose()
 *   <CityTicker feed={life.feed} onPick={slug => …} />     (the HUD ticker, ./Ticker.tsx)
 *
 * Data: GET /api/feed (backfill: recent events, launches, who is inside), live world events, POST /api/life/presence.
 */
import type * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { PRESENCE_BEAT_MS, PRESENCE_EVENT, PRESENCE_TTL_MS, feedFromEvent, presenceItem, type FeedItem, type FeedPayload, type RoomRef } from "./feed";
import { mountLifeScene, type LifeBlocks, type LifeMap, type LifeScene, type Tier } from "./scene";

export type { FeedItem } from "./feed";
export type { Tier } from "./scene";

type WorldEventLike = { id: number; type: string; roomId: string | null; payload: Record<string, unknown>; createdAt: string };

/** the ticker's data: newest first, deduped by id; subscribe / getSnapshot for useSyncExternalStore */
export class FeedStore {
  private items: FeedItem[] = [];
  private subs = new Set<() => void>();
  subscribe = (cb: () => void) => {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  };
  getSnapshot = () => this.items;
  /** add / replace (front = newest). `front: false` replaces in place (no jump) */
  upsert(it: FeedItem, front = true) {
    const i = this.items.findIndex((x) => x.id === it.id);
    if (i >= 0 && !front) {
      const next = this.items.slice();
      next[i] = it;
      this.items = next;
    } else {
      this.items = [it, ...this.items.filter((x) => x.id !== it.id)].slice(0, 30);
    }
    this.emit();
  }
  remove(id: string) {
    if (!this.items.some((x) => x.id === id)) return;
    this.items = this.items.filter((x) => x.id !== id);
    this.emit();
  }
  /** backfill: merge under what is already there (live events win) */
  backfill(list: FeedItem[]) {
    const have = new Set(this.items.map((x) => x.id));
    const sorted = list.filter((x) => !have.has(x.id)).sort((a, b) => sortKey(b) - sortKey(a));
    this.items = [...this.items, ...sorted].slice(0, 30);
    this.emit();
  }
  private emit() {
    for (const cb of this.subs) cb();
  }
}
/** launches sort by how soon they start (an upcoming launch is news), everything else by time */
const sortKey = (x: FeedItem) => (x.launch ? Date.now() + 60_000 - Math.abs(Date.parse(x.launch.startsAt) - Date.now()) / 10 : Date.parse(x.at));

export type LifeOptions = {
  rooms: LiveRoom[];
  tier: Tier;
  reducedMotion: boolean;
  viewport: () => { width: number; height: number };
  chipRoot?: HTMLElement | null;
  /** layer root for the 3D part (map.layer("life")) */
  layer: THREE.Object3D;
};

export type LifeHandle = {
  feed: FeedStore;
  onEvent: (evt: WorldEventLike) => void;
  setInside: (slug: string | null) => void;
  construct: (slug: string) => number;
  update: (rooms: LiveRoom[]) => void;
  setTier: (t: Tier) => void;
  /** slug -> people inside (dev / e2e) */
  presence: () => Record<string, number>;
  scene: LifeScene;
  dispose: () => void;
};

function clientId(): string {
  try {
    const k = "vt_life_id";
    let v = sessionStorage.getItem(k);
    if (!v) {
      v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      sessionStorage.setItem(k, v);
    }
    return v;
  } catch {
    return "anon" + Math.random().toString(36).slice(2, 12);
  }
}

export function mountLife(map: LifeMap, blocks: LifeBlocks, opts: LifeOptions): LifeHandle {
  const scene = mountLifeScene(opts.layer, { map, blocks, tier: opts.tier, reducedMotion: opts.reducedMotion, viewport: opts.viewport, chipRoot: opts.chipRoot });
  const feed = new FeedStore();
  const me = clientId();
  let rooms = opts.rooms;
  let byId = new Map<string, RoomRef>(rooms.map((r) => [r.id, { slug: r.slug, name: r.profile.name }]));
  let bySlug = new Map(rooms.map((r) => [r.slug, r]));
  let disposed = false;

  /* ---------- presence table ---------- */
  const seats = new Map<string, { room: string | null; at: number }>();
  let base: Record<string, number> = {};
  let baseUntil = 0;
  let counts: Record<string, number> = {};
  const lastItemAt = new Map<string, number>();
  const recount = () => {
    const now = Date.now();
    const next: Record<string, number> = {};
    for (const [k, s] of seats) {
      if (now - s.at > PRESENCE_TTL_MS) seats.delete(k);
      else if (s.room && bySlug.has(s.room)) next[s.room] = (next[s.room] ?? 0) + 1;
    }
    // the backfill snapshot only bridges the first beat period; after that the live beats are the truth
    if (now < baseUntil) for (const [slug, n] of Object.entries(base)) if (n > 0 && bySlug.has(slug)) next[slug] = Math.max(next[slug] ?? 0, n);
    const changed = Object.keys(next).length !== Object.keys(counts).length || Object.keys(next).some((k) => next[k] !== counts[k]);
    if (!changed) return;
    const prev = counts;
    counts = next;
    scene.setPresence(counts);
    // ticker: "3 people in VITAL now" (jumps to the front when it grows, at most every 30 s per building)
    for (const slug of Object.keys(prev)) if (!next[slug]) feed.remove(`presence:${slug}`);
    for (const [slug, n] of Object.entries(next)) {
      const r = bySlug.get(slug);
      if (!r || n === prev[slug]) continue;
      const grew = n > (prev[slug] ?? 0);
      const front = grew && now - (lastItemAt.get(slug) ?? 0) > 30_000;
      if (front) lastItemAt.set(slug, now);
      feed.upsert(presenceItem(slug, r.profile.name, n), front);
    }
  };
  const pruneTimer = window.setInterval(recount, 10_000);

  /* ---------- my own beat (anonymous, only while inside a room view) ---------- */
  let inside: string | null = null;
  let beatTimer = 0;
  const send = (room: string | null, prev: string | null, beacon = false) => {
    const body = JSON.stringify({ clientId: me, room, prev });
    try {
      if (beacon && navigator.sendBeacon) navigator.sendBeacon("/api/life/presence", new Blob([body], { type: "application/json" }));
      else void fetch("/api/life/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    } catch {}
  };
  const setInside = (slug: string | null) => {
    if (slug === inside) return;
    const prev = inside;
    inside = slug;
    if (prev && base[prev]) base[prev]--;
    window.clearInterval(beatTimer);
    beatTimer = 0;
    send(slug, prev);
    if (slug) beatTimer = window.setInterval(() => !document.hidden && send(inside, inside), PRESENCE_BEAT_MS);
  };
  const onHide = () => inside && send(null, inside, true);
  window.addEventListener("pagehide", onHide);

  /* ---------- backfill ---------- */
  const backfill = async () => {
    try {
      const r = await fetch("/api/feed", { cache: "no-store" });
      if (!r.ok || disposed) return;
      const d = (await r.json()) as FeedPayload;
      base = d.presence ?? {};
      baseUntil = Date.now() + PRESENCE_BEAT_MS + 3000;
      // the snapshot may include me: my own seat is tracked live
      if (inside && base[inside]) base[inside]--;
      feed.backfill((d.items ?? []).filter((x) => x.kind !== "presence"));
      recount();
    } catch {}
  };
  const bfTimer = window.setTimeout(() => void backfill(), 1200);

  /* ---------- live events (from the host's one SSE stream) ---------- */
  const onEvent = (evt: WorldEventLike) => {
    if (disposed) return;
    if (evt.type === PRESENCE_EVENT) {
      const p = evt.payload ?? {};
      const id = typeof p.clientId === "string" ? p.clientId : null;
      if (!id) return;
      const room = typeof p.room === "string" ? p.room : null;
      const prev = typeof p.prev === "string" ? p.prev : null;
      const was = seats.get(id)?.room ?? null;
      seats.set(id, { room, at: Date.now() });
      // someone else just walked in: a trail runs from the plaza to the building
      if (room && room !== prev && room !== was && id !== me && bySlug.has(room)) scene.visitor(room);
      recount();
      return;
    }
    const it = feedFromEvent(evt, (rid) => (rid ? (byId.get(rid) ?? null) : null));
    if (it && (!it.slug || bySlug.has(it.slug) || evt.type === "room.placed")) feed.upsert(it);
  };

  return {
    feed,
    onEvent,
    setInside,
    construct: (slug) => scene.construct(slug),
    update(next) {
      rooms = next;
      byId = new Map(rooms.map((r) => [r.id, { slug: r.slug, name: r.profile.name }]));
      bySlug = new Map(rooms.map((r) => [r.slug, r]));
      scene.refresh();
    },
    setTier: (t) => scene.setTier(t),
    presence: () => ({ ...counts }),
    scene,
    dispose() {
      disposed = true;
      if (inside) send(null, inside, true);
      window.clearInterval(pruneTimer);
      window.clearInterval(beatTimer);
      window.clearTimeout(bfTimer);
      window.removeEventListener("pagehide", onHide);
      scene.dispose();
    },
  };
}
