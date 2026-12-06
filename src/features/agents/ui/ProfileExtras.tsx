"use client";
import "./agents.css";
import { useEffect, useState } from "react";
import type { RoomProps } from "@/extensions/types";
import type { OpeningHours, ProfileLink } from "@/lib/profile";
import { DAY_LABEL, FILE_KIND_LABEL, LINK_META, fmtBytes, type FileDTO } from "../shared";

/**
 * F-4 public side of owner links & files: the profile tab "Links & files" and the room's Downloads shelf.
 * Data = the room's APPROVED version only (GET /api/agents/public/<slug>): drafts never reach visitors.
 * Every download goes through /api/downloads/<id> (attachment, nosniff, counted).
 */

export type PublicExtras = { links: ProfileLink[]; hours: OpeningHours | null; downloads: (FileDTO & { title: string })[] };

const cache = new Map<string, Promise<PublicExtras>>();
export function loadPublicExtras(slug: string, fresh = false): Promise<PublicExtras> {
  if (fresh || !cache.has(slug)) {
    cache.set(
      slug,
      fetch(`/api/agents/public/${encodeURIComponent(slug)}`, { cache: fresh ? "no-store" : "default" })
        .then((r) => (r.ok ? (r.json() as Promise<PublicExtras>) : { links: [], hours: null, downloads: [] }))
        .catch(() => ({ links: [], hours: null, downloads: [] })),
    );
  }
  return cache.get(slug)!;
}

export function usePublicExtras(slug: string): PublicExtras | null {
  const [data, setData] = useState<{ slug: string; d: PublicExtras } | null>(null);
  useEffect(() => {
    let alive = true;
    void loadPublicExtras(slug, true).then((d) => alive && setData({ slug, d }));
    return () => {
      alive = false;
    };
  }, [slug]);
  return data?.slug === slug ? data.d : null;
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** "open" | "closed" | null (unknown) right now in the owner's timezone. */
export function openNow(h: OpeningHours | null, now = new Date()): "open" | "closed" | null {
  if (!h || h.byAppointment) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: h.timezone || "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const wd = (parts.find((p) => p.type === "weekday")?.value ?? "").slice(0, 3).toLowerCase();
    const hm = `${parts.find((p) => p.type === "hour")?.value ?? "00"}:${parts.find((p) => p.type === "minute")?.value ?? "00"}`;
    const slots = h.days?.[wd as (typeof DAYS)[number]] ?? [];
    return slots.some((s) => s.open <= hm && hm < (s.close === "00:00" ? "24:00" : s.close)) ? "open" : "closed";
  } catch {
    return null;
  }
}

export function LinkButtons({ links }: { links: ProfileLink[] }) {
  if (!links.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Links">
      {links.map((l, i) => (
        <li key={`${l.url}-${i}`}>
          <a className="ag-linkbtn" href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" data-link-kind={l.kind}>
            <span className="ag-glyph" aria-hidden>
              {LINK_META[l.kind]?.glyph ?? "↗"}
            </span>
            <span>{l.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function HoursView({ hours }: { hours: OpeningHours }) {
  const status = openNow(hours);
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <span className="ag-label">Opening hours</span>
        {status && <span className={`ag-chip ${status === "open" ? "ag-chip--teal" : ""}`}>{status === "open" ? "Open now" : "Closed now"}</span>}
        {hours.byAppointment && <span className="ag-chip ag-chip--gold">By appointment</span>}
      </div>
      <div className="ag-hours">
        {DAYS.map((d) => {
          const s = hours.days?.[d] ?? [];
          return (
            <div key={d} className="contents">
              <span className="ag-mono text-[rgba(244,241,233,.55)]">{DAY_LABEL[d]}</span>
              <span>{s.length ? s.map((x) => `${x.open}–${x.close}`).join(", ") : "Closed"}</span>
            </div>
          );
        })}
      </div>
      <p className="ag-mono mt-2 text-[11px] text-[rgba(244,241,233,.45)]">
        {hours.timezone}
        {hours.note ? ` · ${hours.note}` : ""}
      </p>
    </div>
  );
}

export function DownloadList({ files, compact = false }: { files: PublicExtras["downloads"]; compact?: boolean }) {
  if (!files.length) return null;
  return (
    <ul className="grid gap-2" aria-label="Downloads">
      {files.map((f) => (
        <li key={f.id}>
          <a className="ag-file" href={f.url} download={f.filename} rel="nofollow" data-file-id={f.id}>
            <span className="ag-file__badge" aria-hidden>
              {f.kind === "image" ? "IMG" : f.kind.toUpperCase().slice(0, 4)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px]">{f.title}</span>
              <span className="ag-mono block truncate text-[11px] text-[rgba(244,241,233,.5)]">
                {FILE_KIND_LABEL[f.kind]} · {fmtBytes(f.size)}
                {!compact && f.downloads > 0 ? ` · ${f.downloads} download${f.downloads === 1 ? "" : "s"}` : ""}
              </span>
              {!compact && f.description && <span className="block truncate text-[12px] text-[rgba(244,241,233,.65)]">{f.description}</span>}
            </span>
            <span className="ag-chip ag-chip--gold" aria-hidden>
              ↓
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Profile tab: links, opening hours and downloads of a live room. */
export function ProfileExtrasTab({ room }: RoomProps) {
  const data = usePublicExtras(room.slug);
  if (!data) return <p className="ag-label p-1">Loading…</p>;
  const empty = !data.links.length && !data.hours && !data.downloads.length;
  return (
    <div className="ag-root grid gap-5" data-testid="profile-extras">
      {empty && <p className="text-[13px] text-[rgba(244,241,233,.6)]">{room.profile.name} hasn&apos;t added links or downloads yet.</p>}
      {data.links.length > 0 && (
        <section>
          <p className="ag-label mb-2">Links</p>
          <LinkButtons links={data.links} />
        </section>
      )}
      {data.downloads.length > 0 && (
        <section id="downloads">
          <p className="ag-label mb-2">Downloads</p>
          <DownloadList files={data.downloads} />
          <p className="ag-mono mt-2 text-[10.5px] text-[rgba(244,241,233,.4)]">Files are shared by the owner and checked on upload (type allowlist, no macros or programs). They download, never open here.</p>
        </section>
      )}
      {data.hours && (
        <section>
          <HoursView hours={data.hours} />
        </section>
      )}
    </div>
  );
}

/**
 * The room's Downloads shelf: a small HOLO button in the room view that opens the room's downloads + links.
 * Used by the world host while a room is entered and by the 3D brand space when its 'downloads' shelf is clicked.
 */
export function DownloadsShelf({ slug, name, open: openProp, onClose }: { slug: string; name: string; open?: boolean; onClose?: () => void }) {
  const data = usePublicExtras(slug);
  const [openState, setOpen] = useState(false);
  const open = openProp ?? openState;
  const close = () => (onClose ? onClose() : setOpen(false));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!data || (!data.downloads.length && !data.links.length)) return null;
  return (
    <div className="ag-root">
      {openProp === undefined && (
        <button type="button" className="ag-shelf-btn holo-btn holo-cut holo-cut-br" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="room-downloads-btn">
          <span aria-hidden>↓</span> {data.downloads.length ? `Downloads · ${data.downloads.length}` : `Links · ${data.links.length}`}
        </button>
      )}
      {open && (
        <div className="ag-shelf ag-frame" role="dialog" aria-label={`${name}: downloads and links`} data-testid="room-downloads-panel">
          <div className="ag-shelf__panel">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="ag-label">{name} · Downloads shelf</span>
              <button type="button" className="ag-chip" onClick={close} aria-label="Close">
                ✕
              </button>
            </div>
            {data.downloads.length > 0 ? <DownloadList files={data.downloads} compact /> : <p className="text-[13px] text-[rgba(244,241,233,.6)]">No files yet.</p>}
            {data.links.length > 0 && (
              <div className="mt-4">
                <p className="ag-label mb-2">Links</p>
                <LinkButtons links={data.links} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
