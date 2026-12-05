"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { fmtDay, type MilestoneDTO } from "../../types";
import { api } from "../store";
import type { Ctx } from "./ShowcaseDashboard";
import { area, Field, input, Section } from "./ui";

const today = () => new Date().toISOString().slice(0, 10);

export function MilestonesSection({ ctx }: { ctx: Ctx }) {
  const { data, q, reload, toast } = ctx;
  const [f, setF] = useState({ title: "", date: today(), body: "", url: "", share: data.canShareMilestones });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ milestone: MilestoneDTO & { shareResult?: string } }>(`/api/showcase/milestones${q}`, {
        method: "POST",
        json: { title: f.title, date: f.date, body: f.body, url: f.url || null, share: f.share },
      });
      toast(r.milestone.shareResult ?? "Milestone added to your timeline");
      setF({ title: "", date: today(), body: "", url: "", share: data.canShareMilestones });
      void reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const share = async (m: MilestoneDTO) => {
    try {
      const r = await api<{ ok: boolean; message: string }>(`/api/showcase/milestones/${m.id}/share`, { method: "POST" });
      toast(r.message, r.ok ? "teal" : "amber");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };
  const del = async (m: MilestoneDTO) => {
    if (!confirm(`Remove “${m.title}”?`)) return;
    try {
      await api(`/api/showcase/milestones/${m.id}`, { method: "DELETE" });
      toast("Milestone removed");
      void reload();
    } catch (e) {
      toast((e as Error).message, "coral");
    }
  };

  return (
    <Section id="milestones" title="Milestones" sub="A dated timeline on your profile: shipped v1, 100 users, first customer… Share one and your followers get it as a room update.">
      <form onSubmit={add} className="grid gap-3 rounded-[3px] border border-dashed border-white/15 p-3 sm:grid-cols-[1fr_180px] sm:p-4">
        <Field label="What happened *">
          <input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={100} required placeholder="First paying customer" />
        </Field>
        <Field label="Date *">
          <input className={input} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </Field>
        <Field label="Details" className="sm:col-span-2">
          <textarea className={area} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={500} rows={2} placeholder="Optional — a sentence or two" />
        </Field>
        <Field label="Link">
          <input className={input} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={600} placeholder="https://…" inputMode="url" />
        </Field>
        <label className="flex items-end gap-2 pb-3 text-sm text-[#DCE6FF]/80">
          <input type="checkbox" checked={f.share} onChange={(e) => setF({ ...f, share: e.target.checked })} className="h-4 w-4 accent-[#5FB6FF]" disabled={!data.canShareMilestones} />
          Share with followers
        </label>
        {err && <p className="text-sm text-[#F08A7E] sm:col-span-2">{err}</p>}
        <div className="sm:col-span-2">
          <Button type="submit" loading={busy}>
            Add milestone
          </Button>
        </div>
      </form>
      {data.milestones.length > 0 && (
        <ol className="mt-4 divide-y divide-white/[0.06] rounded-[3px] border border-white/[0.07] bg-[#0F151F]">
          {data.milestones.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
              <span className="w-28 shrink-0 font-mono text-[12.5px] text-[#DCE6FF]/55">{fmtDay(m.date)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  {m.title}
                  {m.isDemo && <Pill tone="muted">Demo</Pill>}
                  {m.shared && <Pill tone="teal">Shared</Pill>}
                </span>
                {m.body && <span className="block truncate text-[13px] text-[#DCE6FF]/55">{m.body}</span>}
              </span>
              <span className="flex gap-1.5">
                {!m.shared && data.canShareMilestones && (
                  <Button size="sm" variant="outline" onClick={() => share(m)}>
                    Share
                  </Button>
                )}
                <Button size="sm" variant="danger" onClick={() => del(m)}>
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
