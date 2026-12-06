"use client";
/** R-3 dashboard: per room — access (OPEN / RING / LOCKED), audio/video policy, co-owner list, block list. */
import { useCallback, useEffect, useState } from "react";
import type { BlockRow, CoownerRow, LiveAccess, LiveMediaPolicy } from "../shared";
import { ACCESS_LABEL } from "../shared";
import { liveApi } from "../client/store";
import "./live.css";

type Room = { id: string; slug: string; name: string; owner: boolean; access: LiveAccess; media: LiveMediaPolicy };

export function LiveSettings({ rooms, siteAdmin }: { rooms: Room[]; me: string; siteAdmin: boolean }) {
  const [sel, setSel] = useState(rooms[0]?.slug ?? "");
  if (!rooms.length)
    return (
      <section className="lv-dash">
        <p className="lv-note">
          You don&apos;t host a live room yet. Once your room is on the map (or an owner adds you as co-owner), its brand space shows up here.
        </p>
      </section>
    );
  const room = rooms.find((r) => r.slug === sel) ?? rooms[0];
  return (
    <section className="lv-dash" data-testid="live-dash">
      {rooms.length > 1 && (
        <label className="lv-dash-pick">
          <span className="hp-label text-[#F4F1E9]/55">Room</span>
          <select value={room.slug} onChange={(e) => setSel(e.target.value)} className="lv-select">
            {rooms.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
                {r.owner ? " (yours)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <RoomSettings key={room.slug} room={room} canEditHosts={room.owner || siteAdmin} />
    </section>
  );
}

function RoomSettings({ room, canEditHosts }: { room: Room; canEditHosts: boolean }) {
  const [access, setAccessS] = useState(room.access);
  const [media, setMediaS] = useState(room.media);
  const [hosts, setHosts] = useState<CoownerRow[]>([]);
  const [blocks, setBlocks] = useState<BlockRow[]>([]);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"coowner" | "admin">("coowner");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    liveApi<{ coowners: CoownerRow[] }>("coowners", undefined, { room: room.slug })
      .then((r) => setHosts(r.coowners))
      .catch(() => {});
    liveApi<{ blocks: BlockRow[] }>("blocks", undefined, { room: room.slug })
      .then((r) => setBlocks(r.blocks))
      .catch(() => {});
  }, [room.slug]);
  useEffect(load, [load]);

  const save = async (patch: { access?: LiveAccess; media?: LiveMediaPolicy }) => {
    setMsg(null);
    try {
      const r = await liveApi<{ access: LiveAccess; media: LiveMediaPolicy }>("manage", { room: room.slug, action: "access", ...patch });
      setAccessS(r.access);
      setMediaS(r.media);
      setMsg("Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save");
    }
  };
  const add = async () => {
    setMsg(null);
    try {
      const r = await liveApi<{ coowners: CoownerRow[] }>("coowners", { room: room.slug, username, role });
      setHosts(r.coowners);
      setUsername("");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not add");
    }
  };
  const remove = async (userId: string) => {
    try {
      const r = await liveApi<{ coowners: CoownerRow[] }>("coowners", { room: room.slug, remove: userId });
      setHosts(r.coowners);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not remove");
    }
  };
  const unblock = async (subject: string) => {
    try {
      const r = await liveApi<{ blocks: BlockRow[] }>("manage", { room: room.slug, action: "unblock", subject });
      setBlocks(r.blocks);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not unblock");
    }
  };

  return (
    <div className="lv-dash-grid">
      <div className="lv-dash-card">
        <div className="lv-dash-h">
          <span className="hp-label text-[#9FD8D1]">Who can enter {room.name}</span>
          <a className="lv-link" href={`/live/${room.slug}?enter=1`}>
            Open the space ›
          </a>
        </div>
        <div className="lv-seg" role="radiogroup" aria-label="Who can enter">
          {(["open", "ring", "locked"] as const).map((a) => (
            <button key={a} type="button" role="radio" aria-checked={access === a} className={access === a ? "is-on" : ""} onClick={() => void save({ access: a })} data-testid={`live-dash-${a}`}>
              {ACCESS_LABEL[a]}
            </button>
          ))}
        </div>
        <p className="lv-note lv-dim">
          {access === "open"
            ? "Anyone can step inside. Guests pick a display name; members show their profile."
            : access === "ring"
              ? "Guests ring the bell on the room view. You, your co-owners and admins get a pop-up anywhere on the site: Let in or Decline."
              : "Nobody gets in except the hosts. The door shows a locked notice."}
        </p>
        <div className="hp-label text-[#F4F1E9]/55">Audio, video & screen share</div>
        <div className="lv-seg" role="radiogroup" aria-label="Audio and video">
          {(["open", "hosts"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={media === m} className={media === m ? "is-on" : ""} onClick={() => void save({ media: m })}>
              {m === "open" ? "Everyone (opt-in)" : "Hosts only"}
            </button>
          ))}
        </div>
      </div>

      <div className="lv-dash-card">
        <div className="hp-label text-[#9FD8D1]">Hosts: co-owners & admins</div>
        <p className="lv-note lv-dim">Hosts walk straight in, answer the doorbell, lock the space, kick and block. Only the owner edits this list.</p>
        <ul className="lv-plist">
          {hosts.map((h) => (
            <li key={h.userId} className="lv-person">
              <div className="lv-grow">
                {h.displayName} <span className="lv-dim">@{h.username}</span>
              </div>
              <span className="holo-label lv-gold">{h.role === "admin" ? "Admin" : "Co-owner"}</span>
              {canEditHosts && (
                <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => void remove(h.userId)}>
                  Remove
                </button>
              )}
            </li>
          ))}
          {!hosts.length && <li className="lv-note lv-dim">Just you for now.</li>}
        </ul>
        {canEditHosts && (
          <form
            className="lv-send"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <input className="holo-input" placeholder="@username" value={username} onChange={(e) => setUsername(e.target.value)} aria-label="Member username" data-testid="live-dash-username" />
            <select className="lv-select" value={role} onChange={(e) => setRole(e.target.value as "coowner" | "admin")} aria-label="Role">
              <option value="coowner">Co-owner</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="holo-btn holo-btn-sm holo-btn-primary" disabled={!username.trim()}>
              Add
            </button>
          </form>
        )}
      </div>

      <div className="lv-dash-card">
        <div className="hp-label text-[#9FD8D1]">Block list</div>
        <ul className="lv-plist">
          {blocks.map((b) => (
            <li key={b.subject} className="lv-person">
              <div className="lv-grow">
                {b.name || "Visitor"} <span className="lv-dim">{b.subject.startsWith("u:") ? "member" : "browser"}</span>
              </div>
              <span className="holo-label lv-dim">{b.until ? `until ${new Date(b.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "blocked"}</span>
              <button type="button" className="holo-btn holo-btn-sm holo-btn-ghost" onClick={() => void unblock(b.subject)}>
                Unblock
              </button>
            </li>
          ))}
          {!blocks.length && <li className="lv-note lv-dim">Nobody is blocked.</li>}
        </ul>
      </div>
      {msg && (
        <p className="lv-note" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
