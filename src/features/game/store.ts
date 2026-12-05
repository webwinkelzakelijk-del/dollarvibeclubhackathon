"use client";
import { useSyncExternalStore } from "react";
import type { Pt } from "@/lib/iso";
import { STYLES, guestName, isLook, type ReactionId, type Look } from "./looks";
import { daylightAt } from "./time";

/**
 * Shared client state for every game slot (ActorsLayer, Hud, ScreenOverlay, TileOverlay are
 * rendered separately by the host, so they meet here).
 *  - `ui` is React state (subscribe with useGame).
 *  - `sim` is mutable per-frame data (positions) read by the rAF loop and polled by the minimap.
 */
export type Facing = { left: boolean; back: boolean };
export type EmoteState = { id: ReactionId; at: number } | null;

export type Actor = {
  id: string;
  kind: "me" | "remote" | "npc";
  name: string;
  look: Look;
  /** Rendered position (continuous cell coords). */
  x: number;
  y: number;
  /** Network target for remote actors. */
  tx: number;
  ty: number;
  facing: Facing;
  moving: boolean;
  emote: EmoteState;
  chat: { text: string; at: number } | null;
  seen: number;
  userId?: string | null;
  /** NPC: the room it belongs to. */
  homeSlug?: string;
};

export type UiState = {
  follow: boolean;
  hourOverride: number | null;
  liveHour: number;
  look: Look;
  stamps: Record<string, string>;
  panel: null | "passport" | "avatar" | "emote" | "clock";
  minimapOpen: boolean;
  /** Ids of actors currently in the world (re-render list on join/leave). */
  actorIds: string[];
  /** Humans online incl. me. */
  humans: number;
  /** Contextual action at my avatar. */
  prompt: null | { kind: "enter" | "profile"; slug: string; name: string };
  hintSeen: boolean;
};

const LS_ID = "vt_client_id";
const LS_LOOK = "vt_game_look2";
const LS_HINT = "vt_game_hint_seen";

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {}
}

function initClientId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = safeGet(LS_ID);
  if (!id || !/^[a-zA-Z0-9_-]{6,40}$/.test(id)) {
    id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-zA-Z0-9]/g, "").slice(0, 24);
    safeSet(LS_ID, id);
  }
  return id;
}

function initLook(id: string): Look {
  if (typeof window !== "undefined") {
    try {
      const v = JSON.parse(safeGet(LS_LOOK) ?? "null");
      if (isLook(v)) return v;
    } catch {}
  }
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const look: Look = { tone: h % 7, style: STYLES[(h >>> 4) % STYLES.length] };
  return look;
}

type Store = {
  clientId: string;
  ui: UiState;
  sim: { me: Actor; actors: Map<string, Actor> };
};

let store: Store | null = null;
const listeners = new Set<() => void>();

function create(): Store {
  const clientId = initClientId();
  const look = initLook(clientId);
  const me: Actor = {
    id: clientId,
    kind: "me",
    name: guestName(clientId),
    look,
    x: 0.5 + Math.random(),
    y: 0.5 + Math.random(),
    tx: 0,
    ty: 0,
    facing: { left: false, back: false },
    moving: false,
    emote: null,
    chat: null,
    seen: Date.now(),
  };
  me.tx = me.x;
  me.ty = me.y;
  const isPhone = typeof window !== "undefined" && window.innerWidth < 640;
  return {
    clientId,
    ui: {
      follow: false,
      hourOverride: null,
      liveHour: 12,
      look,
      stamps: {},
      panel: null,
      minimapOpen: !isPhone,
      actorIds: [clientId],
      humans: 1,
      prompt: null,
      hintSeen: typeof window !== "undefined" && safeGet(LS_HINT) === "1",
    },
    sim: { me, actors: new Map([[clientId, me]]) },
  };
}

export function game(): Store {
  if (!store || (store.clientId === "ssr" && typeof window !== "undefined")) store = create();
  return store;
}

export function setUi(patch: Partial<UiState> | ((s: UiState) => Partial<UiState>)) {
  const s = game();
  const p = typeof patch === "function" ? patch(s.ui) : patch;
  let changed = false;
  for (const k in p) if ((s.ui as Record<string, unknown>)[k] !== (p as Record<string, unknown>)[k]) changed = true;
  if (!changed) return;
  s.ui = { ...s.ui, ...p };
  if ("look" in p && p.look) {
    s.sim.me.look = p.look;
    safeSet(LS_LOOK, JSON.stringify(p.look));
  }
  if ("hintSeen" in p && p.hintSeen) safeSet(LS_HINT, "1");
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const SERVER_UI = (() => {
  let s: UiState | null = null;
  return () => (s ??= { ...create().ui, minimapOpen: false });
})();

export function useGame<T>(sel: (s: UiState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => sel(game().ui),
    () => sel(SERVER_UI()),
  );
}

export function currentHour(): number {
  const u = game().ui;
  return u.hourOverride ?? u.liveHour;
}

export function syncActorIds() {
  const s = game();
  const ids = [...s.sim.actors.keys()];
  const humans = [...s.sim.actors.values()].filter((a) => a.kind !== "npc").length;
  const prev = s.ui.actorIds;
  if (prev.length === ids.length && prev.every((v, i) => v === ids[i]) && s.ui.humans === humans) return;
  setUi({ actorIds: ids, humans });
}

export type { Pt };

/** Effective daylight: the host's value when it provides one, else our local clock / override. */
export function useDaylight(hostDaylight: number | undefined): number {
  const hour = useGame((u) => u.hourOverride ?? u.liveHour);
  return typeof hostDaylight === "number" ? hostDaylight : daylightAt(hour);
}

const noop = () => () => {};
/** false during SSR + hydration, true after: gate anything that depends on browser-only state. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
