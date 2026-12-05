"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { availabilityShort, LIMITS, type AvailabilityStatus } from "../../types";
import { api } from "../store";
import type { Ctx } from "./ShowcaseDashboard";
import { Field, input, Section, TagInput } from "./ui";

const OPTIONS: { v: AvailabilityStatus; label: string; hint: string; dot: string }[] = [
  { v: "available", label: "Available", hint: "Open for new work", dot: "#72C6BD" },
  { v: "booked", label: "Booked until…", hint: "Busy until a date", dot: "#5FB6FF" },
  { v: "hiring", label: "Hiring", hint: "You're looking for people", dot: "#9DB4FF" },
  { v: "closed", label: "Not taking work", hint: "Hides the pill", dot: "#6E7FA6" },
];

export function AvailabilitySection({ ctx }: { ctx: Ctx }) {
  const { data, q, reload, toast } = ctx;
  const a = data.availability;
  const [f, setF] = useState({
    status: (a?.status ?? "available") as AvailabilityStatus,
    bookedUntil: a?.bookedUntil ?? "",
    services: a?.services ?? [],
    rate: a?.rate ?? "",
    bookingUrl: a?.bookingUrl ?? "",
    responseTime: a?.responseTime ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/showcase/availability${q}`, { method: "PUT", json: { ...f, bookingUrl: f.bookingUrl || null, bookedUntil: f.bookedUntil || null } });
      toast(f.status === "closed" ? "Saved — the map pill is hidden" : "Availability saved — it's on the map now");
      void reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    try {
      await api(`/api/showcase/availability${q}`, { method: "DELETE" });
      toast("Availability removed");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };
  const opt = OPTIONS.find((o) => o.v === f.status)!;

  return (
    <Section id="availability" title="Availability for work" sub="For freelancers and agencies: a small pill on your building on the map, and a Hire / Book a call button on your profile.">
      <form onSubmit={save} className="grid gap-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Status">
          {OPTIONS.map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={f.status === o.v}
              onClick={() => setF({ ...f, status: o.v })}
              className={`rounded-[3px] border p-3 text-left transition-colors ${f.status === o.v ? "border-[#5FB6FF]/70 bg-[#5FB6FF]/[0.06]" : "border-white/10 hover:border-white/25"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: o.dot }} />
                {o.label}
              </span>
              <span className="mt-0.5 block text-xs text-[#DCE6FF]/50">{o.hint}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {f.status === "booked" && (
            <Field label="Booked until">
              <input className={input} type="date" value={f.bookedUntil} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, bookedUntil: e.target.value })} />
            </Field>
          )}
          <Field label={`Services (max ${LIMITS.services})`} className="sm:col-span-2">
            <TagInput value={f.services} onChange={(services) => setF({ ...f, services })} max={LIMITS.services} placeholder="Landing pages, MVP builds, AI agents" />
          </Field>
          <Field label="Rate range">
            <input className={input} value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} maxLength={60} placeholder="€80–120/h or from $3k per project" />
          </Field>
          <Field label="Response time">
            <input className={input} value={f.responseTime} onChange={(e) => setF({ ...f, responseTime: e.target.value })} maxLength={40} placeholder="within 24h" />
          </Field>
          <Field label="Booking link" hint="Calendly, Cal.com, SavvyCal… shown as “Book a call”" className="sm:col-span-2">
            <input className={input} value={f.bookingUrl} onChange={(e) => setF({ ...f, bookingUrl: e.target.value })} maxLength={600} placeholder="https://cal.com/you/intro" inputMode="url" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            Save availability
          </Button>
          {a && (
            <Button variant="ghost" onClick={clear}>
              Remove
            </Button>
          )}
          {f.status !== "closed" && (
            <span className="inline-flex items-center gap-2 text-xs text-[#DCE6FF]/50">
              On the map:
              <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full border border-white/25 bg-[#020814] px-2.5 text-[11px] font-semibold text-[#DCE6FF]">
                <span className="h-[7px] w-[7px] rounded-full" style={{ background: opt.dot }} />
                {availabilityShort(f.status, f.bookedUntil || null)}
              </span>
            </span>
          )}
          {err && <p className="w-full text-sm text-[#F08A7E]">{err}</p>}
        </div>
      </form>
    </Section>
  );
}
