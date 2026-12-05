"use client";
/* eslint-disable @next/next/no-img-element -- art is served from /api/art/<id> */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Pill, StatusPill } from "@/components/ui/Pill";
import { cx } from "@/components/ui/cx";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { usePoll, useWorldEvents } from "@/components/ui/useWorldEvents";
import { SOURCE_LABEL, type QueueItemDTO, type ReviewedItemDTO } from "@/components/dashboard/dto";
import { brandColor, DevicePreviews, ProfileCard, RoomTile } from "@/components/dashboard/RoomPreview";
import { SlotPicker, TierLegend, type Cell, type Occupied } from "./SlotPicker";
import { cellToTerrace, rankOpenCells, terraceLabel } from "@/lib/terraces";
import { plotTier, TIERS } from "@/lib/business/plans";

/* ------------------------------- sound ---------------------------------- */

let audioCtx: AudioContext | null = null;
function tone(freqs: number[], step = 0.11, gain = 0.06) {
  try {
    audioCtx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const ctx = audioCtx;
    if (ctx.state === "suspended") ctx.resume();
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = ctx.currentTime + i * step;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.55);
    });
  } catch {}
}
const chimeNew = () => tone([880, 1318.5]);
const chimeApprove = () => tone([523.25, 659.25, 783.99, 1046.5], 0.09, 0.07);

/* ------------------------------ queue card ------------------------------- */

const QUICK_NOTES: string[] = [
  "The mainframe hotspot doesn't line up with the screen in the art.",
  "Art spills outside the floor diamond — keep the four floor edges clear.",
  "Please add a dated user or sales count to the profile.",
  "The CTA link doesn't work — please check the URL.",
];

type Phase = { kind: "idle" } | { kind: "approved"; slot: Cell | null } | { kind: "sent_back" };

function QueueCard({
  item,
  highlight,
  slots,
  occupied,
  onApproved,
  onSentBack,
  onLeaving,
  notify,
  defaultPreview,
}: {
  item: QueueItemDTO;
  highlight: boolean;
  slots: Cell[];
  occupied: Occupied[];
  onApproved: (item: QueueItemDTO, slot: Cell | null) => void;
  onSentBack: (item: QueueItemDTO, note: string) => void;
  onLeaving: (versionId: string) => void;
  notify: (msg: React.ReactNode, tone?: "teal" | "amber" | "coral") => void;
  defaultPreview: boolean;
}) {
  const { room, version: v, owner } = item;
  const isNew = room.gridX == null;
  const [slot, setSlot] = useState<Cell | null>(null);
  const isOpen = (c: Cell | null | undefined): c is Cell => !!c && slots.some(([x, y]) => x === c[0] && y === c[1]);
  const requested: Cell | null = item.plotRequest ? [item.plotRequest.x, item.plotRequest.y] : null;
  // terrace mall: the default pick is the next storefront (lowest level, premium spots flagged), not just the first open cell
  const nextUnit: Cell | null = slots.length ? (rankOpenCells(slots)[0]?.cell ?? slots[0]) : null;
  const chosen: Cell | null = isNew ? (isOpen(slot) ? slot : isOpen(requested) ? requested : nextUnit) : null;
  const chosenUnit = chosen ? cellToTerrace(chosen[0], chosen[1]) : null;
  const chosenTier = chosen ? TIERS[plotTier(chosen[0], chosen[1])] : null;
  const isRequested = !!chosen && !!requested && chosen[0] === requested[0] && chosen[1] === requested[1];
  const [busy, setBusy] = useState<"approve" | "send" | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState(defaultPreview);

  async function approve() {
    setBusy("approve");
    try {
      const res = await fetch(`/api/admin/versions/${v.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(chosen ? { slot: chosen } : {}),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error ?? "Approve failed");
      onLeaving(v.id);
      const placed: Cell | null = j.room?.gridX != null ? [j.room.gridX, j.room.gridY] : null;
      setPhase({ kind: "approved", slot: placed });
      chimeApprove();
      setTimeout(() => onApproved(item, placed), 1900);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Approve failed", "coral");
      setBusy(null);
    }
  }

  async function sendBack() {
    setBusy("send");
    try {
      const res = await fetch(`/api/admin/versions/${v.id}/request-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.issues?.[0]?.message ?? j?.error ?? "Could not send back");
      onLeaving(v.id);
      setPhase({ kind: "sent_back" });
      setTimeout(() => onSentBack(item, note), 900);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not send back", "coral");
      setBusy(null);
    }
  }

  const leaving = phase.kind !== "idle";

  return (
    <li
      id={`q-${v.id}`}
      className={cx(
        "vt-fade-up vt-ink relative scroll-mt-24 overflow-hidden rounded-[3px] bg-[#171D26]",
        highlight && "vt-highlight",
        phase.kind === "approved" && "!border-[#72C6BD]",
        phase.kind === "sent_back" && "vt-collapse",
      )}
    >
      {/* header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#F4F1E9]/10 px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-lg font-semibold">{v.profile.name}</h3>
            <span className="font-mono text-sm text-[#F4F1E9]/55">v{v.version}</span>
            <Pill tone="muted">{SOURCE_LABEL[v.source]}</Pill>
            {item.plan && item.plan !== "starter" && (
              <Pill tone="teal">
                <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
                  <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {item.plan === "flagship" ? "Flagship" : "Pro"}
              </Pill>
            )}
            {isNew ? (
              <Pill tone="amber">New room</Pill>
            ) : (
              <Pill tone="teal">
                Update · live v{item.liveVersion ?? "?"} at ({room.gridX}, {room.gridY})
              </Pill>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] text-[#F4F1E9]/55">
            by <span className="text-[#F4F1E9]/85">{owner?.displayName ?? "unknown"}</span>
            {owner && <span className="font-mono"> @{owner.username}</span>} · submitted <TimeAgo iso={v.submittedAt} />
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setPreview((p) => !p)}>
          {preview ? "Hide device previews" : "Desktop + phone preview"}
        </Button>
      </div>

      {/* tile + full profile */}
      <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[260px_minmax(0,1fr)]">
        <div className="self-start rounded-[3px] border border-[#F4F1E9]/10 bg-[#0C1017]/70 p-4">
          <RoomTile artUrl={v.artUrl} mainframe={v.mainframe} alt={`${v.profile.name} room art`} brand={brandColor(v.profile)} />
          <p className="mt-2 text-center text-[11px] text-[#F4F1E9]/45">
            Mainframe box {Math.round(v.mainframe.x)},{Math.round(v.mainframe.y)} · {Math.round(v.mainframe.w)}×{Math.round(v.mainframe.h)}
          </p>
        </div>
        <div className="max-h-[440px] overflow-y-auto rounded-[3px] border border-[#9FD8D1]/25 bg-[#10151d] [scrollbar-width:thin]">
          <ProfileCard profile={v.profile} />
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#9FD8D1]/15 bg-[#0C1017] px-5 py-3 font-mono text-[11px] text-[#F4F1E9]/55">
            <span>CTA → {v.profile.cta.url}</span>
            {v.profile.website && <span>web → {v.profile.website}</span>}
          </div>
        </div>
      </div>

      {preview && (
        <div className="vt-fade-up border-t border-[#F4F1E9]/10 bg-[#0C1017]/40 p-4 sm:p-5">
          <DevicePreviews artUrl={v.artUrl} mainframe={v.mainframe} profile={v.profile} slug={room.slug} />
        </div>
      )}

      {/* actions */}
      <div className="grid gap-5 border-t border-[#F4F1E9]/10 p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="hp-label text-[#9FD8D1]">{isNew ? "Choose a plot" : "Placement"}</p>
          {isNew ? (
            slots.length ? (
              <>
                <div className="mt-2 rounded-[3px] border border-[#F4F1E9]/10 bg-[#0C1017]/70 p-2">
                  <SlotPicker
                    slots={slots}
                    occupied={occupied}
                    value={chosen}
                    onChange={setSlot}
                    requested={requested}
                    footprint={item.plotRequest?.size ?? 1}
                    className="h-[240px]"
                  />
                </div>
                <TierLegend className="mt-2" compact />
                <p className="mt-2 text-[12.5px] text-[#F4F1E9]/60">
                  {chosenTier && (
                    <span className="mr-1.5 inline-flex items-center border px-2 py-0.5 text-[11px] font-semibold" style={{ borderColor: `${chosenTier.color}80`, color: chosenTier.color }}>
                      {chosenTier.label} · {chosenTier.price}
                    </span>
                  )}
                  {chosenUnit?.premium && (
                    <span className="hp-keep-gold mr-1.5 inline-flex items-center border border-[#F2C06B]/70 bg-[#F2C06B]/15 px-2 py-0.5 text-[11px] font-semibold text-[#F2C06B]">
                      {chosenUnit.premium === "sponsored" ? "Sponsored spot" : "★ Premium spot"}
                    </span>
                  )}
                  Plot{" "}
                  <span className="font-mono font-semibold text-[#F4F1E9]">
                    ({chosen?.[0]}, {chosen?.[1]})
                  </span>
                  {chosenUnit && <span className="block pt-1 text-[12px] text-[#F4F1E9]/75">Mall storefront: {terraceLabel(chosenUnit)}</span>}
                  {isRequested
                    ? ` · requested by the owner (${item.plan === "flagship" ? "Flagship, 2×2" : "Pro"})`
                    : requested && !isOpen(requested)
                      ? ` · the owner's requested plot (${requested[0]}, ${requested[1]}) is taken`
                      : " · tap a plot to move it"}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-[#F08A7E]">No open plots.</p>
            )
          ) : (
            <p className="mt-2 text-sm text-[#F4F1E9]/65">
              This is an edit of a live room — it keeps its spot at{" "}
              <span className="font-mono text-[#72C6BD]">
                ({room.gridX}, {room.gridY})
              </span>
              . Approving swaps the art and profile visitors see.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Button size="lg" variant="teal" onClick={approve} loading={busy === "approve"} disabled={leaving || busy !== null || (isNew && !chosen)} className="w-full">
            {isNew ? `Approve & place at (${chosen?.[0] ?? "–"}, ${chosen?.[1] ?? "–"})` : "Approve update"}
          </Button>
          {!noteOpen ? (
            <Button variant="outline" onClick={() => setNoteOpen(true)} disabled={leaving || busy !== null} className="w-full">
              Send back with a note
            </Button>
          ) : (
            <div className="vt-fade-up rounded-[3px] border border-[#F08A7E]/40 bg-[#F08A7E]/[0.05] p-3">
              <label htmlFor={`note-${v.id}`} className="text-[12px] font-semibold text-[#F08A7E]">
                Note for {owner?.displayName ?? "the owner"}
              </label>
              <textarea
                id={`note-${v.id}`}
                autoFocus
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What should they change?"
                className="mt-1.5 w-full resize-y rounded-[2px] border-[1.5px] border-[#F4F1E9]/20 bg-[#0C1017] px-3 py-2 text-sm focus:border-[#F08A7E] focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_NOTES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setNote((n) => (n ? `${n}\n${q}` : q))}
                    className="border border-[#F4F1E9]/20 px-2.5 py-1 text-left text-[11px] text-[#F4F1E9]/70 hover:border-[#F4F1E9]/50 hover:text-[#F4F1E9]"
                  >
                    + {q.split(/[—.]/)[0].trim()}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setNoteOpen(false)} disabled={busy !== null}>
                  Cancel
                </Button>
                <Button variant="danger" size="sm" onClick={sendBack} loading={busy === "send"} disabled={note.trim().length < 3 || leaving} className="ml-auto">
                  Send back to owner
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {phase.kind === "approved" && (
        <div className="absolute inset-0 z-10 overflow-hidden bg-[#0B1018]/70 backdrop-blur-[3px]">
          <span className="vt-sweep" aria-hidden />
          <div
            style={{ top: "max(50%, calc(100% - 170px))", boxShadow: `0 0 0 1px ${brandColor(v.profile)}55, 0 0 60px -10px ${brandColor(v.profile)}` }}
            className="vt-stamp flex items-center gap-4 rounded-[3px] border border-white/10 bg-[#171D26]/95 px-6 py-4"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#72C6BD]/15 text-[#72C6BD]">
              <svg viewBox="0 0 40 40" className="h-6 w-6" aria-hidden>
                <path className="vt-check-draw" d="M10 21l7 7 14-15" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-left">
            <p className="text-xl font-semibold tracking-tight text-[#F4F1E9]">Approved</p>
            <p className="text-sm text-[#F4F1E9]/65">{phase.slot ? `Opening on the map at plot (${phase.slot[0]}, ${phase.slot[1]})…` : "Live for every visitor now."}</p>
            </span>
          </div>
        </div>
      )}
    </li>
  );
}

/* ------------------------------ recent list ------------------------------ */

function RecentList({ items }: { items: ReviewedItemDTO[] }) {
  if (!items.length) return <p className="hp-mono border border-dashed border-[#9FD8D1]/20 px-4 py-6 text-center text-[11px] uppercase tracking-[0.12em] text-[#8593A1]">Nothing reviewed yet</p>;
  return (
    <div className="vt-ink hp-flat overflow-x-auto">
      <table className="hp-table min-w-[640px]">
        <thead>
          <tr>
            <th className="w-12">No.</th>
            <th>Room</th>
            <th>Status</th>
            <th>Owner</th>
            <th>Reviewed</th>
            <th className="text-right">Plot</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ room, version: v, owner, reviewer }, i) => (
            <tr key={v.id}>
              <td className="hp-tag">{String(i + 1).padStart(3, "0")}</td>
              <td>
                <div className="flex items-center gap-3">
                  <img src={v.artUrl} alt="" className="h-10 w-10 shrink-0 border border-[#9FD8D1]/20 bg-[#0C1017] object-contain" loading="lazy" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {v.profile.name} <span className="hp-mono text-[11px] text-[#8593A1]">v{v.version}</span>
                    </p>
                    {v.status === "changes_requested" && v.adminNote && <p className="line-clamp-1 max-w-[320px] text-[12px] italic text-[#F08A7E]/90">“{v.adminNote}”</p>}
                  </div>
                </div>
              </td>
              <td>
                <StatusPill status={v.status} />
              </td>
              <td className="hp-mono text-[12px] text-[#F4F1E9]/70">@{owner?.username ?? "?"}</td>
              <td className="text-[12px] text-[#F4F1E9]/55">
                {reviewer?.username ?? "?"} · <TimeAgo iso={v.reviewedAt} />
              </td>
              <td className="text-right">
                {v.status === "approved" && room.gridX != null ? (
                  <Link href={`/p/${room.slug}`} className="hp-mono text-[11px] uppercase tracking-[0.12em] text-[#72C6BD] hover:underline">
                    ({room.gridX}, {room.gridY}) View →
                  </Link>
                ) : (
                  <span className="text-[#8593A1]">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** HUD summary of everything waiting: one row per submission, jump to its review dossier below. */
function QueueTable({ queue }: { queue: QueueItemDTO[] }) {
  return (
    <div className="vt-ink hp-flat mb-8 overflow-x-auto">
      <table className="hp-table min-w-[680px]">
        <thead>
          <tr>
            <th className="w-12">No.</th>
            <th>Room</th>
            <th>Type</th>
            <th>Route</th>
            <th>Owner</th>
            <th>Submitted</th>
            <th className="text-right">Action</th>
          </tr>
        </thead>
        <tbody>
          {queue.map((item, i) => {
            const v = item.version;
            return (
              <tr key={v.id}>
                <td className="hp-tag">{String(i + 1).padStart(3, "0")}</td>
                <td>
                  <a href={`#q-${v.id}`} className="flex items-center gap-3 hover:text-[#9FD8D1]">
                    <img src={v.artUrl} alt="" className="h-10 w-10 shrink-0 border border-[#9FD8D1]/20 bg-[#0C1017] object-contain" loading="lazy" />
                    <span className="truncate font-semibold">
                      {v.profile.name} <span className="hp-mono text-[11px] text-[#8593A1]">v{v.version}</span>
                    </span>
                  </a>
                </td>
                <td>{item.liveVersion == null ? <Pill tone="amber" dot>New room</Pill> : <Pill tone="teal" dot>Update</Pill>}</td>
                <td className="hp-mono text-[11px] uppercase tracking-[0.1em] text-[#F4F1E9]/70">{SOURCE_LABEL[v.source]}</td>
                <td className="hp-mono text-[12px] text-[#F4F1E9]/70">@{item.owner?.username ?? "?"}</td>
                <td className="text-[12px] text-[#F4F1E9]/55">
                  <TimeAgo iso={v.submittedAt} />
                </td>
                <td className="text-right">
                  <a href={`#q-${v.id}`} className="hp-mono text-[11px] uppercase tracking-[0.12em] text-[#9FD8D1] hover:underline">
                    Review ↓
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* --------------------------------- page ---------------------------------- */

export function AdminQueue({
  initialQueue,
  initialRecent,
  initialSlots,
  initialOccupied,
}: {
  initialQueue: QueueItemDTO[];
  initialRecent: ReviewedItemDTO[];
  initialSlots: Cell[];
  initialOccupied: Occupied[];
}) {
  const [queue, setQueue] = useState(initialQueue);
  const [recent, setRecent] = useState(initialRecent);
  const [slots, setSlots] = useState(initialSlots);
  const [occupied, setOccupied] = useState(initialOccupied);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [sound, setSound] = useState(true);
  const [live, setLive] = useState(false);
  const { toasts, push } = useToasts();
  const leaving = useRef(new Set<string>());
  const knownIds = useRef(new Set(initialQueue.map((q) => q.version.id)));
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  const refreshSlots = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/slots", { cache: "no-store" });
      if (!res.ok) return;
      const j = await res.json();
      setSlots(j.slots);
      setOccupied(j.occupied);
    } catch {}
  }, []);

  const refreshQueue = useCallback(
    async (announce = false) => {
      try {
        const res = await fetch("/api/admin/queue", { cache: "no-store" });
        if (!res.ok) return;
        const j: { queue: QueueItemDTO[]; recent: ReviewedItemDTO[] } = await res.json();
        setRecent(j.recent);
        const added = j.queue.filter((q) => !knownIds.current.has(q.version.id));
        for (const q of j.queue) knownIds.current.add(q.version.id);
        if (announce && added.length) {
          if (soundRef.current) chimeNew();
          setFresh((f) => new Set([...f, ...added.map((a) => a.version.id)]));
          setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !added.some((a) => a.version.id === id)))), 2600);
          for (const a of added)
            push(
              <span>
                New submission: <b>{a.version.profile.name}</b> v{a.version.version}
              </span>,
              "amber",
            );
        }
        setQueue((prev) => {
          // Keep cards that are mid-animation (approved/sent back) until they finish.
          const keep = prev.filter((q) => leaving.current.has(q.version.id) && !j.queue.some((n) => n.version.id === q.version.id));
          return [...j.queue, ...keep].sort((a, b) => (a.version.submittedAt ?? "").localeCompare(b.version.submittedAt ?? ""));
        });
      } catch {}
    },
    [push],
  );

  useWorldEvents(
    (e) => {
      if (e.type === "room.submitted") refreshQueue(true);
      else if (e.type === "room.placed" || e.type === "room.approved" || e.type === "room.changes_requested") {
        refreshQueue();
        refreshSlots();
      }
    },
    setLive,
  );
  usePoll(() => refreshQueue(true), 15000);

  const finish = (id: string) => {
    leaving.current.delete(id);
    setQueue((q) => q.filter((x) => x.version.id !== id));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
      <header className="vt-fade-up mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hp-label flex items-center gap-2 text-[#9FD8D1]"><span className="hp-sq" aria-hidden />Admin · Curator console</p>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            Approval queue
            <span className={cx("hp-mono grid h-8 min-w-8 place-items-center border px-2 text-base", queue.length ? "border-[#9FD8D1] bg-[#72C6BD]/20 text-[#9FD8D1] shadow-[0_0_14px_rgba(114,198,189,0.5)]" : "border-[#9FD8D1]/25 text-[#F4F1E9]/60")}>
              {queue.length}
            </span>
          </h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">Approve to drop a room onto the world map, or send it back with a note.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hp-mono inline-flex items-center gap-2 border border-[#9FD8D1]/20 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[#F4F1E9]/70">
            <span className={cx("h-2 w-2", live ? "vt-ring bg-[#72C6BD]" : "bg-[#8593A1]")} />
            Live updates
          </span>
          <button
            type="button"
            onClick={() => {
              setSound((s) => !s);
              if (!sound) chimeNew();
            }}
            aria-pressed={sound}
            className="hp-mono border border-[#9FD8D1]/20 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[#F4F1E9]/70 hover:border-[#9FD8D1]/60"
          >
            {sound ? "Sound on" : "Sound off"}
          </button>
        </div>
      </header>

      {queue.length === 0 ? (
        <div className="vt-fade-up hp-frame border border-dashed border-[#9FD8D1]/20 px-6 py-14 text-center">
          <svg viewBox="0 0 120 80" className="mx-auto h-20 w-32" aria-hidden>
            <path d="M60 10 110 35 60 60 10 35Z" fill="#72C6BD" fillOpacity="0.08" stroke="#F4F1E9" strokeOpacity="0.6" strokeWidth="2" />
            <path d="M10 35v10l50 25 50-25V35" fill="none" stroke="#F4F1E9" strokeOpacity="0.6" strokeWidth="2" />
            <path d="M44 34l10 8 22-16" fill="none" stroke="#72C6BD" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="hp-mono mt-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-[#72C6BD]">Queue is clear</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[#F4F1E9]/55">New submissions appear here instantly — keep this tab open and you&apos;ll hear a chime.</p>
        </div>
      ) : (
        <>
        <QueueTable queue={queue} />
        <ol className="space-y-6">
          {queue.map((item, i) => (
            <QueueCard
              key={item.version.id}
              item={item}
              highlight={fresh.has(item.version.id)}
              slots={slots}
              occupied={occupied}
              notify={push}
              defaultPreview={i === 0}
              onLeaving={(id) => leaving.current.add(id)}
              onApproved={(it, slot) => {
                finish(it.version.id);
                push(
                  <span>
                    <b className="text-[#72C6BD]">{it.version.profile.name}</b> is live{slot ? ` at (${slot[0]}, ${slot[1]})` : ""}.{" "}
                    <Link href="/" className="font-semibold text-[#9FD8D1] underline">
                      Watch it on the map
                    </Link>
                  </span>,
                  "teal",
                  6500,
                );
                refreshSlots();
                refreshQueue();
              }}
              onSentBack={(it) => {
                finish(it.version.id);
                push(<span>Sent {it.version.profile.name} back to @{it.owner?.username}.</span>, "coral");
                refreshQueue();
              }}
            />
          ))}
        </ol>
        </>
      )}

      <section className="mt-14" aria-labelledby="recent">
        <p className="hp-label flex items-center gap-2 text-[#9FD8D1]"><span className="hp-sq" aria-hidden />History</p>
        <h2 id="recent" className="mb-4 text-xl font-semibold tracking-tight">
          Recently reviewed
        </h2>
        <RecentList items={recent} />
      </section>
      <Toasts toasts={toasts} />
    </div>
  );
}
