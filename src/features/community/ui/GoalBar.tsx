"use client";
import { useEffect, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { cellTop } from "@/lib/iso";
import { api, fmt, loginHref } from "../client";
import type { Goal } from "../shared";
import { loadSummary, loadWallet, setGoal, setWalletBalance, useCommunity } from "../store";
import { Coin } from "./Coin";
import { CELEBRATE_EVENT } from "./SkyLayer";

const AMOUNTS = [5, 10, 25, 50];

export function GoalBar() {
  const world = useWorld();
  const { summary, wallet } = useCommunity();
  const goal = summary?.goal ?? null;
  const viewer = world.viewer;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [top, setTop] = useState<{ name: string; total: number }[]>([]);
  const [plus, setPlus] = useState<{ key: number; n: number } | null>(null);
  const [adminForm, setAdminForm] = useState(false);
  const prev = useRef<number | null>(null);

  useEffect(() => {
    void loadWallet(viewer?.id ?? null);
  }, [viewer?.id]);

  useEffect(() => {
    if (!goal) return;
    if (prev.current !== null && goal.raised > prev.current) setPlus({ key: Date.now(), n: goal.raised - prev.current });
    prev.current = goal.raised;
  }, [goal]);

  useEffect(() => {
    if (!open || !goal) return;
    api<{ top: { name: string; total: number }[] }>("/api/community/goal")
      .then((r) => setTop(r.top))
      .catch(() => {});
  }, [open, goal?.id, goal?.raised]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!goal) return null;
  const pct = Math.min(1, goal.raised / goal.target);
  const reached = goal.status === "reached";

  async function give(amount: number) {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ goal: Goal; balance: number; reached: boolean }>("/api/community/goal/contribute", { body: { amount } });
      setGoal(r.goal);
      setWalletBalance(r.balance);
      if (!r.reached) world.toast(`You pooled ${amount} Vibe coins (simulated) into the goal ✦`, { tone: "success" });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function seeFountain() {
    const c = cellTop(1, 1);
    world.camera.panTo(c.x, c.y, { animate: true });
    window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail: { title: goal!.title, target: goal!.target } }));
  }

  return (
    <section className="vtc-panel vtc-goal" aria-label="Community goal" style={{ position: "relative" }}>
      {plus && (
        <span key={plus.key} className="vtc-plus">
          +{fmt(plus.n)}
        </span>
      )}
      <button type="button" className="vtc-goal-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Coin size={18} />
        <span className="vtc-goal-title">{reached ? `✦ ${goal.title} — reached!` : goal.title}</span>
        <span className="vtc-goal-nums">
          {fmt(goal.raised)}/{fmt(goal.target)}
        </span>
        <span aria-hidden style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .2s", fontSize: 11 }}>
          ▲
        </span>
      </button>
      <div
        className="vtc-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={goal.raised}
        aria-label={`${goal.title}: ${goal.raised} of ${goal.target} coins`}
      >
        <div className={`vtc-bar-fill${reached ? " vtc-reached" : ""}`} style={{ transform: `scaleX(${pct})` }}>
          <div className="vtc-bar-shine" />
        </div>
      </div>
      {open && (
        <div className="vtc-goal-body">
          <div className="vtc-row vtc-muted" style={{ fontSize: 12 }}>
            Community goal · pool <b style={{ color: "var(--vtc-sign)" }}>Vibe coins</b> <span className="vtc-sim">simulated</span>
          </div>
          {reached ? (
            <div className="vtc-row">
              <button type="button" className="vtc-btn vtc-btn--screen vtc-btn--sm" onClick={seeFountain}>
                See the fountain ✦
              </button>
            </div>
          ) : viewer ? (
            <>
              <div className="vtc-row">
                {AMOUNTS.map((a) => (
                  <button key={a} type="button" className="vtc-chip" disabled={busy || (wallet ? wallet.balance < a : false)} onClick={() => give(a)}>
                    <Coin size={14} /> {a}
                  </button>
                ))}
              </div>
              <div className="vtc-row vtc-muted" style={{ fontSize: 12 }}>
                Wallet: <b style={{ color: "var(--vtc-line)" }}>{wallet ? fmt(wallet.balance) : "…"}</b> coins
                {wallet?.canRefill && <RefillButton />}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13 }}>
              <a className="vtc-link" href={loginHref()}>
                Sign in
              </a>{" "}
              to pool coins — every member gets 100 free demo coins.
            </div>
          )}
          {err && <div className="vtc-error">{err}</div>}
          {top.length > 0 && (
            <div style={{ fontSize: 12 }} className="vtc-muted">
              Top poolers: {top.map((t) => `${t.name} (${fmt(t.total)})`).join(" · ")}
            </div>
          )}
          {viewer?.role === "admin" &&
            (adminForm ? (
              <NewGoalForm onDone={() => setAdminForm(false)} />
            ) : (
              <button type="button" className="vtc-btn vtc-btn--ghost vtc-btn--sm" style={{ justifySelf: "start" }} onClick={() => setAdminForm(true)}>
                Admin: start a new goal
              </button>
            ))}
        </div>
      )}
    </section>
  );
}

export function RefillButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="vtc-btn vtc-btn--ghost vtc-btn--sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ wallet: { balance: number } }>("/api/community/wallet", { method: "POST", body: {} });
          setWalletBalance(r.wallet.balance);
        } catch {}
        setBusy(false);
      }}
    >
      +50 free demo coins
    </button>
  );
}

function NewGoalForm({ onDone }: { onDone: () => void }) {
  const world = useWorld();
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("1000");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      style={{ display: "grid", gap: 6 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        try {
          const r = await api<{ goal: Goal }>("/api/community/goal", { body: { title, target: Number(target) } });
          setGoal(r.goal);
          void loadSummary(true);
          world.toast("New community goal started", { tone: "success" });
          onDone();
        } catch (e) {
          setErr((e as Error).message);
        }
      }}
    >
      <input className="vtc-input" placeholder="Goal title (replaces the active goal)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
      <div className="vtc-row">
        <input className="vtc-input" style={{ width: 120 }} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ""))} aria-label="Target coins" />
        <button className="vtc-btn vtc-btn--sign vtc-btn--sm" type="submit">
          Start goal
        </button>
        <button className="vtc-btn vtc-btn--ghost vtc-btn--sm" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
      {err && <div className="vtc-error">{err}</div>}
    </form>
  );
}
