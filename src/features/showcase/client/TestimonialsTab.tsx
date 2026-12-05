"use client";
import { useState } from "react";
import type { RoomProps } from "@/extensions/types";
import { api, ApiError, useRoomShowcase } from "./store";
import { DemoTag, Empty, Loading, ManageLink } from "./bits";
import "./showcase.css";

function Stars({ n }: { n: number }) {
  return (
    <span className="vts-stars" role="img" aria-label={`${n} out of 5`}>
      {"★★★★★".slice(0, n)}
      <span>{"★★★★★".slice(n)}</span>
    </span>
  );
}

/** Profile tab "testimonials": owner-approved quotes + a form for visitors (owner approves before it shows). */
export function TestimonialsTab({ room }: RoomProps) {
  const { data, error } = useRoomShowcase(room.slug);
  const [open, setOpen] = useState(false);
  const p = room.profile;
  if (error) return <Empty>Couldn&apos;t load testimonials right now.</Empty>;
  if (!data) return <Loading />;
  const list = data.testimonials;
  return (
    <div className="vts-tab" style={{ ["--vts-brand" as string]: p.brand?.primary ?? "#F2C06B" }}>
      {list.length ? (
        <ul className="vts-quotes">
          {list.map((t) => (
            <li key={t.id}>
              <figure>
                <svg className="vts-qmark" viewBox="0 0 32 24" width="28" height="21" aria-hidden>
                  <path d="M0 24V14C0 6 4 1.5 12 0l1.4 3C8.6 4.6 6.6 7.4 6.4 11H12v13zm18 0V14c0-8 4-12.5 12-14l1.4 3c-4.8 1.6-6.8 4.4-7 8H30v13z" fill="currentColor" />
                </svg>
                {t.rating ? <Stars n={t.rating} /> : null}
                <blockquote>{t.quote}</blockquote>
                <figcaption>
                  <span className="vts-avatar" aria-hidden>
                    {t.name.trim()[0]?.toUpperCase()}
                  </span>
                  <span>
                    <strong>{t.name}</strong>
                    {(t.role || t.company) && <em>{[t.role, t.company].filter(Boolean).join(" · ")}</em>}
                  </span>
                  {t.isDemo && <DemoTag />}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      ) : (
        !open && (
          <Empty
            action={
              <button type="button" className="vts-btn vts-btn-brand" onClick={() => setOpen(true)}>
                Leave a testimonial
              </button>
            }
          >
            Worked with {p.ownerName || p.name}? Be the first to leave a testimonial.
          </Empty>
        )
      )}
      {list.length > 0 && !open && (
        <p className="vts-leave">
          <button type="button" className="vts-btn" onClick={() => setOpen(true)}>
            Worked with {p.ownerName || p.name}? Leave a testimonial
          </button>
        </p>
      )}
      {open && <SubmitForm slug={room.slug} owner={p.ownerName || p.name} onDone={() => setOpen(false)} />}
      {data.canManage && <ManageLink slug={room.slug} section="testimonials" />}
    </div>
  );
}

function SubmitForm({ slug, owner, onDone }: { slug: string; owner: string; onDone: () => void }) {
  const [f, setF] = useState({ name: "", role: "", company: "", quote: "", rating: 0, website: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/showcase/rooms/${encodeURIComponent(slug)}/testimonials`, { method: "POST", json: { ...f, rating: f.rating || null } });
      setMsg({ ok: true, text: `Thank you! ${owner} reviews testimonials before they appear.` });
      setF({ name: "", role: "", company: "", quote: "", rating: 0, website: "" });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't send it — try again." });
    } finally {
      setBusy(false);
    }
  };

  if (msg?.ok)
    return (
      <div className="vts-sent" role="status">
        <p>{msg.text}</p>
        <button type="button" className="vts-btn" onClick={onDone}>
          Close
        </button>
      </div>
    );

  return (
    <form className="vts-form" onSubmit={submit}>
      <h3>Leave a testimonial for {owner}</h3>
      <div className="vts-form-grid">
        <label>
          <span>Your name *</span>
          <input value={f.name} onChange={set("name")} maxLength={60} required autoComplete="name" />
        </label>
        <label>
          <span>Role</span>
          <input value={f.role} onChange={set("role")} maxLength={60} placeholder="Founder" />
        </label>
        <label>
          <span>Company</span>
          <input value={f.company} onChange={set("company")} maxLength={60} autoComplete="organization" />
        </label>
        <div className="vts-rate" role="radiogroup" aria-label="Rating (optional)">
          <span>Rating</span>
          <div>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={f.rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= f.rating ? "is-on" : ""} onClick={() => setF({ ...f, rating: f.rating === n ? 0 : n })}>
                ★
              </button>
            ))}
          </div>
        </div>
      </div>
      <label>
        <span>Your words *</span>
        <textarea value={f.quote} onChange={set("quote")} minLength={12} maxLength={600} rows={4} required placeholder={`What was it like working with ${owner}?`} />
        <small>{f.quote.length}/600</small>
      </label>
      {/* honeypot: hidden from people, irresistible to bots */}
      <label className="vts-hp" aria-hidden>
        Website
        <input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} />
      </label>
      {msg && !msg.ok && (
        <p className="vts-error" role="alert">
          {msg.text}
        </p>
      )}
      <div className="vts-form-actions">
        <button type="submit" className="vts-btn vts-btn-brand" disabled={busy}>
          {busy ? "Sending…" : "Send for approval"}
        </button>
        <button type="button" className="vts-btn" onClick={onDone}>
          Cancel
        </button>
        <small>Shown only after {owner} approves it.</small>
      </div>
    </form>
  );
}
