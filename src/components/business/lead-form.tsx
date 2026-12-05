"use client";
import { useId, useState, type FormEvent } from "react";
import { cx } from "@/components/ui/cx";

/**
 * Visitor -> owner contact form (Lane D2). Mount it in a room's profile when the room's badge has
 * `leadForm: true` (GET /api/business/badges). Posts to /api/leads; no email is sent — the owner
 * sees the message in /dashboard/leads.
 *
 *   import { LeadForm } from "@/components/business/lead-form";
 *   <LeadForm slug={room.slug} ownerName={profile.ownerName} brand={profile.brand?.primary} tone="light" />
 */
export function LeadForm({
  slug,
  ownerName,
  brand = "#5FB6FF",
  tone = "dark",
  className,
}: {
  slug: string;
  ownerName?: string;
  brand?: string;
  tone?: "dark" | "light";
  className?: string;
}) {
  const id = useId();
  const [f, setF] = useState({ name: "", email: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const light = tone === "light";
  const input = cx(
    "w-full rounded-[3px] border px-3 py-2.5 text-[14px] outline-none transition-colors",
    light ? "border-[#020814]/15 bg-white text-[#020814] placeholder:text-[#020814]/35 focus:border-[#020814]/45" : "border-white/12 bg-[#030B1C] text-[#DCE6FF] placeholder:text-[#DCE6FF]/30 focus:border-white/40",
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.name.trim() || !/^\S+@\S+\.\S+$/.test(f.email)) return setError("Add your name and a valid email.");
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, ...f }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.issues?.[0]?.message ?? j?.error ?? "Could not send");
      setState("sent");
    } catch (err) {
      setState("idle");
      setError(err instanceof Error ? err.message : "Could not send");
    }
  }

  if (state === "sent")
    return (
      <div className={cx("rounded-[3px] border px-4 py-5 text-center", light ? "border-[#020814]/10 bg-white text-[#020814]" : "border-white/10 bg-white/[0.03] text-[#DCE6FF]", className)} role="status">
        <p className="font-semibold">Message sent</p>
        <p className={cx("mt-1 text-[13px]", light ? "text-[#020814]/60" : "text-[#DCE6FF]/60")}>
          {ownerName ? `${ownerName} is` : "The owner is"} notified in their dashboard and will reply to {f.email}.
        </p>
      </div>
    );

  return (
    <form onSubmit={submit} className={cx("space-y-2.5", className)} noValidate aria-labelledby={`${id}-t`}>
      <p id={`${id}-t`} className={cx("text-[13px] font-semibold", light ? "text-[#020814]" : "text-[#DCE6FF]")}>
        {ownerName ? `Message ${ownerName}` : "Get in touch"}
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <input className={input} placeholder="Your name" aria-label="Your name" autoComplete="name" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className={input} placeholder="Email" aria-label="Email" type="email" autoComplete="email" maxLength={120} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </div>
      <textarea className={cx(input, "min-h-[84px] resize-y")} placeholder="How can they help?" aria-label="Message" maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      {/* honeypot: hidden from people and assistive tech */}
      <input
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        name="website"
        value={f.website}
        onChange={(e) => setF({ ...f, website: e.target.value })}
      />
      {error && <p className="text-[12.5px] text-[#E0645A]">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="w-full rounded-[3px] px-4 py-2.5 text-[14px] font-semibold transition-[filter] hover:brightness-105 disabled:opacity-60"
        style={{ background: brand, color: inkOn(brand) }}
      >
        {state === "sending" ? "Sending…" : "Send message"}
      </button>
      <p className={cx("text-center text-[11px]", light ? "text-[#020814]/45" : "text-[#DCE6FF]/40")}>Only the owner sees your message.</p>
    </form>
  );
}

function inkOn(hex: string): string {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return "#020814";
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum > 0.55 ? "#020814" : "#FFFFFF";
}

export default LeadForm;
