"use client";
import type { LiveRoom } from "@/lib/rooms";
import { availabilityLine, type AvailabilityDTO } from "../types";

/** Availability summary: status, services, rate, response time + "Book a call" / "Contact". */
export function AvailabilityCard({ room, a, compact = false }: { room: LiveRoom; a: AvailabilityDTO; compact?: boolean }) {
  const p = room.profile;
  const contact = p.contact?.email ? `mailto:${p.contact.email}` : (p.contact?.url ?? p.website ?? null);
  const cta = a.status === "hiring" ? "See open roles" : "Book a call";
  return (
    <div className={`vts-avail is-${a.status}${compact ? " is-compact" : ""}`}>
      <span className="vts-avail-status">
        <i aria-hidden /> {availabilityLine(a)}
      </span>
      {a.services.length > 0 && (
        <ul className="vts-stack vts-services" aria-label="Services">
          {a.services.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      <dl className="vts-avail-facts">
        {a.rate && (
          <div>
            <dt>Rate</dt>
            <dd>{a.rate}</dd>
          </div>
        )}
        {a.responseTime && (
          <div>
            <dt>Replies</dt>
            <dd>{a.responseTime}</dd>
          </div>
        )}
      </dl>
      <div className="vts-avail-actions">
        {a.bookingUrl && (
          <a className="vts-btn vts-btn-brand" href={a.bookingUrl} target="_blank" rel="noopener noreferrer nofollow">
            {cta} ↗
          </a>
        )}
        {contact && (
          <a className={`vts-btn${a.bookingUrl ? "" : " vts-btn-brand"}`} href={contact} target="_blank" rel="noopener noreferrer nofollow">
            {p.contact?.label ?? "Contact"}
          </a>
        )}
      </div>
    </div>
  );
}
