"use client";
import "./agents.css";
import { useEffect, useState } from "react";
import { DownloadsShelf } from "./ProfileExtras";
import { LiveBuild } from "./LiveBuild";

/**
 * F-4 in the HOLO world (lazy chunk, mounted by the host):
 * - inside a room: the room's Downloads shelf button + panel (approved files and links only);
 * - signed-in owner, while their agent is building (or ?live=1): a compact live-build dock with the holographic
 *   construction preview of their PRIVATE draft + the last steps. Nobody else ever gets this dock.
 */
export function AgentsWorldLayer({ roomSlug, roomName, signedIn }: { roomSlug: string | null; roomName: string | null; signedIn: boolean }) {
  const [dock, setDock] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const forced = new URLSearchParams(window.location.search).get("live") === "1";
    void fetch("/api/agents/live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { agentActive?: boolean; via?: string } | null) => {
        if (alive && j && j.via === "owner" && (forced || j.agentActive)) setDock(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [signedIn]);

  return (
    <>
      {roomSlug && (
        <div className="ag-roomshelf">
          <DownloadsShelf key={roomSlug} slug={roomSlug} name={roomName ?? ""} />
        </div>
      )}
      {dock && !closed && !roomSlug && (
        <aside className="ag-dock ag-frame p-3" aria-label="Your agent is building (private)" data-testid="live-dock">
          <div className="mb-2 flex items-center justify-between">
            <a className="ag-label hover:text-[#72C6BD]" href="/dashboard/agent-live">
              Live build · only you see this ›
            </a>
            <button type="button" className="ag-chip" onClick={() => setClosed(true)} aria-label="Hide live build">
              ✕
            </button>
          </div>
          <LiveBuild compact />
        </aside>
      )}
    </>
  );
}
