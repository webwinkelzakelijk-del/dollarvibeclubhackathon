"use client";
/**
 * Follow / Following toggle that shares Lane G's follow state (POST/DELETE /api/launches/rooms/<slug>/follow and the
 * launches inbox store), so the profile's Follow action, this button, the bell and the map markers always agree.
 */
import { useState, useSyncExternalStore } from "react";
import type { Viewer } from "@/extensions/types";
import { api, loginHref, noteFollowChange, refreshInbox } from "@/features/launches/client/store";
import { holoToast } from "@/features/holo/ui/panels";
import { followStore } from "./follows";

export function FollowButton({ slug, name, viewer, compact }: { slug: string; name: string; viewer: Viewer | undefined; compact?: boolean }) {
  const following = useSyncExternalStore(followStore.subscribe, () => followStore.has(slug), () => false);
  const [busy, setBusy] = useState(false);
  if (viewer === null)
    return (
      <a className={`holo-btn holo-cut holo-cut-tr holo-hair dsc-btn${compact ? " dsc-btn-sm" : ""}`} href={loginHref()} title={`Sign in to follow ${name}`}>
        <span>☆ Follow</span>
      </a>
    );
  return (
    <button
      type="button"
      className={`holo-btn holo-cut holo-cut-tr holo-hair dsc-btn dsc-follow${following ? " is-on" : ""}${compact ? " dsc-btn-sm" : ""}`}
      aria-pressed={following}
      disabled={busy || viewer === undefined}
      onClick={async () => {
        setBusy(true);
        const on = !following;
        try {
          await api(`/api/launches/rooms/${encodeURIComponent(slug)}/follow`, { method: on ? "POST" : "DELETE" });
          noteFollowChange(slug, on);
          followStore.set(slug, on);
          if (on) holoToast({ title: `Following ${name}`, body: "You'll get an alert when they go live or post an update.", tone: "teal" }, 4200);
          void refreshInbox();
        } catch (e) {
          holoToast({ title: "Could not update follow", body: (e as Error).message, tone: "glow" }, 4200);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span>{following ? "★ Following" : "☆ Follow"}</span>
    </button>
  );
}
