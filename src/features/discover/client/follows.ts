"use client";
/**
 * The visitor's followed slugs as a tiny external store, mirrored from Lane G's inbox store (which every Follow
 * action updates through noteFollowChange) plus optimistic local toggles. Non-React readers: followStore.has(slug).
 */
import { refreshInbox } from "@/features/launches/client/store";

let set = new Set<string>();
let snapshot: readonly string[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  snapshot = [...set].sort();
  listeners.forEach((l) => l());
};

export const followStore = {
  has: (slug: string) => set.has(slug),
  list: () => snapshot,
  replace(slugs: readonly string[]) {
    const next = new Set(slugs);
    if (next.size === set.size && [...next].every((s) => set.has(s))) return;
    set = next;
    emit();
  },
  set(slug: string, on: boolean) {
    if (on === set.has(slug)) return;
    set = new Set(set);
    if (on) set.add(slug);
    else set.delete(slug);
    emit();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export function loadFollows() {
  void refreshInbox();
}
