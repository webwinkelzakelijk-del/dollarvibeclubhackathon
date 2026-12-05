"use client";
import { useSyncExternalStore } from "react";

/** Tiny client hooks shared by the always-loaded buttons and the lazy modals (no CSS, no deps). */
const noSub = () => () => {};
/** true after hydration (no setState-in-effect). */
export function useMounted(): boolean {
  return useSyncExternalStore(noSub, () => true, () => false);
}
export function useOrigin(): string {
  return useSyncExternalStore(noSub, () => window.location.origin, () => "");
}
export function useCanShare(): boolean {
  return useSyncExternalStore(noSub, () => typeof navigator.share === "function", () => false);
}

