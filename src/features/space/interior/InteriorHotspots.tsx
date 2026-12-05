"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Space } from "@/lib/profile";
import { track } from "@/lib/track";
import { LeadForm } from "@/components/business/lead-form";
import "./interior.css";

/**
 * Lane N — the brand's interactive hotspots drawn over the room interior (the room art), plus the
 * ambient effect and an ambient-music play button. Used by the world's InteriorOverlay slot and by
 * the editor's "visitor view". Cards render in a portal (screen space) so they stay readable at any
 * zoom; markers are counter-scaled by `scale` so they keep a constant on-screen size.
 */
export type Hotspot = Space["hotspots"][number];
type Props = {
  hotspots: Hotspot[];
  ambient?: Space["ambient"];
  slug: string;
  brand: string;
  ownerName?: string;
  /** Box of the 512-canvas inside the parent (px). */
  box: { left: number; top: number; width: number; height: number };
  /** 1 / zoom of the surrounding transform, keeps markers at a constant size. */
  scale?: number;
  quality?: "low" | "medium" | "high";
  /** Editor preview: no analytics, links don't navigate away. */
  preview?: boolean;
  showMusic?: boolean;
};

const ICON: Record<Hotspot["kind"], string> = {
  link: "M7 17L17 7M9 7h8v8",
  product: "M6 8h12l-1 11H7L6 8zm3 0a3 3 0 016 0",
  video: "M9 7l8 5-8 5V7z",
  lead: "M4 7h16v10H4V7zm0 0l8 6 8-6",
  info: "M12 10v6M12 7v.5",
};
export const HOTSPOT_LABEL: Record<Hotspot["kind"], string> = { link: "Link", product: "Product", video: "Video", lead: "Lead form", info: "Info" };

export function HotspotIcon({ kind, size = 14 }: { kind: Hotspot["kind"]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICON[kind]} />
    </svg>
  );
}

export function youTubeId(url?: string): string | null {
  const m = url?.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

/** Click-to-play YouTube modal: nothing from YouTube loads until the visitor presses play. */
export function VideoModal({ url, title, onClose }: { url: string; title?: string; onClose: () => void }) {
  const id = youTubeId(url);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!id) return null;
  return createPortal(
    <div className="vts-modal" role="dialog" aria-modal="true" aria-label={title ?? "Video"} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vts-modal-card">
        <button type="button" className="vts-modal-x" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="vts-video">
          {play ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`}
              title={title ?? "Video"}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button type="button" className="vts-video-poster" onClick={() => setPlay(true)} aria-label="Play video">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/space/yt/${id}`} alt="" />
              <span className="vts-play">
                <HotspotIcon kind="video" size={30} />
              </span>
            </button>
          )}
        </div>
        {title && <p className="vts-modal-title">{title}</p>}
        <p className="vts-modal-note">Plays from YouTube only after you press play.</p>
      </div>
    </div>,
    document.body,
  );
}

function Card({ h, slug, brand, ownerName, anchor, preview, onClose, onVideo }: { h: Hotspot; slug: string; brand: string; ownerName?: string; anchor: DOMRect; preview?: boolean; onClose: () => void; onVideo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // position next to the marker (bottom sheet on phones); measured after mount, applied to the DOM directly
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    const st = el.style;
    if (vw < 560) {
      Object.assign(st, { left: "12px", right: "12px", bottom: "12px", top: "auto", width: "auto" });
    } else {
      let left = anchor.left + anchor.width / 2 + 18;
      if (left + w > vw - 12) left = anchor.left - w - 18;
      const top = Math.max(12, Math.min(vh - hgt - 12, anchor.top + anchor.height / 2 - hgt / 2));
      Object.assign(st, { left: `${Math.max(12, left)}px`, top: `${top}px` });
    }
    st.visibility = "visible";
  }, [anchor, h.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const out = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".vts-hs")) onClose();
    };
    window.addEventListener("keydown", k);
    window.addEventListener("pointerdown", out, true);
    return () => {
      window.removeEventListener("keydown", k);
      window.removeEventListener("pointerdown", out, true);
    };
  }, [onClose]);
  const go = (url?: string) => {
    if (!url) return;
    if (!preview) track("cta_click", slug);
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return createPortal(
    <div ref={ref} className="vts-card" style={{ visibility: "hidden", ["--b" as string]: brand }} role="dialog" aria-label={h.label} onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" className="vts-card-x" onClick={onClose} aria-label="Close">
        ×
      </button>
      <span className="vts-card-kind">
        <HotspotIcon kind={h.kind} size={12} /> {HOTSPOT_LABEL[h.kind]}
      </span>
      {h.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="vts-card-img" src={`/api/space/media/${h.image}`} alt="" loading="lazy" />
      )}
      <h3 className="vts-card-title">{h.label}</h3>
      {h.kind === "product" && h.price && <p className="vts-card-price">{h.price}</p>}
      {h.body && <p className="vts-card-body">{h.body}</p>}
      {h.kind === "product" && h.url && (
        <button type="button" className="vts-btn" onClick={() => go(h.url)}>
          Buy now →
        </button>
      )}
      {h.kind === "link" && h.url && (
        <button type="button" className="vts-btn" onClick={() => go(h.url)}>
          Open {safeHost(h.url)} ↗
        </button>
      )}
      {h.kind === "video" && h.url && (
        <button type="button" className="vts-btn" onClick={onVideo}>
          ▶ Play video
        </button>
      )}
      {h.kind === "lead" && (preview ? <p className="vts-card-body vts-dim">Visitors fill in your lead form here; messages land in Leads.</p> : <LeadForm slug={slug} ownerName={ownerName} brand={brand} className="vts-lead" />)}
    </div>,
    document.body,
  );
}

function safeHost(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

const FX_COUNT = { sparkles: 14, confetti: 18, snow: 22 } as const;

function AmbientFx({ effect, brand, light }: { effect: Space["ambient"]["effect"]; brand: string; light?: string }) {
  const bits = useMemo(() => {
    if (effect === "none" || effect === "aurora") return [];
    const n = FX_COUNT[effect];
    return Array.from({ length: n }, (_, i) => ({ x: (i * 53) % 100, d: 4 + ((i * 7) % 6), delay: -((i * 13) % 9), s: 0.6 + ((i * 17) % 10) / 12, c: i % 3 === 0 ? (light ?? brand) : i % 3 === 1 ? brand : "#ffffff" }));
  }, [effect, brand, light]);
  if (effect === "none") return null;
  if (effect === "aurora") return <div className="vts-fx vts-fx-aurora" style={{ ["--a" as string]: light ?? brand, ["--b" as string]: brand }} aria-hidden />;
  return (
    <div className={`vts-fx vts-fx-${effect}`} aria-hidden>
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.x}%`, animationDuration: `${b.d}s`, animationDelay: `${b.delay}s`, ["--s" as string]: b.s, ["--c" as string]: b.c }} />
      ))}
    </div>
  );
}

export function MusicButton({ url, brand }: { url: string; brand: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => audio.current?.pause(), []);
  return (
    <button
      type="button"
      className={`vts-music${on ? " is-on" : ""}`}
      style={{ ["--b" as string]: brand }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (!audio.current) {
          audio.current = new Audio(url);
          audio.current.loop = true;
          audio.current.volume = 0.5;
          audio.current.onerror = () => setOn(false);
        }
        if (on) {
          audio.current.pause();
          setOn(false);
        } else {
          void audio.current.play().then(() => setOn(true)).catch(() => setOn(false));
        }
      }}
      aria-pressed={on}
      aria-label={on ? "Pause ambient music" : "Play ambient music"}
    >
      <span className="vts-music-bars" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {on ? "Pause music" : "Play music"}
    </button>
  );
}

export default function InteriorHotspots({ hotspots, ambient, slug, brand, ownerName, box, scale = 1, quality = "high", preview, showMusic = true }: Props) {
  const [open, setOpen] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [video, setVideo] = useState<Hotspot | null>(null);
  const k = box.width / 512;
  const current = open ? hotspots.find((h) => h.id === open.id) : undefined;
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className={`vts-interior${quality === "low" || reduce ? " is-static" : ""}`} style={{ left: box.left, top: box.top, width: box.width, height: box.height, ["--b" as string]: brand, ["--k" as string]: scale }}>
      {quality !== "low" && ambient && ambient.effect !== "none" && <AmbientFx effect={ambient.effect} brand={brand} light={ambient.light} />}
      {hotspots.map((h, i) => (
        <button
          key={h.id}
          type="button"
          className={`vts-hs vts-hs-${h.kind}${open?.id === h.id ? " is-open" : ""}`}
          style={{ left: h.x * k, top: h.y * k, animationDelay: `${i * 0.35}s` }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            if (h.kind === "video" && h.url) {
              setOpen(null);
              setVideo(h);
              return;
            }
            setOpen((o) => (o?.id === h.id ? null : { id: h.id, rect }));
          }}
          aria-label={`${HOTSPOT_LABEL[h.kind]}: ${h.label}`}
        >
          <span className="vts-hs-ring" aria-hidden />
          <span className="vts-hs-dot">
            <HotspotIcon kind={h.kind} size={12} />
          </span>
          <span className="vts-hs-label">{h.label}</span>
        </button>
      ))}
      {showMusic && ambient?.music && (
        <div className="vts-music-wrap">
          <MusicButton url={ambient.music} brand={brand} />
        </div>
      )}
      {current && open && <Card h={current} slug={slug} brand={brand} ownerName={ownerName} anchor={open.rect} preview={preview} onClose={() => setOpen(null)} onVideo={() => setVideo(current)} />}
      {video?.url && <VideoModal url={video.url} title={video.label} onClose={() => setVideo(null)} />}
    </div>
  );
}
