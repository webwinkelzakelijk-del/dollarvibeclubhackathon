"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useWorld } from "@/extensions/world-context";
import { formatPrice, type LaunchDTO } from "../types";
import { api, ApiError, loginHref, patchLaunch } from "./store";
import { localWhen } from "./format";
import { CalendarIcon, CheckIcon } from "./icons";
import { brandOf } from "./brand";

type Ticket = { code: string; priceCents: number; currency: string; createdAt: string };

function useQrSvg(text: string): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void import("qrcode").then((QR) =>
      QR.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#10151D", light: "#F4F1E9" } }).then((svg) => {
        if (alive) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      }),
    );
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

/** A ticket stub with a QR code that opens the public ticket check. */
export function TicketCard({ launch, ticket, holder }: { launch: LaunchDTO; ticket: Ticket; holder: string }) {
  const world = useWorld();
  const brand = brandOf(world.roomBySlug(launch.roomSlug)).primary;
  const verify = typeof window !== "undefined" ? `${window.location.origin}/api/launches/tickets/${ticket.code}` : `/api/launches/tickets/${ticket.code}`;
  const qr = useQrSvg(verify);
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0d121a] text-[#F4F1E9] shadow-[0_12px_30px_rgba(0,0,0,0.35)]">
      <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: brand }} aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/vibe-tribe-mark.svg" alt="Vibe Tribe" width={22} height={22} className="absolute right-3 top-3 opacity-80" />
      <div className="flex flex-col gap-4 p-4 pl-6 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#72C6BD]">Ticket · {launch.roomName}</p>
          <p className="mt-1 text-lg font-semibold leading-snug">{launch.title}</p>
          <p className="mt-0.5 text-sm text-[#F4F1E9]/70">{localWhen(launch.startsAt)}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            <dt className="text-[#F4F1E9]/50">Holder</dt>
            <dd>{holder}</dd>
            <dt className="text-[#F4F1E9]/50">Code</dt>
            <dd className="font-mono tracking-wider">{ticket.code}</dd>
            <dt className="text-[#F4F1E9]/50">Paid</dt>
            <dd>
              {formatPrice(ticket.priceCents, ticket.currency)} <span className="text-[#F4F1E9]/45">(simulated)</span>
            </dd>
          </dl>
          <a href={`/api/launches/${launch.id}/ics`} download className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F2C06B] hover:underline">
            <CalendarIcon size={14} /> Add to calendar
          </a>
        </div>
        <div className="relative shrink-0 self-center border-white/10 sm:border-l sm:pl-4">
          <div className="grid h-[132px] w-[132px] place-items-center rounded-xl bg-[#F4F1E9] p-1.5">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`QR code for ticket ${ticket.code}`} width={120} height={120} />
            ) : (
              <span className="h-full w-full animate-pulse rounded-lg bg-[#10151D]/10" />
            )}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-[#F4F1E9]/45">Scan at the door</p>
        </div>
      </div>
    </div>
  );
}

/** Simulated checkout: clearly labelled, nothing is charged. */
export default function Checkout({ launch, onClose }: { launch: LaunchDTO; onClose: () => void }) {
  const world = useWorld();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(launch.viewerTicket);
  const price = launch.ticketPriceCents ?? 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pay = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ ticket: Ticket & { launch: LaunchDTO } }>(`/api/launches/${launch.id}/ticket`, { method: "POST" });
      const t = { code: r.ticket.code, priceCents: r.ticket.priceCents, currency: r.ticket.currency, createdAt: r.ticket.createdAt };
      setTicket(t);
      patchLaunch(launch.id, { viewerTicket: t, viewerRsvp: true, rsvpCount: r.ticket.launch.rsvpCount, spotsLeft: r.ticket.launch.spotsLeft, ticketsSold: r.ticket.launch.ticketsSold });
      world.toast(`Ticket confirmed: ${launch.title}`, { tone: "success" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) window.location.href = loginHref();
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Portal: the profile panel is transformed, which would trap position:fixed inside it.
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-[#05080c]/60 sm:items-center" role="dialog" aria-modal="true" aria-label="Checkout" onClick={onClose}>
      <div
        className="vtl-pop max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/15 bg-[#121924] p-5 text-[#F4F1E9] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F4F1E9]/50">{ticket ? "You're in" : "Checkout"}</p>
            <h2 className="mt-1 text-xl font-semibold leading-snug">{launch.title}</h2>
            <p className="text-sm text-[#F4F1E9]/60">
              {launch.roomName} · {localWhen(launch.startsAt)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-xl text-[#F4F1E9]/70 hover:bg-white/10">
            ×
          </button>
        </div>

        {ticket ? (
          <div className="mt-5 space-y-4">
            <TicketCard launch={launch} ticket={ticket} holder={world.viewer?.displayName ?? "You"} />
            <button type="button" onClick={onClose} className="h-12 w-full rounded-xl bg-[#F2C06B] font-semibold text-[#10151D]">
              Done
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#72C6BD]/40 bg-[#72C6BD]/10 px-3 py-2 text-xs text-[#9EDDD6]">
              <strong className="font-semibold">Simulated payment.</strong> This is a demo checkout: no card is charged and no money moves.
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm">
              <div className="flex justify-between">
                <span>1 × Ticket</span>
                <span className="tabular-nums">{formatPrice(price)}</span>
              </div>
              <div className="mt-1 flex justify-between text-[#F4F1E9]/50">
                <span>Fees</span>
                <span className="tabular-nums">{formatPrice(0)}</span>
              </div>
              <div className="mt-3 flex justify-between border-t border-white/10 pt-3 text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatPrice(price)}</span>
              </div>
              {launch.spotsLeft !== null && <p className="mt-2 text-xs text-[#F4F1E9]/50">{launch.spotsLeft} of {launch.capacity} spots left</p>}
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm">
              <span className="grid h-8 w-12 place-items-center rounded-md bg-gradient-to-br from-[#2a3647] to-[#1a2230] text-[10px] font-bold tracking-wider text-[#F4F1E9]/80">DEMO</span>
              <span className="flex-1">
                Demo card <span className="font-mono text-[#F4F1E9]/60">•••• 4242</span>
              </span>
              <span className="text-xs text-[#F4F1E9]/45">simulated</span>
            </div>
            {err && <p className="text-sm text-[#F08A7E]">{err}</p>}
            <button
              type="button"
              onClick={pay}
              disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#F7CF85] to-[#E5AE52] font-semibold text-[#10151D] shadow-[0_3px_0_#9a7232] transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? "Processing…" : (
                <>
                  <CheckIcon size={16} /> Pay {formatPrice(price)} <span className="font-normal opacity-70">(simulated)</span>
                </>
              )}
            </button>
            <p className="text-center text-[11px] text-[#F4F1E9]/40">Tickets are non-refundable in this demo. Your ticket appears in the event&apos;s Launch tab.</p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
