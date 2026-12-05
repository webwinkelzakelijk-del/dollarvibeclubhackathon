"use client";
import "./base.css";
import "./community.css";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../client";
import { POLL_OPTION_MAX, POLL_OPTIONS_MAX, POLL_OPTIONS_MIN, POLL_QUESTION_MAX, type PollData } from "../shared";

/** /dashboard/poll — owner creates / closes their room's poll and sees results. */
export function PollManager({ slug, live, initial }: { slug: string; live: boolean; initial: PollData | null }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const poll = initial?.poll ?? null;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      await api("/api/community/polls", { body: { question, options: options.filter((o) => o.trim()) } });
      setQuestion("");
      setOptions(["", ""]);
      setOk("Poll is live in your room!");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    setBusy(true);
    try {
      await api("/api/community/polls", { body: { action: "close" } });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!live && (
        <div className="vtc-panel" style={{ padding: 14, fontSize: 14 }}>
          Your room isn&apos;t on the map yet. You can prepare a poll now; visitors will see it once an admin approves your room.
        </div>
      )}
      {poll && (
        <section className="vtc-panel" style={{ padding: 18, display: "grid", gap: 12 }}>
          <div className="vtc-row" style={{ justifyContent: "space-between" }}>
            <span className="vtc-sim" style={poll.status === "open" ? undefined : { background: "var(--vtc-shadow)", color: "var(--vtc-line)" }}>
              {poll.status === "open" ? "Live now" : "Closed"}
            </span>
            {live && (
              <a className="vtc-link" style={{ fontSize: 13 }} href={`/p/${slug}?tab=poll`}>
                View in room →
              </a>
            )}
          </div>
          <div style={{ fontSize: 20, fontWeight: 750 }}>{poll.question}</div>
          <ul className="vtc-options">
            {poll.options.map((o, i) => {
              const pct = initial!.total ? initial!.counts[i] / initial!.total : 0;
              return (
                <li key={i}>
                  <div className="vtc-opt" style={{ cursor: "default" }}>
                    <span className="vtc-opt-fill" style={{ transform: `scaleX(${pct})` }} />
                    <span className="vtc-opt-label">{o}</span>
                    <span className="vtc-opt-pct">
                      {initial!.counts[i]} · {Math.round(pct * 100)}%
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="vtc-row" style={{ justifyContent: "space-between" }}>
            <span className="vtc-muted" style={{ fontSize: 13 }}>
              {initial!.total} vote{initial!.total === 1 ? "" : "s"}
            </span>
            {poll.status === "open" && (
              <button type="button" className="vtc-btn vtc-btn--sm" onClick={close} disabled={busy}>
                Close poll
              </button>
            )}
          </div>
        </section>
      )}
      <form className="vtc-panel" style={{ padding: 18, display: "grid", gap: 12 }} onSubmit={create}>
        <div style={{ fontWeight: 750, fontSize: 18 }}>{poll?.status === "open" ? "Replace with a new poll" : "New poll"}</div>
        <label style={{ display: "grid", gap: 6 }}>
          <span className="vtc-muted" style={{ fontSize: 13 }}>
            Question
          </span>
          <input className="vtc-input" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={POLL_QUESTION_MAX} required placeholder="Which feature should I build next?" />
        </label>
        <div style={{ display: "grid", gap: 8 }}>
          <span className="vtc-muted" style={{ fontSize: 13 }}>
            Options ({POLL_OPTIONS_MIN}–{POLL_OPTIONS_MAX})
          </span>
          {options.map((o, i) => (
            <div key={i} className="vtc-row" style={{ flexWrap: "nowrap" }}>
              <input
                className="vtc-input"
                value={o}
                maxLength={POLL_OPTION_MAX}
                placeholder={`Option ${i + 1}`}
                required={i < POLL_OPTIONS_MIN}
                onChange={(e) => setOptions((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))}
              />
              {options.length > POLL_OPTIONS_MIN && (
                <button type="button" className="vtc-iconbtn" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions((cur) => cur.filter((_, j) => j !== i))}>
                  ✕
                </button>
              )}
            </div>
          ))}
          {options.length < POLL_OPTIONS_MAX && (
            <button type="button" className="vtc-btn vtc-btn--ghost vtc-btn--sm" style={{ justifySelf: "start" }} onClick={() => setOptions((cur) => [...cur, ""])}>
              + Add option
            </button>
          )}
        </div>
        {err && <div className="vtc-error">{err}</div>}
        {ok && <div style={{ color: "var(--vtc-screen)" }}>{ok}</div>}
        <button className="vtc-btn vtc-btn--sign" style={{ justifySelf: "start", minHeight: 44 }} disabled={busy} type="submit">
          {poll?.status === "open" ? "Replace poll" : "Publish poll"}
        </button>
      </form>
    </>
  );
}
