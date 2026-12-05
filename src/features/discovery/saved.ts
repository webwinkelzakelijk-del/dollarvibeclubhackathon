"use client";
/** Bookmarks + collections API (loaded with the Saved panel / profile actions, not on first paint). */
import { savedStore, type CollectionLite } from "./store";

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(body.error ?? `HTTP ${res.status}`), { status: res.status });
  return body;
}

let savedLoading: Promise<void> | null = null;

export function loadSaved(force = false): Promise<void> {
  if (savedLoading && !force) return savedLoading;
  savedLoading = (async () => {
    try {
      const [b, c] = await Promise.all([
        json<{ signedIn: boolean; slugs: string[] }>("/api/discovery/bookmarks"),
        json<{ signedIn: boolean; collections: CollectionLite[] }>("/api/discovery/collections"),
      ]);
      savedStore.set({ loaded: true, signedIn: b.signedIn, bookmarks: b.slugs, collections: c.collections });
    } catch {
      savedStore.set((s) => ({ ...s, loaded: true }));
    }
  })();
  return savedLoading;
}

export async function toggleBookmark(slug: string): Promise<boolean> {
  const on = !savedStore.get().bookmarks.includes(slug);
  savedStore.set((s) => ({ ...s, bookmarks: on ? [slug, ...s.bookmarks] : s.bookmarks.filter((x) => x !== slug) }));
  try {
    const r = on
      ? await json<{ slugs: string[] }>("/api/discovery/bookmarks", { method: "POST", body: JSON.stringify({ slug }) })
      : await json<{ slugs: string[] }>(`/api/discovery/bookmarks?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
    savedStore.set((s) => ({ ...s, bookmarks: r.slugs }));
    return on;
  } catch (e) {
    savedStore.set((s) => ({ ...s, bookmarks: on ? s.bookmarks.filter((x) => x !== slug) : [slug, ...s.bookmarks] }));
    throw e;
  }
}

export async function createCollection(name: string, slugs: string[], description = ""): Promise<CollectionLite> {
  const r = await json<{ collection: CollectionLite }>("/api/discovery/collections", { method: "POST", body: JSON.stringify({ name, description, slugs }) });
  savedStore.set((s) => ({ ...s, collections: [r.collection, ...s.collections] }));
  return r.collection;
}

export async function setInCollection(id: string, slug: string, on: boolean): Promise<void> {
  const r = on
    ? await json<{ slugs: string[] }>(`/api/discovery/collections/${id}/items`, { method: "POST", body: JSON.stringify({ slug }) })
    : await json<{ slugs: string[] }>(`/api/discovery/collections/${id}/items?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
  savedStore.set((s) => ({ ...s, collections: s.collections.map((c) => (c.id === id ? { ...c, slugs: r.slugs } : c)) }));
}

export async function deleteCollection(id: string): Promise<void> {
  await json(`/api/discovery/collections/${id}`, { method: "DELETE" });
  savedStore.set((s) => ({ ...s, collections: s.collections.filter((c) => c.id !== id) }));
}

