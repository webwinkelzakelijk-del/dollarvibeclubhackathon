"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { Pill } from "@/components/ui/Pill";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { Toasts, useToasts } from "@/components/ui/Toast";
import type { LeadDTO } from "@/lib/business/server";
import type { RoomOption } from "./AnalyticsView";

export function LeadsInbox({
  room,
  initial,
  rooms,
  canReceive,
}: {
  room: { slug: string; name: string; demo: boolean };
  initial: LeadDTO[];
  rooms: RoomOption[];
  canReceive: boolean;
}) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [filter, setFilter] = useState<"all" | "new" | "contacted">("all");
  const [open, setOpen] = useState<string | null>(initial[0]?.id ?? null);
  const { toasts, push } = useToasts();
  const shown = useMemo(() => leads.filter((l) => filter === "all" || l.status === filter), [leads, filter]);
  const newCount = leads.filter((l) => l.status === "new").length;

  async function setStatus(l: LeadDTO, status: "new" | "contacted") {
    setLeads((ls) => ls.map((x) => (x.id === l.id ? { ...x, status } : x)));
    const res = await fetch(`/api/business/leads/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (!res.ok) {
      setLeads((ls) => ls.map((x) => (x.id === l.id ? { ...x, status: l.status } : x)));
      push((await res.json().catch(() => ({})))?.error ?? "Could not update", "coral");
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
      <header className="vt-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hp-label text-[#9FD8D1]">Leads</p>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            Inbox
            {newCount > 0 && <span className="grid h-7 min-w-7 place-items-center rounded-full bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-2 text-sm text-[#10151D]">{newCount}</span>}
          </h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">Messages visitors sent from the contact form on {room.name}&apos;s profile.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rooms.length > 1 && (
            <select
              aria-label="Room"
              value={room.slug}
              onChange={(e) => router.push(`/dashboard/leads?room=${encodeURIComponent(e.target.value)}`)}
              className="h-10 max-w-[220px] rounded-[3px] border border-white/10 bg-[#171D26] px-3 text-sm focus:outline-none"
            >
              {rooms.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                  {r.mine ? " (yours)" : r.demo ? " — demo" : ""}
                </option>
              ))}
            </select>
          )}
          <ButtonLink href={`/api/business/leads/export?room=${encodeURIComponent(room.slug)}`} variant="outline" external>
            Export CSV
          </ButtonLink>
        </div>
      </header>

      {room.demo && (
        <p className="mb-5 rounded-[3px] border border-dashed border-[#9FD8D1]/55 bg-[#9FD8D1]/[0.07] px-4 py-3 text-[13px] text-[#9FD8D1]">
          <b>Demo inbox.</b> Sample leads for a showcase storefront, flagged as demo and never mixed into real data.
        </p>
      )}
      {!room.demo && !canReceive && (
        <div className="mb-5 flex flex-col gap-3 rounded-[3px] border border-white/10 bg-[#171D26] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[#F4F1E9]/70">The contact form appears on your profile with Pro or Flagship.</span>
          <ButtonLink href="/dashboard/plan?plan=pro" size="sm">
            Upgrade to Pro
          </ButtonLink>
        </div>
      )}

      <div className="mb-3 flex gap-1 rounded-[3px] border border-white/10 bg-[#171D26] p-1 sm:w-fit" role="tablist">
        {(["all", "new", "contacted"] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cx("flex-1 rounded-[2px] px-3 py-1.5 text-xs font-semibold capitalize sm:flex-none", filter === f ? "bg-white/10 text-[#F4F1E9]" : "text-[#F4F1E9]/55 hover:text-[#F4F1E9]")}
          >
            {f} {f === "all" ? leads.length : leads.filter((l) => l.status === f).length}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-[3px] border border-dashed border-white/15 px-6 py-14 text-center">
          <p className="font-semibold">No messages yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[#F4F1E9]/55">When a visitor uses the form on your profile, the message lands here. You see new messages in this dashboard; no email is sent.</p>
        </div>
      ) : (
        <ul className="vt-ink divide-y divide-white/[0.06] overflow-hidden rounded-[3px] bg-[#171D26]">
          {shown.map((l) => {
            const expanded = open === l.id;
            return (
              <li key={l.id} className={cx("transition-colors", l.status === "new" && "bg-[#9FD8D1]/[0.03]")}>
                <button type="button" onClick={() => setOpen(expanded ? null : l.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5" aria-expanded={expanded}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#72C6BD]/12 text-sm font-semibold uppercase text-[#72C6BD]">{l.name.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={cx("truncate", l.status === "new" ? "font-semibold" : "text-[#F4F1E9]/85")}>{l.name}</span>
                      {l.status === "new" ? <Pill tone="amber" dot>New</Pill> : <Pill tone="muted">Contacted</Pill>}
                    </span>
                    <span className="block truncate text-[12.5px] text-[#F4F1E9]/50">{l.message || l.email}</span>
                  </span>
                  <span className="shrink-0 text-[12px] text-[#F4F1E9]/45">
                    <TimeAgo iso={l.createdAt} />
                  </span>
                </button>
                {expanded && (
                  <div className="vt-fade-up px-4 pb-4 sm:px-5 sm:pl-[68px]">
                    <p className="whitespace-pre-line rounded-[3px] border border-white/[0.07] bg-[#0C1017]/60 px-4 py-3 text-sm text-[#F4F1E9]/85">{l.message || "(no message)"}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ButtonLink href={`mailto:${l.email}?subject=${encodeURIComponent(`Re: your message to ${room.name}`)}`} variant="teal" size="sm" external>
                        Reply to {l.email}
                      </ButtonLink>
                      {l.status === "new" ? (
                        <Button size="sm" variant="outline" onClick={() => setStatus(l, "contacted")}>
                          Mark contacted
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setStatus(l, "new")}>
                          Mark as new
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Toasts toasts={toasts} />
    </div>
  );
}
