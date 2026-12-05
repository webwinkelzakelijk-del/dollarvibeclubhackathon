"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { TimeAgo } from "@/components/ui/TimeAgo";
import type { TestimonialDTO } from "../../types";
import { api } from "../store";
import type { Ctx } from "./ShowcaseDashboard";
import { area, Field, input, Section } from "./ui";

function Quote({ t }: { t: TestimonialDTO }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-[#F4F1E9]/90">“{t.quote}”</p>
      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-[#F4F1E9]/60">
        <strong className="text-[#F4F1E9]">{t.name}</strong>
        {[t.role, t.company].filter(Boolean).join(" · ")}
        {t.rating ? <span className="text-[#F2C06B]">{"★".repeat(t.rating)}</span> : null}
        <span className="text-[#F4F1E9]/40">
          · <TimeAgo iso={t.createdAt} />
        </span>
      </p>
    </div>
  );
}

export function TestimonialsSection({ ctx }: { ctx: Ctx }) {
  const { data, q, reload, toast } = ctx;
  const [f, setF] = useState({ name: "", role: "", company: "", quote: "", rating: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const decide = async (t: TestimonialDTO, status: "approved" | "rejected") => {
    try {
      await api(`/api/showcase/testimonials/${t.id}`, { method: "PATCH", json: { status } });
      toast(status === "approved" ? `Published ${t.name}'s testimonial` : "Testimonial hidden");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };
  const del = async (t: TestimonialDTO) => {
    if (!confirm(`Delete ${t.name}'s testimonial?`)) return;
    try {
      await api(`/api/showcase/testimonials/${t.id}`, { method: "DELETE" });
      toast("Testimonial deleted");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/showcase/testimonials${q}`, { method: "POST", json: { ...f, rating: f.rating ? Number(f.rating) : null } });
      toast("Testimonial published");
      setF({ name: "", role: "", company: "", quote: "", rating: "" });
      void reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      id="testimonials"
      title="Testimonials"
      badge={data.pending.length > 0 ? <Pill tone="amber" dot>{data.pending.length} waiting</Pill> : undefined}
      sub="Visitors can send you a testimonial from your profile; nothing shows until you approve it. You can also add quotes you have permission to publish."
    >
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/55">Waiting for your approval</h3>
      {data.pending.length ? (
        <ul className="mb-6 space-y-2.5">
          {data.pending.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 rounded-2xl border border-[#F2C06B]/25 bg-[#F2C06B]/[0.04] p-4 sm:flex-row sm:items-start">
              <Quote t={t} />
              <span className="flex shrink-0 gap-1.5">
                <Button size="sm" variant="teal" onClick={() => decide(t, "approved")}>
                  Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => decide(t, "rejected")}>
                  Hide
                </Button>
                <Button size="sm" variant="danger" onClick={() => del(t)} aria-label={`Delete ${t.name}'s testimonial`}>
                  ×
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-6 rounded-xl border border-dashed border-white/10 px-4 py-3 text-sm text-[#F4F1E9]/50">No visitor testimonials waiting.</p>
      )}

      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/55">Published ({data.testimonials.length})</h3>
      {data.testimonials.length > 0 && (
        <ul className="mb-6 space-y-2.5">
          {data.testimonials.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-[#0F151F] p-4 sm:flex-row sm:items-start">
              <Quote t={t} />
              <span className="flex shrink-0 items-center gap-1.5">
                <Pill tone={t.source === "visitor" ? "teal" : "muted"}>{t.source === "visitor" ? "From a visitor" : "Curated"}</Pill>
                <Button size="sm" variant="danger" onClick={() => del(t)}>
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="grid gap-3 rounded-2xl border border-dashed border-white/15 p-3 sm:grid-cols-3 sm:p-4">
        <Field label="Name *">
          <input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} required />
        </Field>
        <Field label="Role">
          <input className={input} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} maxLength={60} placeholder="Founder" />
        </Field>
        <Field label="Company">
          <input className={input} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} maxLength={60} />
        </Field>
        <Field label="Quote *" className="sm:col-span-2">
          <textarea className={area} value={f.quote} onChange={(e) => setF({ ...f, quote: e.target.value })} minLength={12} maxLength={600} rows={3} required />
        </Field>
        <Field label="Rating">
          <select className={input} value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })}>
            <option value="">No rating</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {"★".repeat(n)} ({n})
              </option>
            ))}
          </select>
        </Field>
        {err && <p className="text-sm text-[#F08A7E] sm:col-span-3">{err}</p>}
        <div className="sm:col-span-3">
          <Button type="submit" variant="outline" loading={busy}>
            Add curated testimonial
          </Button>
        </div>
      </form>
    </Section>
  );
}
