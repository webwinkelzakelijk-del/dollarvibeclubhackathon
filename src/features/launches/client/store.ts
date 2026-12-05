"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";
const none = () => undefined;
import type { WorldApi } from "@/extensions/types";
import type { WorldEvent } from "@/lib/events";
import { PREVIEW_FIREWORKS_MS, type Inbox, type LaunchDTO, type RoomLaunchInfo, type WorldLaunches } from "../types";
import type { SponsorsPayload } from "../sponsor-types";

/**
 * One tiny client store shared by every Lane G slot (TileOverlay, SkyLayer, Hud, profile tabs).
 * - Data comes from /api/launches/*; live changes arrive through the host's single SSE (onWorldEvent).
 * - Time is always computed client-side from timestamps (server clock skew corrected), no server timers.
 */

/* ------------------------------------------------------------------ fetch */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; issues?: { message?: string; path?: unknown[] }[] };
  if (!res.ok) {
    const issue = data.issues?.[0];
    throw new ApiError(res.status, issue ? `${(issue.path ?? []).join(".")}: ${issue.message}` : (data.error ?? `Request failed (${res.status})`));
  }
  return data;
}

export function loginHref(): string {
  if (typeof window === "undefined") return "/login";
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/* ------------------------------------------------------------------ clock */

let skewMs = 0;
function noteServerNow(iso: string | undefined) {
  if (!iso) return;
  const s = Date.parse(iso);
  if (!Number.isNaN(s)) skewMs = s - Date.now();
}
export function nowMs(): number {
  return Date.now() + skewMs;
}

type Tick = { value: number; listeners: Set<() => void>; timer: ReturnType<typeof setTimeout> | null };
const ticks = new Map<number, Tick>();

function tickFor(step: number): Tick {
  let t = ticks.get(step);
  if (!t) {
    t = { value: Math.floor(nowMs() / step) * step, listeners: new Set(), timer: null };
    ticks.set(step, t);
  }
  return t;
}

function schedule(step: number) {
  const t = tickFor(step);
  if (t.timer || !t.listeners.size) return;
  const delay = step - (nowMs() % step) + 5;
  t.timer = setTimeout(() => {
    t.timer = null;
    t.value = Math.floor(nowMs() / step) * step;
    t.listeners.forEach((l) => l());
    schedule(step);
  }, delay);
}

/** Current (skew-corrected) time, re-rendering every `step` ms aligned to wall-clock boundaries. One timer per step. */
const subscribers = new Map<number, (cb: () => void) => () => void>();
const snapshots = new Map<number, () => number>();
function subscribeTick(step: number) {
  let s = subscribers.get(step);
  if (!s) {
    s = (cb) => {
      const t = tickFor(step);
      t.listeners.add(cb);
      t.value = Math.floor(nowMs() / step) * step;
      schedule(step);
      return () => {
        t.listeners.delete(cb);
        if (!t.listeners.size && t.timer) {
          clearTimeout(t.timer);
          t.timer = null;
        }
      };
    };
    subscribers.set(step, s);
    snapshots.set(step, () => tickFor(step).value);
  }
  return s;
}
const zero = () => 0;

export function useNow(step = 1000): number {
  // Register the step first: before, the first component using a new step got the `zero` getter and
  // showed "in 20792d" (time since 1970) until the first tick, up to `step` ms later.
  const subscribe = subscribeTick(step);
  // Launch data is fetched client-side, so nothing time-based renders during SSR; hydration uses 0, then the live tick.
  return useSyncExternalStore(subscribe, snapshots.get(step) ?? zero, zero);
}

/* ------------------------------------------------------------ tiny stores */

function createStore<T>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next: T | ((s: T) => T)) => {
      state = typeof next === "function" ? (next as (s: T) => T)(state) : next;
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

function debounce(fn: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn();
    }, ms);
  };
}

/* ---------------------------------------------------------- world launches */

const worldStore = createStore<{ loaded: boolean; launches: LaunchDTO[] }>({ loaded: false, launches: [] });
let worldInflight: Promise<void> | null = null;

export function refreshWorld(): Promise<void> {
  worldInflight ??= api<WorldLaunches>("/api/launches")
    .then((d) => {
      noteServerNow(d.now);
      worldStore.set({ loaded: true, launches: d.launches });
    })
    .catch(() => worldStore.set((s) => ({ ...s, loaded: true })))
    .finally(() => {
      worldInflight = null;
    });
  return worldInflight;
}
const refreshWorldSoon = debounce(() => void refreshWorld(), 250);

export function useWorldLaunches(): { loaded: boolean; launches: LaunchDTO[] } {
  const s = useSyncExternalStore(worldStore.subscribe, worldStore.get, worldStore.get);
  useEffect(() => {
    if (!worldStore.get().loaded && !worldInflight) void refreshWorld();
  }, []);
  return s;
}

export function patchLaunch(id: string, patch: Partial<LaunchDTO>) {
  worldStore.set((s) => ({ ...s, launches: s.launches.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  roomStore.set((m) => {
    let changed = false;
    const next = new Map(m);
    for (const [slug, info] of m) {
      if (info.launches.some((l) => l.id === id)) {
        changed = true;
        next.set(slug, { ...info, launches: info.launches.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
      }
    }
    return changed ? next : m;
  });
}

/** The launch a room's badge is about: the live one, else the next upcoming one. */
export function activeLaunchFor(launches: LaunchDTO[], roomId: string, now: number): LaunchDTO | null {
  let best: LaunchDTO | null = null;
  for (const l of launches) {
    if (l.roomId !== roomId || l.cancelled) continue;
    const s = Date.parse(l.startsAt);
    const e = s + l.durationMinutes * 60_000;
    if (now >= e) continue;
    if (!best || s < Date.parse(best.startsAt)) best = l;
  }
  return best;
}

/* -------------------------------------------------------------- room info */

const roomStore = createStore<Map<string, RoomLaunchInfo>>(new Map());
const roomInflight = new Map<string, Promise<void>>();
const roomErrors = createStore<Map<string, string>>(new Map());

export function refreshRoom(slug: string): Promise<void> {
  let p = roomInflight.get(slug);
  if (!p) {
    p = api<RoomLaunchInfo>(`/api/launches/rooms/${encodeURIComponent(slug)}`)
      .then((d) => {
        noteServerNow(d.now);
        roomStore.set((m) => new Map(m).set(slug, d));
      })
      .catch((e: Error) => roomErrors.set((m) => new Map(m).set(slug, e.message)))
      .finally(() => roomInflight.delete(slug));
    roomInflight.set(slug, p);
  }
  return p;
}

export function setRoomInfo(slug: string, fn: (r: RoomLaunchInfo) => RoomLaunchInfo) {
  roomStore.set((m) => {
    const cur = m.get(slug);
    return cur ? new Map(m).set(slug, fn(cur)) : m;
  });
}

export function useRoomInfo(slug: string): { info: RoomLaunchInfo | undefined; error: string | undefined } {
  const getInfo = useCallback(() => roomStore.get().get(slug), [slug]);
  const getError = useCallback(() => roomErrors.get().get(slug), [slug]);
  const info = useSyncExternalStore(roomStore.subscribe, getInfo, none);
  const error = useSyncExternalStore(roomErrors.subscribe, getError, none);
  useEffect(() => {
    void refreshRoom(slug);
  }, [slug]);
  return { info, error };
}

/* ------------------------------------------------------------------ inbox */

type InboxState = { loaded: boolean; signedIn: boolean; inbox: Inbox | null };
const inboxStore = createStore<InboxState>({ loaded: false, signedIn: false, inbox: null });
let inboxInflight: Promise<void> | null = null;

export function refreshInbox(): Promise<void> {
  inboxInflight ??= api<({ signedIn: false } | ({ signedIn: true } & Inbox))>("/api/launches/inbox")
    .then((d) => {
      if (d.signedIn) {
        noteServerNow(d.now);
        inboxStore.set({ loaded: true, signedIn: true, inbox: d });
      } else inboxStore.set({ loaded: true, signedIn: false, inbox: null });
    })
    .catch(() => inboxStore.set((s) => ({ ...s, loaded: true })))
    .finally(() => {
      inboxInflight = null;
    });
  return inboxInflight;
}
const refreshInboxSoon = debounce(() => void refreshInbox(), 400);

/**
 * The bell's data. `defer` (the badge) waits until the browser is idle so it never competes with
 * first paint; opening the panel fetches immediately.
 */
export function useInbox(viewerId: string | null, opts?: { defer?: boolean }): InboxState {
  const s = useSyncExternalStore(inboxStore.subscribe, inboxStore.get, inboxStore.get);
  const defer = !!opts?.defer;
  useEffect(() => {
    if (!viewerId) return;
    if (!defer) {
      void refreshInbox();
      return;
    }
    if (inboxStore.get().loaded) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => void refreshInbox(), { timeout: 5000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(() => void refreshInbox(), 3000);
    return () => clearTimeout(t);
  }, [viewerId, defer]);
  return s;
}

export async function markInboxSeen(): Promise<void> {
  inboxStore.set((s) => (s.inbox ? { ...s, inbox: { ...s.inbox, unread: 0, lastSeenAt: new Date(nowMs()).toISOString() } } : s));
  await api("/api/launches/inbox", { method: "POST" }).catch(() => {});
}

export function followingSlugs(): string[] {
  return inboxStore.get().inbox?.following ?? [];
}

export function noteFollowChange(slug: string, following: boolean) {
  inboxStore.set((s) => {
    if (!s.inbox) return s;
    const set = new Set(s.inbox.following);
    if (following) set.add(slug);
    else set.delete(slug);
    return { ...s, inbox: { ...s.inbox, following: [...set] } };
  });
  refreshInboxSoon();
}

/* ---------------------------------------------------- fireworks previews */

export type Preview = { key: number; slug: string | null; until: number };
const previewStore = createStore<Preview[]>([]);

export function startPreview(slug: string | null, durationMs = PREVIEW_FIREWORKS_MS) {
  const p: Preview = { key: Math.random(), slug, until: nowMs() + durationMs };
  previewStore.set((list) => [...list.filter((x) => x.until > nowMs() && x.slug !== slug), p]);
  setTimeout(() => previewStore.set((list) => list.filter((x) => x.key !== p.key)), durationMs + 50);
}

export function usePreviews(): Preview[] {
  return useSyncExternalStore(previewStore.subscribe, previewStore.get, previewStore.get);
}

/* ------------------------------------------------------ world event wiring */

let attached: { count: number; off: (() => void) | null; world: WorldApi | null } = { count: 0, off: null, world: null };

function handleEvent(e: WorldEvent) {
  if (!e.type.startsWith("launch.") && !e.type.startsWith("room.")) return;
  const p = e.payload as Record<string, unknown>;
  const slug = typeof p.slug === "string" ? p.slug : undefined;
  const cachedSlug = (() => {
    if (slug) return slug;
    for (const [s, info] of roomStore.get()) if (info.room.id === e.roomId) return s;
    return undefined;
  })();
  const world = attached.world;
  switch (e.type) {
    case "launch.scheduled":
    case "launch.updated":
    case "launch.cancelled":
      refreshWorldSoon();
      if (cachedSlug && roomStore.get().has(cachedSlug)) void refreshRoom(cachedSlug);
      refreshInboxSoon();
      if (e.type === "launch.scheduled" && slug && followingSlugs().includes(slug) && world) {
        const name = world.roomBySlug(slug)?.profile.name ?? slug;
        world.toast(`${name} announced a launch event: ${String(p.title ?? "")}`, { tone: "celebrate" });
      }
      break;
    case "launch.rsvp":
      if (typeof p.launchId === "string" && typeof p.rsvpCount === "number") patchLaunch(p.launchId, { rsvpCount: p.rsvpCount });
      break;
    case "launch.follow":
      if (slug && typeof p.followerCount === "number") setRoomInfo(slug, (r) => ({ ...r, followerCount: p.followerCount as number }));
      break;
    case "launch.update_posted":
    case "launch.update_deleted":
    case "launch.update_reposted":
      if (cachedSlug && roomStore.get().has(cachedSlug)) void refreshRoom(cachedSlug);
      refreshInboxSoon();
      if (e.type === "launch.update_posted" && slug && followingSlugs().includes(slug) && world) {
        world.toast(`${String(p.roomName ?? slug)}: ${String(p.title ?? "")}`, { tone: "info" });
      }
      break;
    case "launch.fireworks_preview": {
      const target = typeof p.slug === "string" ? p.slug : null;
      startPreview(target, typeof p.durationMs === "number" ? p.durationMs : PREVIEW_FIREWORKS_MS);
      if (world) {
        const name = target ? (world.roomBySlug(target)?.profile.name ?? target) : "Tribe Center";
        world.toast(`Celebrating at ${name}`, { tone: "celebrate", durationMs: 4000 });
      }
      break;
    }
    case "room.placed":
    case "room.approved":
      refreshWorldSoon();
      refreshSponsorsSoon();
      break;
    case "launch.sponsors_changed":
      refreshSponsorsSoon();
      break;
  }
}

/** Every slot calls this; the first one subscribes to the host's SSE, the last one unsubscribes. */
export function useLaunchEvents(world: WorldApi) {
  useEffect(() => {
    attached.world = world;
  });
  const { onWorldEvent } = world;
  useEffect(() => {
    attached.count++;
    if (!attached.off) attached.off = onWorldEvent(handleEvent);
    return () => {
      attached.count--;
      if (attached.count <= 0 && attached.off) {
        attached.off();
        attached = { count: 0, off: null, world: attached.world };
      }
    };
  }, [onWorldEvent]);
}

/* ---------------------------------------------------------- sponsorship */

const sponsorStore = createStore<{ loaded: boolean; data: SponsorsPayload | null }>({ loaded: false, data: null });
let sponsorInflight: Promise<void> | null = null;

export function refreshSponsors(): Promise<void> {
  sponsorInflight ??= api<SponsorsPayload>("/api/launches/sponsors")
    .then((d) => sponsorStore.set({ loaded: true, data: d }))
    .catch(() => sponsorStore.set((s) => ({ ...s, loaded: true })))
    .finally(() => {
      sponsorInflight = null;
    });
  return sponsorInflight;
}
export const refreshSponsorsSoon = debounce(() => void refreshSponsors(), 300);

/** Non-React subscription (the 3D mall's ad screens): cb(payload) now and after every refresh (fetch, launch.sponsors_changed). */
export function subscribeSponsors(cb: (d: SponsorsPayload | null) => void): () => void {
  const fire = () => cb(sponsorStore.get().data);
  if (!sponsorStore.get().loaded && !sponsorInflight) void refreshSponsors();
  fire();
  return sponsorStore.subscribe(fire);
}

export function useSponsors(): { loaded: boolean; data: SponsorsPayload | null } {
  const s = useSyncExternalStore(sponsorStore.subscribe, sponsorStore.get, sponsorStore.get);
  useEffect(() => {
    if (!sponsorStore.get().loaded && !sponsorInflight) void refreshSponsors();
  }, []);
  return s;
}
