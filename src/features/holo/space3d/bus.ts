/**
 * R-1 — the live brand-space handle for other lanes, without host plumbing (no three.js here).
 *
 *   import { spaceBus } from "@/features/holo/space3d/bus";
 *   const off = spaceBus.subscribe((space) => { if (space) space.setAvatars([...]) });
 *
 * `subscribe` calls back at once with the current handle (or null) and again whenever the world mounts / unmounts.
 */
import type { SpaceApi } from "./types";

let current: SpaceApi | null = null;
const subs = new Set<(s: SpaceApi | null) => void>();

export const spaceBus = {
  get: (): SpaceApi | null => current,
  set: (s: SpaceApi | null) => {
    current = s;
    for (const cb of subs) cb(s);
  },
  subscribe: (cb: (s: SpaceApi | null) => void): (() => void) => {
    subs.add(cb);
    cb(current);
    return () => void subs.delete(cb);
  },
};
