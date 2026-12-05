"use client";
import "./connect.css";
import { useCallback, useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import type { FriendState, RoomTeam } from "../shared";
import { api, loadSummary, loginHref, onPing, openPanel } from "./store";
import { ChatIcon, CheckIcon, ConnectIcon, TeamIcon } from "./icons";

/** Profile action row (inside the host's "More" menu): Message the owner · Connect · Team. */
export function ConnectProfileActions({ room }: RoomProps) {
  const world = useWorld();
  const signedIn = !!world.viewer;
  const [info, setInfo] = useState<RoomTeam | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<RoomTeam>(`/api/connect/room/${encodeURIComponent(room.slug)}`)
      .then(setInfo)
      .catch(() => {});
  }, [room.slug]);
  useEffect(() => {
    load();
    return onPing((p) => (p.k === "friend" || p.k === "req") && load());
  }, [load]);

  if (!signedIn)
    return (
      <span className="vtm-actions">
        <a className="vt-btn vt-btn-outline vtm-action" href={loginHref()}>
          <ChatIcon size={16} /> Message the owner
        </a>
      </span>
    );

  const v = info?.viewer;
  if (v?.isOwner)
    return (
      <span className="vtm-actions">
        <button type="button" className="vt-btn vt-btn-outline vtm-action" onClick={() => world.openProfile(room.slug, "team")}>
          <TeamIcon size={16} /> Manage team
        </button>
      </span>
    );

  const friend: FriendState = v?.friend ?? "none";
  const connect = async (action: "request" | "accept" | "cancel") => {
    if (!info?.owner.username) return;
    setBusy(true);
    try {
      await api("/api/connect/friends", { action, username: info.owner.username });
      if (action === "request") world.toast(`Connection request sent to ${info.owner.displayName}`, { tone: "success" });
      if (action === "accept") world.toast(`You're now connected with ${info.owner.displayName}`, { tone: "success" });
      load();
      void loadSummary();
    } catch (e) {
      world.toast((e as Error).message, { tone: "info" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="vtm-actions">
      <button
        type="button"
        className="vt-btn vt-btn-outline vtm-action"
        onClick={() => openPanel("inbox", { kind: "compose", roomSlug: room.slug, roomName: room.profile.name, to: info?.owner.username || undefined, toName: room.profile.ownerName })}
      >
        <ChatIcon size={16} /> Message the owner
      </button>
      {info && !info.owner.isSeed && friend !== "blocked" && (
        <button
          type="button"
          className="vt-btn vt-btn-outline vtm-action"
          disabled={busy || friend === "friends"}
          onClick={() => void connect(friend === "incoming" ? "accept" : friend === "outgoing" ? "cancel" : "request")}
          title={friend === "outgoing" ? "Click to withdraw your request" : undefined}
        >
          {friend === "friends" ? <CheckIcon size={16} /> : <ConnectIcon size={16} />}
          {friend === "friends" ? "Connected" : friend === "outgoing" ? "Requested" : friend === "incoming" ? "Accept request" : `Connect with ${room.profile.ownerName.split(" ")[0] || "owner"}`}
        </button>
      )}
    </span>
  );
}
