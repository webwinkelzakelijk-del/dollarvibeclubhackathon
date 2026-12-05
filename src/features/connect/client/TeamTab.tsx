"use client";
import "./connect.css";
import { useCallback, useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import type { RoomTeam } from "../shared";
import { Avatar } from "./Avatar";
import { InviteTeammate } from "./InboxView";
import { api, onPing, openPanel } from "./store";
import { ChatIcon, CloseIcon } from "./icons";

/** Profile tab "Team": the owner + accepted collaborators. Owners invite / remove teammates here. */
export function TeamTab({ room }: RoomProps) {
  const world = useWorld();
  const [info, setInfo] = useState<RoomTeam | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setInfo(await api<RoomTeam>(`/api/connect/room/${encodeURIComponent(room.slug)}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [room.slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount/subscribe; state is set after the request resolves
    void load();
    return onPing((p) => p.k === "team" && void load());
  }, [load]);

  const remove = async (username: string, name: string) => {
    if (!window.confirm(`Remove ${name} from the team?`)) return;
    try {
      await api("/api/connect/team", { action: "remove", username });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const isOwner = !!info?.viewer?.isOwner;
  return (
    <div className="vtm-root vtm-team">
      {err && (
        <p className="vtm-err" role="alert">
          {err}
        </p>
      )}
      {!info ? (
        <p className="vtm-team-note">Loading the team…</p>
      ) : (
        <>
          <ul className="vtm-team-grid">
            <li className="vtm-team-card is-owner">
              <Avatar name={info.owner.displayName} seed={info.owner.username || room.slug} size={52} />
              <b>{info.owner.displayName}</b>
              <span className="vtm-team-role">Owner</span>
            </li>
            {info.team.map((m) => (
              <li key={m.username} className="vtm-team-card">
                <Avatar name={m.displayName} seed={m.username} size={52} />
                <b>{m.displayName}</b>
                <span className="vtm-team-role">{m.role}</span>
                <span className="vtm-team-handle">@{m.username}</span>
                {isOwner ? (
                  <button type="button" className="vtm-team-x" aria-label={`Remove ${m.displayName}`} onClick={() => void remove(m.username, m.displayName)}>
                    <CloseIcon size={13} />
                  </button>
                ) : world.viewer && world.viewer.username !== m.username ? (
                  <button type="button" className="vtm-team-msg" onClick={() => openPanel("inbox", { kind: "compose", to: m.username, toName: m.displayName })}>
                    <ChatIcon size={13} /> Message
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {info.team.length === 0 && !isOwner && <p className="vtm-team-note">{room.profile.ownerName || "The owner"} runs this room solo for now.</p>}
          {isOwner && (
            <div className="vtm-team-owner">
              <InviteTeammate room={{ roomSlug: room.slug, roomName: room.profile.name }} onError={setErr} reload={load} compact />
              {info.viewer?.pending && info.viewer.pending.length > 0 && (
                <div className="vtm-team-pending">
                  <h4>Pending invites</h4>
                  <ul>
                    {info.viewer.pending.map((p) => (
                      <li key={p.username}>
                        <span>
                          {p.displayName} <span className="vtm-team-handle">@{p.username} · {p.role}</span>
                        </span>
                        <button type="button" className="vtm-team-link" onClick={() => void remove(p.username, p.displayName)}>
                          Withdraw
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {info.viewer?.isTeammate && <p className="vtm-team-note">You’re on this team — you receive the room’s notifications in your inbox.</p>}
        </>
      )}
    </div>
  );
}
