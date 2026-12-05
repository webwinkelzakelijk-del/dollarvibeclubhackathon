import "server-only";
import { bus } from "./events";

/**
 * Live presence for the world map's "N active" counter = number of open SSE connections
 * to /api/events (one container, so an in-process counter is enough).
 * Every change is broadcast on the bus as a "presence" event with the new count.
 */
const g = globalThis as unknown as { __vtPresence?: { count: number } };
const state = (g.__vtPresence ??= { count: 0 });

export function presenceCount(): number {
  return state.count;
}

/** Register one connection; returns an idempotent `leave` function. */
export function presenceJoin(): () => void {
  state.count += 1;
  bus.emit("presence", state.count);
  let left = false;
  return () => {
    if (left) return;
    left = true;
    state.count = Math.max(0, state.count - 1);
    bus.emit("presence", state.count);
  };
}
