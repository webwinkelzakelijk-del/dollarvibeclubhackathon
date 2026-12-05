"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

function FakeInput({ label, value, className, mono = true }: { label: string; value: string; className?: string; mono?: boolean }) {
  return (
    <label className={className}>
      <span className="mb-1 block text-[11px] font-medium text-[#F4F1E9]/55">{label}</span>
      <input
        readOnly
        value={value}
        className={`h-10 w-full rounded-[2px] border-[1.5px] border-[#F4F1E9]/15 bg-[#0C1017] px-3 text-sm text-[#F4F1E9]/90 focus:border-[#72C6BD] focus:outline-none ${mono ? "font-mono tracking-wider" : ""}`}
      />
    </label>
  );
}

/** Simulated $10 listing checkout (brief p.6). Clearly labelled — no real money moves. */
export function CheckoutModal({ open, onClose, onPaid, name }: { open: boolean; onClose: () => void; onPaid: () => void; name: string }) {
  const [phase, setPhase] = useState<"form" | "paying" | "done">("form");
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setPhase("paying");
    setError(null);
    const started = Date.now();
    try {
      const res = await fetch("/api/auth/pay", { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? "Payment failed");
      // Let the "processing" moment breathe a little — it's a demo beat.
      await new Promise((r) => setTimeout(r, Math.max(0, 900 - (Date.now() - started))));
      setPhase("done");
      onPaid();
    } catch (e) {
      setPhase("form");
      setError(e instanceof Error ? e.message : "Payment failed");
    }
  }

  const close = () => {
    if (phase === "paying") return;
    onClose();
    setTimeout(() => setPhase("form"), 200);
  };

  return (
    <Modal open={open} onClose={close} labelledBy="checkout-title">
      {phase === "done" ? (
        <div className="flex flex-col items-center px-6 pb-7 pt-10 text-center">
          <div className="vt-pop grid h-20 w-20 place-items-center rounded-full border-2 border-[#72C6BD] bg-[#72C6BD]/10">
            <svg viewBox="0 0 40 40" className="h-10 w-10" aria-hidden>
              <path className="vt-check-draw" d="M10 21l7 7 14-15" fill="none" stroke="#72C6BD" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h2 id="checkout-title" className="mt-5 text-xl font-semibold">
            You&apos;re a member
          </h2>
          <p className="mt-1.5 text-sm text-[#F4F1E9]/65">$10.00 listing fee paid (simulated). Next: connect your agent.</p>
          <Button className="mt-6 w-full" size="lg" onClick={close}>
            Continue to step 2
          </Button>
        </div>
      ) : (
        <div className="px-6 pb-6 pt-6">
          <div className="mb-4 mr-8 flex items-center gap-2 rounded-[2px] border border-dashed border-[#9FD8D1]/60 bg-[#9FD8D1]/10 px-3 py-2 text-[12px] font-semibold text-[#9FD8D1]">
            <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden>
              <path d="M8 1.5 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M8 6v3.5M8 11.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Simulated checkout — no real money, no card is charged.
          </div>
          <h2 id="checkout-title" className="text-xl font-semibold">
            Listing fee
          </h2>
          <div className="mt-3 flex items-center justify-between rounded-[2px] border border-[#F4F1E9]/12 bg-[#0C1017]/70 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Vibe Tribe room listing</p>
              <p className="text-xs text-[#F4F1E9]/50">One-time · keeps your room on the world map</p>
            </div>
            <p className="text-lg font-semibold">$10.00</p>
          </div>

          <div className="mt-5 grid grid-cols-6 gap-3">
            <FakeInput label="Name on card" value={name} className="col-span-6" mono={false} />
            <FakeInput label="Card number" value="4242 4242 4242 4242" className="col-span-6" />
            <FakeInput label="Expiry" value="12 / 34" className="col-span-2" />
            <FakeInput label="CVC" value="123" className="col-span-2" />
            <FakeInput label="ZIP" value="10001" className="col-span-2" />
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-[2px] border border-[#F08A7E]/50 bg-[#F08A7E]/10 px-3 py-2 text-sm text-[#F08A7E]">
              {error}
            </p>
          )}
          <Button className="mt-5 w-full" size="lg" onClick={pay} loading={phase === "paying"}>
            {phase === "paying" ? "Processing…" : "Pay $10.00 (simulated)"}
          </Button>
          <p className="mt-3 text-center text-[11px] text-[#F4F1E9]/40">Test card pre-filled. Nothing leaves this demo.</p>
        </div>
      )}
    </Modal>
  );
}
