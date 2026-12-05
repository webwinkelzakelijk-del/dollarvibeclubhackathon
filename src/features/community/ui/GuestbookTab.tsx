"use client";
import "./base.css";
import "./community.css";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { api, getClientId, timeAgo } from "../client";
import { PenIcon } from "./icons";
import { GUESTBOOK_MAX, NAME_MAX, type GuestbookEntry } from "../shared";

export function GuestbookTab({ room }: RoomProps) {
  const world = useWorld();
  const viewer = world.viewer;
  const [entries, setEntries] = useState<GuestbookEntry[] | null>(null);
  const [count, setCount] = useState(0);
  const [canModerate, setCanModerate] = useState(false);
  const savedName = useSyncExternalStore(noopSubscribe, readSavedName, () => "");
  const [nameEdit, setName] = useState<string | null>(null);
  const name = nameEdit ?? savedName;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ entries: GuestbookEntry[]; count: number; canModerate: boolean }>(`/api/community/guestbook?room=${encodeURIComponent(room.slug)}`)
      .then((r) => {
        if (!alive) return;
        setEntries(r.entries);
        setCount(r.count);
        setCanModerate(r.canModerate);
      })
      .catch(() => alive && setEntries([]));
    return () => {
      alive = false;
    };
  }, [room.slug, viewer?.id]);

  useEffect(
    () =>
      world.onWorldEvent((e) => {
        if (e.payload.roomSlug !== room.slug) return;
        if (e.type === "community.guestbook_signed") {
          const entry = e.payload.entry as GuestbookEntry;
          setEntries((cur) => (cur && !cur.some((x) => x.id === entry.id) ? [entry, ...cur] : cur));
          setCount(Number(e.payload.count) || 0);
        } else if (e.type === "community.guestbook_moderated") {
          setCount(Number(e.payload.count) || 0);
          if (!canModerate) setEntries((cur) => cur?.filter((x) => x.id !== e.payload.id || !e.payload.hidden) ?? cur);
        }
      }),
    [world, room.slug, canModerate],
  );

  async function sign(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ entry: GuestbookEntry }>("/api/community/guestbook", { body: { room: room.slug, message, name: viewer ? undefined : name, clientId: getClientId() } });
      setEntries((cur) => (cur && !cur.some((x) => x.id === r.entry.id) ? [r.entry, ...cur] : cur));
      setMessage("");
      setSigned(true);
      if (!viewer)
        try {
          localStorage.setItem("vtc_guest_name", name);
        } catch {}
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden(entry: GuestbookEntry) {
    try {
      await api("/api/community/guestbook", { method: "PATCH", body: { room: room.slug, id: entry.id, hidden: !entry.hidden } });
      setEntries((cur) => cur?.map((x) => (x.id === entry.id ? { ...x, hidden: !x.hidden } : x)) ?? cur);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="vtc-root vtc-tab">
      <div>
        <div className="vtc-eyebrow">Guestbook</div>
        <h3 className="vtc-h" style={{ marginTop: 4 }}>Leave a note for {room.profile.name}</h3>
        <p className="vtc-sub vtc-muted">
          {count === 0 ? `Be the first to leave a note for ${room.profile.name}.` : `${count} visitor${count === 1 ? "" : "s"} signed ${room.profile.name}'s guestbook.`}
        </p>
      </div>

      <form className="vtc-paper" onSubmit={sign}>
        <div className="vtc-signhere">
          <svg className="vtc-scribble" width="40" height="24" viewBox="0 0 44 30" aria-hidden="true">
            <path d="M3 22 Q8 4 12 18 T20 16 T28 18 Q33 22 41 8" fill="none" stroke="#10151D" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {signed ? "Thanks for signing!" : "Sign here"}
        </div>
        {!viewer && (
          <input
            className="vtc-input"
            placeholder="Your name"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            required
            aria-label="Your name"
            autoComplete="nickname"
          />
        )}
        <textarea
          className="vtc-input"
          rows={3}
          placeholder={`Leave a note for ${room.profile.ownerName}…`}
          value={message}
          maxLength={GUESTBOOK_MAX}
          onChange={(e) => setMessage(e.target.value)}
          required
          aria-label="Message"
        />
        <div className="vtc-paper-foot">
          <span className="vtc-count">
            {viewer ? (
              <>
                Signing as <b>{viewer.displayName}</b> ·{" "}
              </>
            ) : (
              "Signing as a guest · "
            )}
            {message.length}/{GUESTBOOK_MAX}
          </span>
          <button className="vtc-btn vtc-btn--sign" disabled={busy || !message.trim() || (!viewer && !name.trim())} type="submit">
            <PenIcon /> Sign the guestbook
          </button>
        </div>
        {err && (
          <div className="vtc-error" style={{ marginTop: 8, color: "#b2412c" }}>
            {err}
          </div>
        )}
      </form>

      {entries === null ? (
        <div className="vtc-muted">Opening the guestbook…</div>
      ) : entries.length === 0 ? (
        <div className="vtc-empty vtc-muted">No signatures yet. The page is all yours.</div>
      ) : (
        <ul className="vtc-entries">
          {entries.map((e) => (
            <li key={e.id} className={`vtc-entry${e.hidden ? " vtc-hidden" : ""}`}>
              <div className="vtc-entry-msg">{e.message}</div>
              <div className="vtc-entry-by">
                <span>
                  <span className="vtc-sig">{e.name}</span>
                  {!e.member && <span className="vtc-muted"> (guest)</span>}
                </span>
                <span className="vtc-muted">{timeAgo(e.createdAt)}</span>
              </div>
              {canModerate && (
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="vtc-btn vtc-btn--ghost vtc-btn--sm" onClick={() => toggleHidden(e)}>
                    {e.hidden ? "Unhide" : "Hide"}
                  </button>
                  {e.hidden && <span className="vtc-muted" style={{ fontSize: 12, marginLeft: 8 }}>hidden from visitors</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const noopSubscribe = () => () => {};
function readSavedName(): string {
  try {
    return localStorage.getItem("vtc_guest_name") ?? "";
  } catch {
    return "";
  }
}
