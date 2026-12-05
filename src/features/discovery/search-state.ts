"use client";
import { useSyncExternalStore } from "react";

/** Search query + filters, shared by the HUD search box (first paint) and the lazily loaded search panel. */
export type SearchState = { q: string; cat: string | null; country: string | null };
let state: SearchState = { q: "", cat: null, country: null };
const subs = new Set<() => void>();

export function setSearch(patch: Partial<SearchState>) {
  state = { ...state, ...patch };
  for (const l of subs) l();
}
const subscribe = (l: () => void) => {
  subs.add(l);
  return () => void subs.delete(l);
};
export function useSearch(): SearchState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
