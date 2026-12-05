"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import type { RoomProps } from "@/extensions/types";
import { formatPrice, type LaunchDTO, type RoomLaunchInfo, type UpdateDTO } from "../types";
import { api, ApiError, loginHref, noteFollowChange, patchLaunch, refreshRoom, setRoomInfo, useLaunchEvents, useNow, useRoomInfo } from "./store";
import { localWhen, parts, shortDuration, timeAgo, viewerZone } from "./format";
import { RocketGlyph } from "./TileBadge";
import { CalendarIcon, CheckIcon, KIND_META, RepostIcon } from "./icons";

const btn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-transform active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#72C6BD]";
const btnPrimary = `${btn} bg-gradient-to-b from-[#F7CF85] to-[#E5AE52] text-[#10151D] shadow-[0_3px_0_#9a7232,0_6px_14px_rgba(242,192,107,0.25)]`;
const btnGhost = `${btn} border-2 border-[#F4F1E9]/80 text-[#F4F1E9] hover:bg-white/5`;

function SignInHint({ action }: { action: string }) {
  return (
    <a href={loginHref()} className="text-sm text-[#72C6BD] underline decoration-dotted underline-offset-4 hover:text-[#F4F1E9]">
      Sign in to {action} →
    </a>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3 p-1" aria-busy>
      <div className="h-6 w-2/3 animate-pulse rounded bg-white/10" />
      <div className="h-24 animate-pulse rounded-xl bg-white/5" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
    </div>
  );
}

/* ---------------------------------------------------------- launch tab */

function BigCountdown({ ms }: { ms: number }) {
  const p = parts(ms);
  const cells: [number, string][] = [
    [p.d, "days"],
    [p.h, "hours"],
    [p.m, "min"],
    [p.s, "sec"],
  ];
  return (
    <div className="grid grid-cols-4 gap-2" role="timer" aria-label={`Starts in ${shortDuration(ms)}`}>
      {cells.map(([v, l]) => (
        <div key={l} className="rounded-xl border border-[#F2C06B]/50 bg-[#10151D] px-1 py-2 text-center shadow-[0_0_12px_rgba(242,192,107,0.15)]">
          <div className="font-mono text-2xl font-bold tabular-nums text-[#F2C06B] sm:text-3xl">{String(v).padStart(2, "0")}</div>
          <div className="text-[10px] uppercase tracking-[0.16em] text-[#F4F1E9]/60">{l}</div>
        </div>
      ))}
    </div>
  );
}

// Ticketing UI (and the qrcode library) load only when a ticketed event is opened.
const Checkout = dynamic(() => import("./Tickets"), { ssr: false });
const TicketCard = dynamic(() => import("./Tickets").then((m) => m.TicketCard), { ssr: false });

function TicketButton({ launch, info }: { launch: LaunchDTO; info: RoomLaunchInfo }) {
  const [open, setOpen] = useState(false);
  if (!info.viewerSignedIn) return <SignInHint action="get a ticket" />;
  const soldOut = launch.spotsLeft === 0 && !launch.viewerTicket;
  return (
    <>
      {launch.viewerTicket ? (
        <button type="button" onClick={() => setOpen(true)} className={btnGhost}>
          <CheckIcon /> View your ticket
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} disabled={soldOut} className={btnPrimary}>
          {soldOut ? "Sold out" : <>Get ticket · {formatPrice(launch.ticketPriceCents ?? 0)}</>}
        </button>
      )}
      {open && <Checkout launch={launch} onClose={() => setOpen(false)} />}
    </>
  );
}

function RsvpButton({ launch, info }: { launch: LaunchDTO; info: RoomLaunchInfo }) {
  const world = useWorld();
  const [busy, setBusy] = useState(false);
  if (launch.ticketPriceCents) return <TicketButton launch={launch} info={info} />;
  if (!info.viewerSignedIn) return <SignInHint action="RSVP" />;
  if (launch.spotsLeft === 0 && !launch.viewerRsvp) return <span className={`${btnGhost} opacity-60`}>Fully booked</span>;
  const toggle = async () => {
    setBusy(true);
    const going = !launch.viewerRsvp;
    patchLaunch(launch.id, { viewerRsvp: going, rsvpCount: launch.rsvpCount + (going ? 1 : -1) });
    try {
      const r = await api<{ rsvpCount: number; viewerRsvp: boolean }>(`/api/launches/${launch.id}/rsvp`, { method: going ? "POST" : "DELETE" });
      patchLaunch(launch.id, r);
      if (going) world.toast(`RSVP confirmed: ${launch.title}`, { tone: "success" });
    } catch (e) {
      patchLaunch(launch.id, { viewerRsvp: !going, rsvpCount: launch.rsvpCount });
      world.toast((e as Error).message, { tone: "info" });
      if (e instanceof ApiError && e.status === 401) window.location.href = loginHref();
    } finally {
      setBusy(false);
    }
  };
  return launch.viewerRsvp ? (
    <button type="button" onClick={toggle} disabled={busy} className={btnGhost} aria-pressed>
      <CheckIcon /> You&apos;re attending · Cancel
    </button>
  ) : (
    <button type="button" onClick={toggle} disabled={busy} className={btnPrimary} aria-pressed={false}>
      <CalendarIcon size={16} /> RSVP
    </button>
  );
}

export function LaunchTab({ room }: RoomProps) {
  const world = useWorld();
  useLaunchEvents(world);
  const { info, error } = useRoomInfo(room.slug);
  const now = useNow(1000);
  if (!info) return error ? <p className="text-sm text-[#F4F1E9]/70">Couldn&apos;t load launches: {error}</p> : <Skeleton />;

  const active = info.launches.filter((l) => Date.parse(l.startsAt) + l.durationMinutes * 60_000 > now);
  const past = info.launches.filter((l) => !active.includes(l)).slice(0, 3);
  const main = active[0];

  return (
    <div className="vtl-panel space-y-6">
      {!main ? (
        <div className="rounded-2xl border-2 border-dashed border-[#566675] p-5">
          <p className="text-lg font-semibold">No launch scheduled yet</p>
          <p className="mt-1 text-sm text-[#F4F1E9]/70">
            {info.viewerIsOwner ? "Schedule a launch event: your room gets a countdown on the map, RSVPs, calendar invites and a celebration when you go live." : `Follow ${info.room.name} to hear first when they schedule one.`}
          </p>
          <div className="mt-4">{info.viewerIsOwner ? <a href="/dashboard/launches" className={btnPrimary}>Schedule a launch</a> : <FollowButton room={room} />}</div>
        </div>
      ) : (
        <MainLaunch launch={main} info={info} now={now} />
      )}

      {active.length > 1 && (
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#72C6BD]">Also coming up</h3>
          <ul className="space-y-2">
            {active.slice(1).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#566675] px-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{l.title}</span>
                  <span className="text-xs text-[#F4F1E9]/60">{localWhen(l.startsAt)} · {l.rsvpCount} attending</span>
                </span>
                <a className="shrink-0 text-xs text-[#72C6BD] underline" href={`/api/launches/${l.id}/ics`}>
                  .ics
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {past.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#F4F1E9]/50">Past launches</h3>
          <ul className="space-y-1 text-sm text-[#F4F1E9]/70">
            {past.map((l) => (
              <li key={l.id}>
                {l.title} · {new Date(l.startsAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} · {l.rsvpCount} attended
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function MainLaunch({ launch, info, now }: { launch: LaunchDTO; info: RoomLaunchInfo; now: number }) {
  const viewerName = useWorld().viewer?.displayName ?? "You";
  const start = Date.parse(launch.startsAt);
  const end = start + launch.durationMinutes * 60_000;
  const live = now >= start;
  return (
    <section
      className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 ${live ? "border-[#F2C06B] bg-[#F2C06B]/10 shadow-[0_0_24px_rgba(242,192,107,0.25)]" : "border-[#F2C06B]/60 bg-white/[0.03] shadow-[0_0_18px_rgba(242,192,107,0.12)]"}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em]">
        {live ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2C06B] px-2.5 py-1 text-[#10151D]">
            <span className="vtl-dot vtl-motion" /> Live now
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F2C06B] px-2.5 py-1 text-[#F2C06B]">
            <RocketGlyph /> Launch event
          </span>
        )}
        <span className="text-[#F4F1E9]/60">{info.room.name}</span>
        {launch.ticketPriceCents ? (
          <span className="ml-auto rounded-full bg-[#F4F1E9] px-2.5 py-1 text-[#10151D]">{formatPrice(launch.ticketPriceCents)} ticket</span>
        ) : (
          <span className="ml-auto rounded-full border border-white/20 px-2.5 py-1 text-[#F4F1E9]/70">Free</span>
        )}
      </div>
      <h3 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl">{launch.title}</h3>
      <p className="mt-1 text-sm text-[#72C6BD]">
        {localWhen(launch.startsAt)} <span className="text-[#F4F1E9]/50">· your time ({viewerZone()}) · {shortDuration(launch.durationMinutes * 60_000)}</span>
      </p>

      <div className="mt-5">
        {live ? (
          <div className="rounded-xl border-2 border-[#F2C06B] bg-[#10151D] p-4 text-center">
            <p className="text-3xl font-black tracking-[0.3em] text-[#F2C06B]">LIVE</p>
            <p className="mt-1 text-sm text-[#F4F1E9]/70">Live for another {shortDuration(end - now)}. Join the launch in the room.</p>
          </div>
        ) : (
          <BigCountdown ms={start - now} />
        )}
      </div>

      {launch.description && <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-[#F4F1E9]/85">{launch.description}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <RsvpButton launch={launch} info={info} />
        <a href={`/api/launches/${launch.id}/ics`} download className={btnGhost}>
          <CalendarIcon /> Add to calendar
        </a>
        {launch.url && (
          <a href={launch.url} target="_blank" rel="noopener noreferrer" className="text-sm text-[#72C6BD] underline decoration-dotted underline-offset-4">
            {live ? "Join the launch ↗" : "Launch link ↗"}
          </a>
        )}
      </div>
      <p className="mt-4 text-sm text-[#F4F1E9]/70">
        <span className="font-semibold text-[#F4F1E9]">{launch.rsvpCount}</span> attending
        {launch.viewerRsvp && ", including you"}
        {launch.capacity !== null && (
          <span className={launch.spotsLeft === 0 ? "text-[#F08A7E]" : launch.spotsLeft! <= 10 ? "text-[#F2C06B]" : ""}>
            {" "}· {launch.spotsLeft === 0 ? "sold out" : `${launch.spotsLeft} of ${launch.capacity} spots left`}
          </span>
        )}
      </p>
      {launch.viewerTicket && (
        <div className="mt-5">
          <TicketCard launch={launch} ticket={launch.viewerTicket} holder={viewerName} />
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------- updates tab */

const KIND_STYLE = KIND_META;

function RepostButton({ u, info }: { u: UpdateDTO; info: RoomLaunchInfo }) {
  const world = useWorld();
  const [busy, setBusy] = useState(false);
  if (!info.viewerCanRepost) {
    return u.repostCount > 0 ? <span className="inline-flex items-center gap-1 text-xs text-[#F4F1E9]/50"><RepostIcon size={12} /> {u.repostCount}</span> : null;
  }
  const toggle = async () => {
    setBusy(true);
    const on = !u.viewerReposted;
    const apply = (repostCount: number, viewerReposted: boolean) =>
      setRoomInfo(info.room.slug, (r) => ({ ...r, updates: r.updates.map((x) => (x.id === u.id ? { ...x, repostCount, viewerReposted } : x)) }));
    apply(u.repostCount + (on ? 1 : -1), on);
    try {
      const r = await api<{ repostCount: number; viewerReposted: boolean }>(`/api/launches/updates/${u.id}/repost`, { method: on ? "POST" : "DELETE" });
      apply(r.repostCount, r.viewerReposted);
      if (on) world.toast("Shared with your followers", { tone: "success" });
    } catch (e) {
      apply(u.repostCount, !on);
      world.toast((e as Error).message, { tone: "info" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={u.viewerReposted}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-transform active:scale-95 ${
        u.viewerReposted ? "border-[#72C6BD] bg-[#72C6BD]/15 text-[#72C6BD]" : "border-[#566675] text-[#F4F1E9]/80 hover:border-[#F4F1E9]"
      }`}
    >
      <RepostIcon /> {u.viewerReposted ? "Reposted" : "Repost"}
      {u.repostCount > 0 && <span className="tabular-nums">· {u.repostCount}</span>}
    </button>
  );
}

export function UpdatesTab({ room }: RoomProps) {
  const world = useWorld();
  useLaunchEvents(world);
  const { info, error } = useRoomInfo(room.slug);
  const now = useNow(60_000);
  if (!info) return error ? <p className="text-sm text-[#F4F1E9]/70">Couldn&apos;t load updates: {error}</p> : <Skeleton />;
  return (
    <div className="vtl-panel">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#F4F1E9]/70">
          News, launches and milestones from <span className="font-semibold text-[#F4F1E9]">{info.room.name}</span>.
        </p>
        {info.viewerIsOwner ? (
          <a href="/dashboard/launches" className="text-sm font-semibold text-[#F2C06B] underline underline-offset-4">
            + Post an update
          </a>
        ) : (
          <FollowButton room={room} />
        )}
      </div>
      {info.updates.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-[#566675] p-5 text-sm text-[#F4F1E9]/70">No updates yet.</p>
      ) : (
        <ol className="relative ml-3 border-l-2 border-[#566675] pl-6">
          {info.updates.map((u) => {
            const k = KIND_STYLE[u.kind];
            return (
              <li key={u.id} className="relative pb-6 last:pb-0">
                <span
                  className="absolute -left-[37px] top-0 grid h-7 w-7 place-items-center rounded-full border-2 bg-[#10151D]"
                  style={{ borderColor: k.color, color: k.color }}
                  aria-hidden
                >
                  <k.Icon size={13} />
                </span>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: k.color }}>
                  {k.label} <span className="font-medium normal-case tracking-normal text-[#F4F1E9]/45">· {timeAgo(u.createdAt, now)}</span>
                </p>
                <h4 className="mt-1 text-base font-semibold leading-snug">{u.title}</h4>
                {u.body && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#F4F1E9]/75">{u.body}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {u.url && (
                    <a href={u.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#72C6BD] underline decoration-dotted underline-offset-4">
                      Open link ↗
                    </a>
                  )}
                  {u.launchId && (
                    <button type="button" onClick={() => world.openProfile(room.slug, "launch")} className="text-xs text-[#F2C06B] underline underline-offset-4">
                      See launch
                    </button>
                  )}
                  <RepostButton u={u} info={info} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {!info.viewerSignedIn && (
        <p className="mt-6">
          <SignInHint action="follow and repost" />
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------- follow action */

export function FollowButton({ room }: RoomProps) {
  const world = useWorld();
  useLaunchEvents(world);
  const { info } = useRoomInfo(room.slug);
  const [busy, setBusy] = useState(false);
  const count = info?.followerCount ?? 0;
  const following = info?.viewerFollowing ?? false;
  if (info && info.viewerIsOwner) {
    return (
      <span className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#566675] bg-[#10151D] px-4 text-sm text-[#F4F1E9]/80">
        <span className="font-bold tabular-nums text-[#F4F1E9]">{count}</span> {count === 1 ? "follower" : "followers"}
      </span>
    );
  }
  const toggle = async () => {
    if (!world.viewer && info && !info.viewerSignedIn) {
      window.location.href = loginHref();
      return;
    }
    setBusy(true);
    const next = !following;
    setRoomInfo(room.slug, (r) => ({ ...r, viewerFollowing: next, followerCount: r.followerCount + (next ? 1 : -1) }));
    try {
      const r = await api<{ followerCount: number; viewerFollowing: boolean }>(`/api/launches/rooms/${encodeURIComponent(room.slug)}/follow`, {
        method: next ? "POST" : "DELETE",
      });
      setRoomInfo(room.slug, (x) => ({ ...x, ...r }));
      noteFollowChange(room.slug, next);
      if (next) world.toast(`Following ${room.profile.name}. Their launch events and updates will appear in your notifications.`, { tone: "success" });
    } catch (e) {
      void refreshRoom(room.slug);
      if (e instanceof ApiError && e.status === 401) window.location.href = loginHref();
      else world.toast((e as Error).message, { tone: "info" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || !info}
      aria-pressed={following}
      title={!world.viewer ? "Sign in to follow" : undefined}
      className={following ? `${btn} border-2 border-[#72C6BD] bg-[#10151D] text-[#72C6BD]` : btnPrimary}
    >
      {following ? <><CheckIcon /> Following</> : "Follow"}
      <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${following ? "bg-[#72C6BD]/15" : "bg-[#10151D]/15"}`}>{count}</span>
    </button>
  );
}
