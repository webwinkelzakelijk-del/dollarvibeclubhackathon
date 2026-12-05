"use client";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useWorld } from "@/extensions/world-context";
import { LIMITS, type Online, type OnlinePerson } from "../shared";
import { Avatar } from "./Avatar";
import { ChatIcon, CloseIcon, ConnectIcon, GoIcon, PeopleIcon } from "./icons";
import { PanelShell } from "./PanelShell";
import { api, closePanel, loadSummary, loginHref, onPing, openPanel, useConnect } from "./store";

/** "People here now": signed-in members online (friends first). Guests are counted, never listed. */
export function PeoplePanel({ anchor }: { anchor: RefObject<HTMLDivElement | null> }) {
  const world = useWorld();
  const { clients, summary } = useConnect();
  const [data, setData] = useState<Online | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Online>("/api/connect/online"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount/subscribe; state is set after the request resolves
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), LIMITS.pollMs);
    const off = onPing((p) => (p.k === "req" || p.k === "friend") && void load());
    return () => {
      clearInterval(t);
      off();
    };
  }, [load]);

  const members = data?.members ?? 0;
  const guests = Math.max(0, clients - members);
  const hidden = summary?.signedIn ? summary.hideOnline : false;

  const connect = async (p: OnlinePerson, action: "request" | "accept") => {
    setBusy(p.username);
    try {
      await api("/api/connect/friends", { action, username: p.username });
      world.toast(action === "accept" ? `You're now connected with ${p.displayName}` : `Connection request sent to ${p.displayName}`, { tone: "success" });
      await load();
      void loadSummary();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <PanelShell anchor={anchor} label="People here now">
      <header className="vtm-head">
        <div className="vtm-head-title">
          <h2>People here now</h2>
          <span className="vtm-muted vtm-small">
            {members} member{members === 1 ? "" : "s"} · {guests} guest{guests === 1 ? "" : "s"}
          </span>
        </div>
        <button type="button" className="vtm-icon-btn" onClick={closePanel} aria-label="Close">
          <CloseIcon size={17} />
        </button>
      </header>
      {err && (
        <div className="vtm-err" role="alert">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} aria-label="Dismiss">
            <CloseIcon size={14} />
          </button>
        </div>
      )}
      <div className="vtm-scroll">
        {!world.viewer ? (
          <div className="vtm-empty">
            <span className="vtm-empty-icon">
              <PeopleIcon size={26} />
            </span>
            <p className="vtm-empty-title">
              {members} member{members === 1 ? "" : "s"} and {guests} guest{guests === 1 ? "" : "s"} in the district
            </p>
            <p className="vtm-muted">Sign in to see who’s here, connect and send messages.</p>
            <a className="vtm-btn is-gold" href={loginHref()}>
              Sign in
            </a>
          </div>
        ) : !data ? (
          <p className="vtm-note vtm-pad">Looking around…</p>
        ) : data.people.length === 0 ? (
          <div className="vtm-empty">
            <span className="vtm-empty-icon">
              <PeopleIcon size={26} />
            </span>
            <p className="vtm-empty-title">It’s quiet right now</p>
            <p className="vtm-muted">Members who are online show up here, your connections first.</p>
          </div>
        ) : (
          <ul className="vtm-list">
            {data.people.map((p) => {
              const room = p.roomSlug ? world.roomBySlug(p.roomSlug) : undefined;
              return (
                <li key={p.username} className="vtm-row is-static">
                  <Avatar name={p.displayName} seed={p.username} size={38} online />
                  <span className="vtm-row-main">
                    <span className="vtm-row-top">
                      <b className="vtm-name">{p.isMe ? `${p.displayName} (you)` : p.displayName}</b>
                      {p.friend === "friends" && <span className="vtm-chip is-teal">Connection</span>}
                      {p.friend === "incoming" && <span className="vtm-chip is-gold">Wants to connect</span>}
                      {p.friend === "outgoing" && <span className="vtm-chip">Requested</span>}
                    </span>
                    <span className="vtm-preview">{room ? `In ${room.profile.name}` : "On the map"}</span>
                  </span>
                  {!p.isMe && (
                    <span className="vtm-row-actions">
                      {room && (
                        <button type="button" className="vtm-icon-btn is-sm" title={`Go to ${room.profile.name}`} aria-label={`Go to ${room.profile.name}`} onClick={() => world.enterRoom(room.slug)}>
                          <GoIcon size={15} />
                        </button>
                      )}
                      {p.friend === "none" && (
                        <button type="button" className="vtm-icon-btn is-sm" title={`Connect with ${p.displayName}`} aria-label={`Connect with ${p.displayName}`} disabled={busy === p.username} onClick={() => void connect(p, "request")}>
                          <ConnectIcon size={15} />
                        </button>
                      )}
                      {p.friend === "incoming" && (
                        <button type="button" className="vtm-btn is-gold is-sm" disabled={busy === p.username} onClick={() => void connect(p, "accept")}>
                          Accept
                        </button>
                      )}
                      <button
                        type="button"
                        className="vtm-icon-btn is-sm"
                        title={`Message ${p.displayName}`}
                        aria-label={`Message ${p.displayName}`}
                        onClick={() => openPanel("inbox", { kind: "compose", to: p.username, toName: p.displayName })}
                      >
                        <ChatIcon size={15} />
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {world.viewer && (
        <footer className="vtm-foot">
          {hidden ? "Your online status is hidden." : "You're visible to signed-in members."}{" "}
          <button type="button" className="vtm-link" onClick={() => openPanel("inbox", { kind: "settings" })}>
            Privacy settings in your inbox
          </button>
        </footer>
      )}
    </PanelShell>
  );
}
