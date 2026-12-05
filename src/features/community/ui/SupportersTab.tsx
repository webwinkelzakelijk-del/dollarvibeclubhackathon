"use client";
import { useCallback, useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { api, fmt, timeAgo } from "../client";
import { THANKS_MAX, type DonationRow, type SupportersData } from "../shared";
import { Coin } from "./Coin";
import { SupportButton } from "./SupportAction";

export function SupportersTab({ room }: RoomProps) {
  const world = useWorld();
  const [data, setData] = useState<SupportersData | null>(null);

  const load = useCallback(() => {
    api<SupportersData>(`/api/community/supporters?room=${encodeURIComponent(room.slug)}`)
      .then(setData)
      .catch(() => {});
  }, [room.slug]);

  useEffect(load, [load, world.viewer?.id]);
  useEffect(
    () =>
      world.onWorldEvent((e) => {
        if ((e.type === "community.donation" || e.type === "community.thanked") && e.payload.roomSlug === room.slug) load();
      }),
    [world, room.slug, load],
  );

  if (!data) return <div className="vtc-root vtc-tab vtc-muted">Loading the supporter wall…</div>;
  const max = Math.max(1, ...data.top.map((t) => t.total));
  return (
    <div className="vtc-root vtc-tab">
      <div className="vtc-total">
        <Coin size={44} />
        <div style={{ flex: 1, minWidth: 160 }}>
          <div className="vtc-total-num">{fmt(data.total)}</div>
          <div className="vtc-muted" style={{ fontSize: 13 }}>
            Vibe coins from {data.count} gift{data.count === 1 ? "" : "s"} <span className="vtc-sim">simulated · no real money</span>
          </div>
        </div>
        <SupportButton room={room} />
      </div>

      {data.top.length > 0 && (
        <section>
          <h3 className="vtc-h" style={{ fontSize: 22, marginBottom: 10 }}>
            Top supporters
          </h3>
          <ol className="vtc-podium">
            {data.top.map((t, i) => (
              <li key={t.name + i}>
                <span className={`vtc-rank${i === 0 ? " r1" : ""}`}>{i + 1}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</div>
                  <div className="vtc-sbar">
                    <i style={{ width: `${(t.total / max) * 100}%`, animationDelay: `${i * 0.08}s` }} />
                  </div>
                </div>
                <span className="vtc-amt">
                  <Coin size={14} /> {fmt(t.total)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h3 className="vtc-h" style={{ fontSize: 22, marginBottom: 10 }}>
          Notes from supporters
        </h3>
        {data.recent.length === 0 ? (
          <div className="vtc-empty vtc-muted">No supporters yet — be the first to send a few coins and a kind word.</div>
        ) : (
          <ul className="vtc-notes">
            {data.recent.map((d) => (
              <Note key={d.id} d={d} canThank={data.canThank} ownerName={room.profile.ownerName} onThanked={load} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Note({ d, canThank, ownerName, onThanked }: { d: DonationRow; canThank: boolean; ownerName: string; onThanked: () => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <li className="vtc-note">
      <div className="vtc-note-head">
        <b>{d.name}</b>
        <span className="vtc-amt">
          <Coin size={14} /> {fmt(d.amount)}
        </span>
        <span className="vtc-muted" style={{ fontSize: 12, marginLeft: "auto" }}>
          {timeAgo(d.createdAt)}
        </span>
      </div>
      {d.note && <div className="vtc-note-text">“{d.note}”</div>}
      {d.thankYou ? (
        <div className="vtc-thanks">
          <b>💛 {ownerName}:</b> {d.thankYou}
        </div>
      ) : canThank ? (
        open ? (
          <form
            style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setErr(null);
              try {
                await api(`/api/community/donations/${d.id}/thank`, { body: { message: msg } });
                onThanked();
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <input className="vtc-input" style={{ flex: "1 1 200px" }} value={msg} maxLength={THANKS_MAX} onChange={(e) => setMsg(e.target.value)} placeholder={`Thank ${d.name}…`} autoFocus required />
            <button className="vtc-btn vtc-btn--screen vtc-btn--sm" style={{ minHeight: 40 }} disabled={busy || !msg.trim()}>
              Send thanks
            </button>
            {err && <div className="vtc-error" style={{ width: "100%" }}>{err}</div>}
          </form>
        ) : (
          <button type="button" className="vtc-btn vtc-btn--ghost vtc-btn--sm" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>
            💛 Say thank you
          </button>
        )
      ) : null}
    </li>
  );
}
