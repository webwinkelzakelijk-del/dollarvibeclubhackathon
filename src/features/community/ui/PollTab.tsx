"use client";
import "./base.css";
import "./community.css";
import { useCallback, useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { api, getClientId, timeAgo } from "../client";
import type { PollData } from "../shared";

export function PollTab({ room }: RoomProps) {
  const world = useWorld();
  const [data, setData] = useState<PollData | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api<PollData>(`/api/community/polls?room=${encodeURIComponent(room.slug)}&clientId=${encodeURIComponent(getClientId())}`)
      .then(setData)
      .catch(() => setData({ poll: null, counts: [], total: 0, myVote: null }));
  }, [room.slug]);
  useEffect(load, [load, world.viewer?.id]);

  useEffect(
    () =>
      world.onWorldEvent((e) => {
        if (e.payload.roomSlug !== room.slug) return;
        if (e.type === "community.poll_vote")
          setData((d) => (d?.poll && d.poll.id === e.payload.pollId ? { ...d, counts: e.payload.counts as number[], total: Number(e.payload.total) || 0 } : d));
        else if (e.type === "community.poll_created" || e.type === "community.poll_closed") load();
      }),
    [world, room.slug, load],
  );

  async function vote(i: number) {
    if (!data?.poll) return;
    setBusy(true);
    setErr(null);
    setData({ ...data, myVote: i, counts: data.counts.map((c, j) => (j === i ? c + 1 : c)), total: data.total + 1 }); // optimistic
    try {
      setData(await api<PollData>("/api/community/polls/vote", { body: { room: room.slug, pollId: data.poll.id, option: i, clientId: getClientId() } }));
    } catch (e) {
      setErr((e as Error).message);
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="vtc-root vtc-tab vtc-muted">Loading poll…</div>;
  if (!data.poll)
    return (
      <div className="vtc-root vtc-tab">
        <div className="vtc-empty vtc-muted">
          {room.profile.ownerName} hasn&apos;t asked visitors anything yet.
          <div style={{ fontSize: 12, marginTop: 6 }}>
            Room owners: ask a question at{" "}
            <a className="vtc-link" href="/dashboard/poll">
              /dashboard/poll
            </a>{" "}
            or with your agent (MCP tool <code>create_poll</code>).
          </div>
        </div>
      </div>
    );

  const { poll, counts, total, myVote } = data;
  const showResults = myVote !== null || poll.status === "closed";
  const lead = Math.max(...counts);
  return (
    <div className="vtc-root vtc-tab">
      <div>
        <div className="vtc-row vtc-muted" style={{ fontSize: 12, marginBottom: 6 }}>
          <span className="vtc-sim" style={{ background: poll.status === "open" ? "var(--vtc-screen)" : "var(--vtc-shadow)", color: poll.status === "open" ? undefined : "var(--vtc-line)" }}>
            {poll.status === "open" ? "Live poll" : "Closed"}
          </span>
          asked by {room.profile.ownerName} · {timeAgo(poll.createdAt)}
        </div>
        <h3 className="vtc-poll-q">{poll.question}</h3>
      </div>
      <ul className="vtc-options">
        {poll.options.map((o, i) => {
          const pct = total ? counts[i] / total : 0;
          return (
            <li key={i}>
              <button
                type="button"
                className={`vtc-opt${myVote === i ? " vtc-mine" : ""}`}
                disabled={busy || showResults}
                onClick={() => vote(i)}
                aria-label={showResults ? `${o}: ${Math.round(pct * 100)}%` : `Vote for ${o}`}
              >
                <span className="vtc-opt-fill" style={{ transform: `scaleX(${showResults ? pct : 0})` }} />
                <span className="vtc-opt-label">
                  {o}
                  {myVote === i && <span style={{ color: "var(--vtc-sign)", fontSize: 12, marginLeft: 8 }}>✓ your vote</span>}
                  {showResults && counts[i] === lead && lead > 0 && <span className="vtc-lead">Leading</span>}
                </span>
                {showResults && <span className="vtc-opt-pct">{Math.round(pct * 100)}%</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="vtc-muted" style={{ fontSize: 13 }}>
        {total} vote{total === 1 ? "" : "s"}
        {!showResults && " · tap an option to vote (one vote each) and see live results"}
        {showResults && poll.status === "open" && " · results update live"}
      </div>
      {err && <div className="vtc-error">{err}</div>}
    </div>
  );
}
