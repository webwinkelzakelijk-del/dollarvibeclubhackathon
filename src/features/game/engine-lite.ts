"use client";
import type { WorldApi } from "@/extensions/types";
import type { ReactionId } from "./looks";
import { game } from "./store";
import { sendPresence } from "./net";

/**
 * The few engine entry points the eager HUD needs, without pulling in A*, residents or the frame loop
 * (those live in engine.ts, loaded lazily with the ActorsLayer).
 */
export const renderHooks = {
  els: new Map<string, HTMLElement>(),
  onFrame: null as null | ((now: number) => void),
  bump: () => {},
};

let worldRef: WorldApi | null = null;
export function setActWorld(w: WorldApi) {
  worldRef = w;
}

export function emote(id: ReactionId) {
  const { me } = game().sim;
  me.emote = { id, at: Date.now() };
  sendPresence({ force: true });
  renderHooks.bump();
  setTimeout(() => renderHooks.bump(), 2500);
}

/** Act on the contextual prompt (E key / tap). */
export function act() {
  const p = game().ui.prompt;
  const w = worldRef;
  if (!p || !w) return;
  if (p.kind === "enter") w.enterRoom(p.slug);
  else w.openProfile(p.slug);
}
