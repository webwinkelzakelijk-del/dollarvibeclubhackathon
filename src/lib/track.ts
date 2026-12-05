/**
 * Client-side analytics helper (Lane D2). Call from any lane:
 *
 *   import { track } from "@/lib/track";
 *   track("profile_open", room.slug);
 *
 * kinds: map_view | enter | profile_open | cta_click | website_click | share
 * No PII: a random id in localStorage (vt_client_id) is hashed server-side; ?ref= (share/qr/embed/…) is kept per tab.
 * Fire-and-forget; never throws; deduplicates map_view per room per page load.
 */
export type TrackKind = "map_view" | "enter" | "profile_open" | "cta_click" | "website_click" | "share";

const seen = new Set<string>();

function clientId(): string | null {
  try {
    let id = localStorage.getItem("vt_client_id");
    if (!id) {
      id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "");
      localStorage.setItem("vt_client_id", id);
    }
    return id;
  } catch {
    return null;
  }
}

function ref(): string | null {
  try {
    const fromUrl = new URLSearchParams(location.search).get("ref");
    if (fromUrl) sessionStorage.setItem("vt_ref", fromUrl.slice(0, 40));
    return sessionStorage.getItem("vt_ref");
  } catch {
    return null;
  }
}

export function track(kind: TrackKind, slug: string): void {
  if (typeof window === "undefined" || !slug) return;
  if (kind === "map_view") {
    if (seen.has(slug)) return;
    seen.add(slug);
  }
  try {
    const body = JSON.stringify({ slug, kind, clientId: clientId(), ref: ref() });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/analytics/hit", blob)) return;
    void fetch("/api/analytics/hit", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {}
}
