"use client";
/* eslint-disable @next/next/no-img-element -- art is served from /api/art/<id> */
import Link from "next/link";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Pill, StatusPill } from "@/components/ui/Pill";
import { cx } from "@/components/ui/cx";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { SOURCE_LABEL, type DraftsDTO, type VersionDTO } from "./dto";
import { brandColor, DevicePreviews } from "./RoomPreview";

export function MyRoom({
  drafts,
  onSubmitted,
  notify,
  canBuild,
}: {
  drafts: DraftsDTO;
  onSubmitted: (v: VersionDTO) => void;
  notify: (msg: string, tone?: "teal" | "amber" | "coral") => void;
  canBuild: boolean;
}) {
  const { room, versions } = drafts;
  const live = versions.find((v) => v.id === room?.approvedVersionId) ?? null;
  const [open, setOpen] = useState<string | null>(versions[0]?.id ?? null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const openId = open === null ? null : (versions.find((v) => v.id === open)?.id ?? versions[0]?.id ?? null);

  async function submit(v: VersionDTO) {
    setSubmitting(v.id);
    try {
      const res = await fetch(`/api/drafts/${v.id}/submit`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error ?? "Could not submit");
      onSubmitted(j.version);
      notify(`v${v.version} submitted — an admin will review it shortly.`, "amber");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not submit", "coral");
    } finally {
      setSubmitting(null);
    }
  }

  if (!versions.length) {
    return (
      <div className="rounded-xl border border-dashed border-[#F4F1E9]/20 px-5 py-10 text-center">
        <svg viewBox="0 0 120 70" className="mx-auto h-16 w-28" aria-hidden>
          <path d="M60 8 112 34 60 60 8 34Z" fill="none" stroke="#F4F1E9" strokeOpacity="0.5" strokeWidth="2" strokeDasharray="6 6" />
          <path d="M60 22v20M50 32h20" stroke="#72C6BD" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <p className="mt-3 font-semibold">No drafts yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-[#F4F1E9]/55">
          {canBuild
            ? "Use any route on the Build page. Your draft appears here live, private until you submit it."
            : "Pay the listing fee and connect your agent, then build your room. Drafts appear here live and stay private until you submit."}
        </p>
        <ButtonLink href="/dashboard/build" className="mt-4" size="sm">
          Go to Build
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {room && live && room.gridX != null && (
        <div className="vt-ink-strong relative flex flex-col gap-4 overflow-hidden rounded-2xl bg-[#141C29] p-5 sm:flex-row sm:items-center" style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.06), 0 0 0 1px ${brandColor(live.profile)}33, 0 30px 60px -30px ${brandColor(live.profile)}66` }}>
          <img src={live.artUrl} alt="" className="vt-drop h-24 w-24 self-center object-contain sm:self-auto" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#72C6BD]">Your room is live</p>
            <h3 className="mt-0.5 text-xl font-semibold">{live.profile.name}</h3>
            <p className="text-sm text-[#F4F1E9]/60">
              Visitors see v{live.version} at plot ({room.gridX}, {room.gridY}). New drafts stay private until approved.
            </p>
          </div>
          <div className="flex gap-2">
            <ButtonLink href={`/p/${room.slug}`} variant="teal">
              Open /p/{room.slug}
            </ButtonLink>
            <ButtonLink href="/" variant="outline">
              On the map
            </ButtonLink>
          </div>
        </div>
      )}

      <ol className="space-y-3">
        {versions.map((v) => {
          const expanded = openId === v.id;
          const newer = versions[0] && versions[0].version > v.version;
          const stale = newer && (v.status === "draft" || v.status === "changes_requested");
          const canSubmit = !stale && (v.status === "draft" || v.status === "changes_requested");
          return (
            <li key={v.id} className={cx("vt-fade-up vt-ink overflow-hidden rounded-xl bg-[#151C26]", (v.status === "superseded" || stale) && "opacity-70")}>
              <div className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:p-4">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? "" : v.id)}
                  className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-[#F4F1E9]/10 bg-[#0B0F15]"
                  aria-label={expanded ? "Hide preview" : "Show preview"}
                >
                  <img src={v.artUrl} alt={`v${v.version} art`} className="h-14 w-14 object-contain" loading="lazy" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">v{v.version}</span>
                    <StatusPill status={v.status} />
                    <Pill tone="muted">{SOURCE_LABEL[v.source]}</Pill>
                    {stale && <span className="text-[11px] text-[#F4F1E9]/45">replaced by v{versions[0].version}</span>}
                  </div>
                  <p className="mt-1 truncate text-sm text-[#F4F1E9]/80">
                    {v.profile.name} <span className="text-[#F4F1E9]/40">· {v.profile.tagline}</span>
                  </p>
                  <p className="text-[12px] text-[#F4F1E9]/45">
                    created <TimeAgo iso={v.createdAt} />
                    {v.submittedAt && <> · submitted <TimeAgo iso={v.submittedAt} /></>}
                    {v.reviewedAt && <> · reviewed <TimeAgo iso={v.reviewedAt} /></>}
                  </p>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button variant="ghost" size="sm" onClick={() => setOpen(expanded ? "" : v.id)} className="flex-1 sm:flex-none">
                    {expanded ? "Hide preview" : "Preview"}
                  </Button>
                  {canSubmit && (
                    <Button size="sm" onClick={() => submit(v)} loading={submitting === v.id} className="flex-1 sm:flex-none">
                      {v.status === "changes_requested" ? "Resubmit as is" : "Submit for review"}
                    </Button>
                  )}
                </div>
              </div>

              {v.status === "changes_requested" && v.adminNote && (
                <div className="mx-3 mb-3 rounded-lg border-l-4 border-[#F08A7E] bg-[#F08A7E]/[0.08] px-4 py-3 sm:mx-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F08A7E]">Note from the admin</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-[#F4F1E9]/90">{v.adminNote}</p>
                  {!stale && (<p className="mt-2 text-[12px] text-[#F4F1E9]/55">
                    Ask your agent to update the room — it saves a new draft (v{(versions[0]?.version ?? v.version) + 1}) you can submit. Visitors keep seeing the last approved version meanwhile.
                  </p>)}
                </div>
              )}
              {v.status === "submitted" && (
                <p className="mx-3 mb-3 flex items-center gap-2 rounded-lg bg-[#F2C06B]/[0.08] px-4 py-2.5 text-[13px] text-[#F2C06B] sm:mx-4">
                  <span className="vt-dots">
                    <span>●</span>
                  </span>
                  Waiting for an admin. The result appears here live.
                </p>
              )}
              {v.status === "draft" && !stale && live && (
                <p className="mx-3 mb-3 text-[12px] text-[#F4F1E9]/50 sm:mx-4">Private. Visitors keep seeing v{live.version} until this one is approved.</p>
              )}

              {expanded && (
                <div className="vt-fade-up border-t border-[#F4F1E9]/10 bg-[#0B0F15]/40 p-3 sm:p-5">
                  <DevicePreviews artUrl={v.artUrl} mainframe={v.mainframe} profile={v.profile} slug={room?.slug} />
                  {room && v.status === "approved" && (
                    <p className="mt-3 text-center text-[13px]">
                      <Link href={`/p/${room.slug}`} className="font-semibold text-[#72C6BD] hover:underline">
                        See it live at /p/{room.slug} →
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
