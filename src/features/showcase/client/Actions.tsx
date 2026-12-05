"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { RoomProps } from "@/extensions/types";
import { availabilityLine } from "../types";
import { useRoomShowcase } from "./store";
import { AvailabilityCard } from "./AvailabilityCard";
import { AudioPlayer } from "./AudioPlayer";
import "./showcase.css";

/**
 * Profile action row: "Hire" / "Book a call" (availability) and "Hear from the owner" (audio intro).
 * Renders nothing when the room has neither.
 */
export function ShowcaseActions({ room }: RoomProps) {
  const { data } = useRoomShowcase(room.slug);
  const [hire, setHire] = useState(false);
  const [listen, setListen] = useState(false);
  if (!data) return null;
  const a = data.availability && data.availability.status !== "closed" ? data.availability : null;
  if (!a && !data.audio) return null;
  const p = room.profile;
  const brand = p.brand?.primary ?? "#F2C06B";
  const label = a?.status === "hiring" ? "We're hiring" : a?.status === "booked" ? "Book a call" : "Hire";
  return (
    <span className="vts-actions" style={{ ["--vts-brand" as string]: brand }}>
      {a && (
        <button type="button" className={`vt-btn vt-btn-outline vts-hire is-${a.status}`} onClick={() => setHire(true)} title={availabilityLine(a)}>
          <i aria-hidden /> {label}
        </button>
      )}
      {data.audio && (
        <button type="button" className="vt-btn vt-btn-outline vts-listen" onClick={() => setListen((v) => !v)} aria-expanded={listen}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden>
            <path d="M3.5 7.5h3l4-3.2v11.4l-4-3.2h-3z" fill="currentColor" />
            <path d="M13.2 7.2a4 4 0 0 1 0 5.6M15.4 5.2a7 7 0 0 1 0 9.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Hear from the owner
        </button>
      )}
      {listen && data.audio && (
        <span className="vts-listen-pop">
          <AudioPlayer src={data.audio.url} peaks={data.audio.peaks} durationMs={data.audio.durationMs} label={`A word from ${p.ownerName || p.name}`} compact autoPlay />
        </span>
      )}
      {hire && a && <HireSheet onClose={() => setHire(false)} title={`Work with ${p.ownerName || p.name}`} brand={brand}>{<AvailabilityCard room={room} a={a} />}</HireSheet>}
    </span>
  );
}

function HireSheet({ title, brand, onClose, children }: { title: string; brand: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="vts-sheet-wrap" onPointerDown={(e) => e.target === e.currentTarget && onClose()} style={{ ["--vts-brand" as string]: brand }}>
      <div className="vts-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="vts-sheet-head">
          <strong>{title}</strong>
          <button type="button" className="vts-demo-close" onClick={onClose} aria-label="Close" autoFocus>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
