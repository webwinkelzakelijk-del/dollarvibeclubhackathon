"use client";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { SlotPicker, TierLegend, type Cell, type Occupied } from "@/components/admin/SlotPicker";
import { isProOrAbove, planById, plotTier, TIERS, type Plan, type PlanId } from "@/lib/business/plans";
import { PlanCards } from "./PlanCards";

export type PlanStateDTO = {
  plan: PlanId | null;
  subscription: { id: string; plan: PlanId; startedAt: string; customDomain: string | null; simulated: boolean } | null;
};
export type PlotDataDTO = {
  room: { slug: string; placed: boolean; gridX: number | null; gridY: number | null } | null;
  request: { x: number; y: number; size: number } | null;
  slots: { x: number; y: number; tier: string }[];
  occupied: Occupied[];
};

function FakeField({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <label className={className}>
      <span className="mb-1 block text-[11px] font-medium text-[#F4F1E9]/55">{label}</span>
      <input readOnly value={value} className="h-10 w-full rounded-lg border border-white/10 bg-[#0B0F15] px-3 font-mono text-sm tracking-wider text-[#F4F1E9]/90 focus:outline-none" />
    </label>
  );
}

function PlanCheckout({ plan, current, name, onClose, onDone }: { plan: Plan | null; current: PlanId | null; name: string; onClose: () => void; onDone: (s: PlanStateDTO) => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const charge = plan && !(plan.id === "starter" && current); // switching back to Starter costs nothing once listed
  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const started = Date.now();
      const res = await fetch("/api/business/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: plan.id }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error ?? "Checkout failed");
      await new Promise((r) => setTimeout(r, Math.max(0, 800 - (Date.now() - started))));
      onDone(j);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusy(false);
    }
  }
  const close = () => {
    if (busy) return;
    onClose();
    setTimeout(() => setDone(false), 200);
  };
  return (
    <Modal open={!!plan} onClose={close} labelledBy="plan-checkout-title">
      {plan &&
        (done ? (
          <div className="flex flex-col items-center px-6 pb-7 pt-10 text-center">
            <div className="vt-pop grid h-16 w-16 place-items-center rounded-full border border-[#72C6BD]/60 bg-[#72C6BD]/10">
              <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden>
                <path className="vt-check-draw" d="M10 21l7 7 14-15" fill="none" stroke="#72C6BD" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <h2 id="plan-checkout-title" className="mt-5 text-xl font-semibold">
              You&apos;re on {plan.name}
            </h2>
            <p className="mt-1.5 text-sm text-[#F4F1E9]/65">
              {isProOrAbove(plan.id) ? "Analytics, lead form, plot choice and your verified badge are on." : "Your listing stays on the map."}
            </p>
            <Button className="mt-6 w-full" size="lg" onClick={close}>
              Done
            </Button>
          </div>
        ) : (
          <div className="px-6 pb-6 pt-6">
            <div className="mb-4 mr-8 flex items-center gap-2 rounded-lg border border-dashed border-[#F2C06B]/60 bg-[#F2C06B]/10 px-3 py-2 text-[12px] font-semibold text-[#F2C06B]">
              Simulated checkout — no real money, no card is charged.
            </div>
            <h2 id="plan-checkout-title" className="text-xl font-semibold">
              {current ? `Switch to ${plan.name}` : `Start ${plan.name}`}
            </h2>
            <div className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-[#0B0F15]/70 px-4 py-3">
              <div>
                <p className="text-sm font-medium">Vibe Tribe {plan.name}</p>
                <p className="text-xs text-[#F4F1E9]/50">{plan.blurb}</p>
              </div>
              <p className="whitespace-nowrap text-lg font-semibold">
                {charge ? plan.price : "$0"}
                <span className="text-xs font-normal text-[#F4F1E9]/50"> {charge ? plan.cadence : ""}</span>
              </p>
            </div>
            {charge && (
              <div className="mt-4 grid grid-cols-6 gap-3">
                <FakeField label="Name on card" value={name} className="col-span-6" />
                <FakeField label="Card number" value="4242 4242 4242 4242" className="col-span-6" />
                <FakeField label="Expiry" value="12 / 34" className="col-span-3" />
                <FakeField label="CVC" value="123" className="col-span-3" />
              </div>
            )}
            {error && <p className="mt-3 rounded-lg border border-[#F08A7E]/50 bg-[#F08A7E]/10 px-3 py-2 text-sm text-[#F08A7E]">{error}</p>}
            <Button className="mt-5 w-full" size="lg" onClick={confirm} loading={busy}>
              {busy ? "Processing…" : charge ? `Pay ${plan.price} (simulated)` : `Switch to ${plan.name}`}
            </Button>
          </div>
        ))}
    </Modal>
  );
}

export function PlanPage({ initialPlan, initialPlot, preselect, name }: { initialPlan: PlanStateDTO; initialPlot: PlotDataDTO; preselect: PlanId | null; name: string }) {
  const [state, setState] = useState(initialPlan);
  const [plot, setPlot] = useState(initialPlot);
  const [checkout, setCheckout] = useState<Plan | null>(null);
  const [pick, setPick] = useState<Cell | null>(initialPlot.request ? [initialPlot.request.x, initialPlot.request.y] : null);
  const [saving, setSaving] = useState(false);
  const [domain, setDomain] = useState(initialPlan.subscription?.customDomain ?? "");
  const { toasts, push } = useToasts();
  const pro = isProOrAbove(state.plan);

  useEffect(() => {
    if (preselect && preselect !== initialPlan.plan) {
      const t = setTimeout(() => setCheckout(planById(preselect) ?? null), 250);
      return () => clearTimeout(t);
    }
  }, [preselect, initialPlan.plan]);

  async function refreshPlot() {
    const res = await fetch("/api/business/plot", { cache: "no-store" });
    if (res.ok) setPlot(await res.json());
  }

  async function savePlot(slot: Cell | null) {
    setSaving(true);
    try {
      const res = await fetch("/api/business/plot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error ?? "Could not save");
      setPlot((p) => ({ ...p, request: j.request }));
      push(slot ? `Requested plot (${slot[0]}, ${slot[1]}). A curator will confirm it when approving your room.` : "Plot request cleared.", "teal");
    } catch (e) {
      push(e instanceof Error ? e.message : "Could not save", "coral");
    } finally {
      setSaving(false);
    }
  }

  async function saveDomain() {
    setSaving(true);
    try {
      const res = await fetch("/api/business/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customDomain: domain.trim() || null }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.issues?.[0]?.message ?? j?.error ?? "Could not save");
      setState(j);
      push("Custom domain saved.", "teal");
    } catch (e) {
      push(e instanceof Error ? e.message : "Could not save", "coral");
    } finally {
      setSaving(false);
    }
  }

  const slots: Cell[] = plot.slots.map((s) => [s.x, s.y]);
  const requested: Cell | null = plot.request ? [plot.request.x, plot.request.y] : null;
  const pickTier = pick ? TIERS[plotTier(pick[0], pick[1])] : null;
  const current = planById(state.plan);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
      <header className="vt-fade-up mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Plan &amp; billing</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{current ? `You're on ${current.name}` : "Choose your plan"}</h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">
            {state.subscription
              ? `${current?.price}${current?.cadence} · since ${new Date(state.subscription.startedAt).toLocaleDateString()} · simulated billing`
              : current
                ? "$10 one-time listing paid (simulated)"
                : "Start with the $10 listing or go straight to Pro."}
          </p>
        </div>
        <span className="w-fit rounded-full border border-dashed border-[#F2C06B]/50 bg-[#F2C06B]/[0.07] px-3 py-1 text-[12px] font-medium text-[#F2C06B]">Simulated payments — no real money</span>
      </header>

      <PlanCards
        current={state.plan}
        action={(p, st) =>
          st === "current" ? (
            <Button variant="outline" size="lg" className="w-full" disabled>
              Current plan
            </Button>
          ) : (
            <Button variant={st === "upgrade" && p.recommended ? "primary" : st === "upgrade" ? "teal" : "outline"} size="lg" className="w-full" onClick={() => setCheckout(p)}>
              {st === "upgrade" ? (state.plan ? `Upgrade to ${p.name}` : `Choose ${p.name}`) : `Switch to ${p.name}`}
            </Button>
          )
        }
      />

      {/* Plot choice */}
      <section className="vt-ink mt-10 rounded-2xl bg-[#141C29] p-5 sm:p-6" aria-labelledby="plot-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Your plot</p>
            <h2 id="plot-title" className="mt-1 text-xl font-semibold tracking-tight">
              {plot.room?.placed ? "Your room is on the map" : "Choose where your room opens"}
            </h2>
          </div>
          <TierLegend />
        </div>
        {plot.room?.placed ? (
          <p className="mt-3 text-sm text-[#F4F1E9]/65">
            Placed at plot ({plot.room.gridX}, {plot.room.gridY}) — {TIERS[plotTier(plot.room.gridX!, plot.room.gridY!)].label}. Visit it at{" "}
            <a className="text-[#72C6BD] hover:underline" href={`/p/${plot.room.slug}`}>
              /p/{plot.room.slug}
            </a>
            .
          </p>
        ) : (
          <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="relative rounded-xl border border-white/[0.07] bg-[#0B0F15]/70 p-2">
              <SlotPicker
                slots={slots}
                occupied={plot.occupied}
                value={pro ? pick : null}
                onChange={(c) => pro && setPick(c)}
                requested={requested}
                footprint={state.plan === "flagship" ? 2 : 1}
                className="h-[260px] sm:h-[300px]"
              />
              {!pro && (
                <div className="absolute inset-0 grid place-items-center rounded-xl bg-[#0B0F15]/60 p-4 backdrop-blur-[2px]">
                  <div className="max-w-xs text-center">
                    <p className="font-semibold">Plot choice is part of Pro</p>
                    <p className="mt-1 text-[13px] text-[#F4F1E9]/60">On Starter a curator places your room on a standard plot.</p>
                    <Button className="mt-3" onClick={() => setCheckout(planById("pro") ?? null)}>
                      Upgrade to Pro
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-col justify-center gap-3">
              {pro ? (
                !plot.room ? (
                  <p className="text-sm text-[#F4F1E9]/65">Build your room first — your first draft creates it. Then pick a plot here and the curator sees it preselected.</p>
                ) : (
                  <>
                    <p className="text-sm text-[#F4F1E9]/65">Tap an open plot. The curator sees your choice preselected when approving your room{state.plan === "flagship" ? "; Flagship reserves the 2×2 lot it anchors" : ""}.</p>
                    {pick && pickTier && (
                      <div className="rounded-xl border px-4 py-3" style={{ borderColor: `${pickTier.color}55`, background: `${pickTier.color}0f` }}>
                        <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: pickTier.color }}>
                          {pickTier.label} plot · {pickTier.price}
                        </p>
                        <p className="mt-0.5 font-mono text-sm">
                          ({pick[0]}, {pick[1]}) <span className="font-sans text-[12px] text-[#F4F1E9]/50">· included with your plan</span>
                        </p>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Button onClick={() => savePlot(pick)} loading={saving} disabled={!pick || (requested?.[0] === pick[0] && requested?.[1] === pick[1])}>
                        {requested ? "Update request" : "Request this plot"}
                      </Button>
                      {requested && (
                        <Button variant="ghost" onClick={() => (setPick(null), savePlot(null))} disabled={saving}>
                          Clear
                        </Button>
                      )}
                      <Button variant="ghost" onClick={refreshPlot}>
                        Refresh
                      </Button>
                    </div>
                    {requested && (
                      <p className="text-[12.5px] text-[#72C6BD]">
                        Requested: plot ({requested[0]}, {requested[1]}) · {TIERS[plotTier(requested[0], requested[1])].label}
                      </p>
                    )}
                  </>
                )
              ) : (
                <ul className="space-y-1.5 text-[13px] text-[#F4F1E9]/65">
                  <li>Prime plots touch the Tribe Center plaza.</li>
                  <li>Central plots are one ring out.</li>
                  <li>Standard plots are further out and included with every plan.</li>
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {state.plan === "flagship" && (
        <section className="vt-ink mt-6 rounded-2xl bg-[#141C29] p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Flagship</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">Custom domain</h2>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">Point a domain at your room profile (DNS setup is simulated in this demo).</p>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              saveDomain();
            }}
          >
            <input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="visit.yourbusiness.com"
              aria-label="Custom domain"
              className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0B0F15] px-3 text-sm focus:border-[#72C6BD] focus:outline-none"
            />
            <Button type="submit" variant="teal" size="lg" loading={saving}>
              Save domain
            </Button>
          </form>
          <p className="mt-3 text-[12.5px] text-[#F4F1E9]/50">Also included: a plaza billboard slot and a stop on the sponsored tour — the curators schedule both with you.</p>
        </section>
      )}

      <p className="mt-8 text-center text-[13px] text-[#F4F1E9]/45">
        Comparing plans? <ButtonLink href="/pricing" variant="ghost" size="sm">See the pricing page</ButtonLink>
      </p>

      <PlanCheckout plan={checkout} current={state.plan} name={name} onClose={() => setCheckout(null)} onDone={(s) => (setState(s), refreshPlot())} />
      <Toasts toasts={toasts} />
    </div>
  );
}
