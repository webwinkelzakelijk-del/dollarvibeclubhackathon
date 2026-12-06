"use client";
import "./agents.css";
import { useEffect, useRef, useState } from "react";
import { LINK_KINDS, type LinkKind, type OpeningHours, type ProfileLink } from "@/lib/profile";
import { ACCEPT_ATTR, DAY_LABEL, FILE_KIND_LABEL, LINK_META, fmtBytes, guessLinkKind, type FileDTO, type FilePlanLimits } from "../shared";

/**
 * F-4 dashboard: links & socials, opening hours, downloadable files and the Downloads shelf.
 * Everything edits the private WORKING COPY (the same one MCP / API tools edit); "Save as draft" turns it into
 * a private room draft, which goes live only after admin approval (the brief's draft/approval rule).
 * Files are stored privately right away and become downloadable for visitors once an approved version lists them.
 */

type DownloadRef = { id: string; title: string; description?: string };
type Extras = { links: ProfileLink[]; hours: OpeningHours | null; downloads: DownloadRef[]; dirty: boolean; baseVersionId: string | null; baseStatus: string | null; live: { links: ProfileLink[]; hours: OpeningHours | null; downloads: DownloadRef[] } };
type Payload = { extras: Extras; files: FileDTO[]; limits: FilePlanLimits & { used?: { files: number; bytes: number } } };

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `HTTP ${r.status}`);
  return j as T;
}
const putJSON = (body: unknown) => ({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function LinksManager({ hasRoom }: { hasRoom: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setData(await call<Payload>("/api/agents/extras"));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load.");
    }
  };
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const putExtras = (patch: Partial<Pick<Extras, "links" | "hours" | "downloads">>) =>
    run(async () => {
      const r = await call<{ extras: Extras }>("/api/agents/extras", putJSON(patch));
      setData((d) => (d ? { ...d, extras: r.extras } : d));
    });

  if (!data) return <div className="ag-root ag-frame p-6">{err ? <p className="text-sm text-[#F2C06B]">{err}</p> : <p className="ag-label">Loading…</p>}</div>;
  const { extras, files, limits } = data;
  const onShelf = new Set(extras.downloads.map((d) => d.id));

  return (
    <div className="ag-root grid gap-5" data-testid="links-manager">
      <SaveBar extras={extras} hasRoom={hasRoom} busy={busy} msg={msg} err={err} onSave={(submit) => run(async () => {
        const r = await call<{ next: string }>("/api/agents/extras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submit }) });
        await load();
        setMsg(r.next);
      })} />

      <LinksEditor links={extras.links} busy={busy} onChange={(links) => putExtras({ links })} />

      <section className="ag-frame p-4 sm:p-5" aria-labelledby="ag-files-h">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ag-files-h" className="ag-label text-[#F4F1E9]">Files & Downloads shelf</h2>
          <span className="ag-mono text-[11px] text-[rgba(244,241,233,.5)]">
            {limits.label}: {files.length}/{limits.maxFiles} files · up to {fmtBytes(limits.maxBytes)} each
          </span>
        </div>
        <Uploader limits={limits} busy={busy} onUploaded={(f) => run(async () => {
          // new uploads go straight onto the shelf (working copy)
          const next = [...extras.downloads, { id: f.id, title: f.title }];
          const r = await call<{ extras: Extras }>("/api/agents/extras", putJSON({ downloads: next }));
          setData((d) => (d ? { ...d, files: [f, ...d.files.filter((x) => x.id !== f.id)], extras: r.extras } : d));
        }, `Uploaded ${f.filename}. It is on your Downloads shelf; save a draft to send it for review.`)} onError={setErr} />
        {files.length ? (
          <ul className="mt-4 grid gap-2">
            {files.map((f) => (
              <li key={f.id} className="ag-file" data-file-id={f.id}>
                <span className="ag-file__badge" aria-hidden>{f.kind === "image" ? "IMG" : f.kind.toUpperCase().slice(0, 4)}</span>
                <span className="min-w-0">
                  <input
                    className="ag-input h-8"
                    defaultValue={f.title}
                    maxLength={60}
                    aria-label={`Title of ${f.filename}`}
                    onBlur={(e) => {
                      const title = e.currentTarget.value.trim();
                      if (!title || title === f.title) return;
                      void run(async () => {
                        const r = await call<{ file: FileDTO }>(`/api/agents/files/${f.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
                        const downloads = extras.downloads.map((d) => (d.id === f.id ? { ...d, title } : d));
                        const x = await call<{ extras: Extras }>("/api/agents/extras", putJSON({ downloads }));
                        setData((d) => (d ? { ...d, files: d.files.map((y) => (y.id === f.id ? r.file : y)), extras: x.extras } : d));
                      });
                    }}
                  />
                  <span className="ag-mono mt-1 block truncate text-[11px] text-[rgba(244,241,233,.5)]">
                    {f.filename} · {FILE_KIND_LABEL[f.kind]} · {fmtBytes(f.size)} · {f.downloads} download{f.downloads === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                  <button type="button" disabled={busy} className={`ag-chip ${onShelf.has(f.id) ? "ag-chip--teal" : ""}`} aria-pressed={onShelf.has(f.id)}
                    onClick={() => putExtras({ downloads: onShelf.has(f.id) ? extras.downloads.filter((d) => d.id !== f.id) : [...extras.downloads, { id: f.id, title: f.title }] })}>
                    {onShelf.has(f.id) ? "On shelf" : "Add to shelf"}
                  </button>
                  <a className="ag-chip" href={f.url} download>Get</a>
                  <button type="button" disabled={busy} className="ag-chip" aria-label={`Delete ${f.filename}`}
                    onClick={() => {
                      if (!window.confirm(`Delete ${f.filename}? Its download link stops working right away.`)) return;
                      void run(async () => {
                        await call(`/api/agents/files/${f.id}`, { method: "DELETE" });
                        await load();
                      }, `Deleted ${f.filename}.`);
                    }}>
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[13px] text-[rgba(244,241,233,.6)]">No files yet. Brochures, menus, press kits and price lists work well.</p>
        )}
        <p className="ag-mono mt-3 text-[10.5px] text-[rgba(244,241,233,.42)]">
          Allowed: PDF, PNG/JPEG/WebP/GIF, ZIP, Word/Excel/PowerPoint (no macros), OpenDocument, TXT/CSV/MD. The type is read from the file itself; files are served as downloads from a separate path and never run here.
        </p>
      </section>

      <HoursEditor key={JSON.stringify(extras.hours)} hours={extras.hours} busy={busy} onChange={(hours) => putExtras({ hours })} />
    </div>
  );
}

function SaveBar({ extras, hasRoom, busy, msg, err, onSave }: { extras: Extras; hasRoom: boolean; busy: boolean; msg: string | null; err: string | null; onSave: (submit: boolean) => void }) {
  return (
    <div className="ag-frame flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
      <div className="min-w-0">
        <p className="ag-label flex items-center gap-2">
          <span className={`ag-dot${extras.dirty ? " is-live" : ""}`} />
          {extras.dirty ? "Unsaved changes (private working copy)" : "Working copy matches your latest version"}
        </p>
        <p className="mt-1 text-[12.5px] text-[rgba(244,241,233,.6)]">
          Live now: {extras.live.links.length} links · {extras.live.downloads.length} downloads · {extras.live.hours ? "hours" : "no hours"}. Visitors see changes after an admin approves them.
        </p>
        {msg && <p className="mt-1 text-[12.5px] text-[#72C6BD]" data-testid="links-msg">{msg}</p>}
        {err && <p className="mt-1 text-[12.5px] text-[#F2C06B]" role="alert" data-testid="links-err">{err}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" className="ag-shelf-btn" disabled={busy || !hasRoom} onClick={() => onSave(false)}>Save draft</button>
        <button type="button" className="ag-shelf-btn" style={{ borderColor: "rgba(114,198,189,.7)", color: "#72C6BD" }} disabled={busy || !hasRoom} onClick={() => onSave(true)} data-testid="links-submit">
          Save &amp; submit
        </button>
      </div>
    </div>
  );
}

function LinksEditor({ links, busy, onChange }: { links: ProfileLink[]; busy: boolean; onChange: (l: ProfileLink[]) => void }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<LinkKind | "">("");
  const guessed = url ? guessLinkKind(url.trim()) : "website";
  const k = (kind || guessed) as LinkKind;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= links.length) return;
    const n = [...links];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    let u = url.trim();
    if (!u) return;
    if (!/^(https?:|mailto:)/i.test(u)) u = u.includes("@") && !u.includes("/") ? `mailto:${u}` : `https://${u}`;
    const kk = kind || guessLinkKind(u);
    const host = /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(u)?.[1];
    onChange([...links, { kind: kk, url: u, label: label.trim() || (kk === "website" ? host ?? "Website" : LINK_META[kk].name) }]);
    setUrl("");
    setLabel("");
    setKind("");
  };
  return (
    <section className="ag-frame p-4 sm:p-5" aria-labelledby="ag-links-h">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="ag-links-h" className="ag-label text-[#F4F1E9]">Links & socials</h2>
        <span className="ag-mono text-[11px] text-[rgba(244,241,233,.5)]">{links.length}/16 · shown in this order</span>
      </div>
      {links.length > 0 && (
        <ol className="mb-4 grid gap-2">
          {links.map((l, i) => (
            <li key={`${l.url}-${i}`} className="flex items-center gap-2 border border-[rgba(244,241,233,.12)] px-2 py-1.5">
              <span className="ag-glyph h-8 min-w-[40px] border-r-0 text-[#F2C06B]" aria-hidden>{LINK_META[l.kind]?.glyph}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px]">{l.label}</span>
                <span className="ag-mono block truncate text-[11px] text-[rgba(244,241,233,.5)]">{l.url}</span>
              </span>
              <button type="button" className="ag-chip" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${l.label} up`}>↑</button>
              <button type="button" className="ag-chip" disabled={busy || i === links.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${l.label} down`}>↓</button>
              <button type="button" className="ag-chip" disabled={busy} onClick={() => onChange(links.filter((_, j) => j !== i))} aria-label={`Remove ${l.label}`}>✕</button>
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_160px_150px_auto]">
        <input className="ag-input" placeholder="instagram.com/yourbrand or https://…" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link URL" data-testid="link-url" />
        <input className="ag-input" placeholder={`Label (${LINK_META[k].name})`} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Button label" />
        <select className="ag-input" value={kind} onChange={(e) => setKind(e.target.value as LinkKind | "")} aria-label="Icon">
          <option value="">Auto: {LINK_META[guessed].name}</option>
          {LINK_KINDS.map((x) => (
            <option key={x} value={x}>{LINK_META[x].glyph} · {LINK_META[x].name}</option>
          ))}
        </select>
        <button type="submit" className="ag-shelf-btn justify-center" disabled={busy || !url.trim() || links.length >= 16} data-testid="link-add">Add</button>
      </form>
    </section>
  );
}

function Uploader({ limits, busy, onUploaded, onError }: { limits: FilePlanLimits; busy: boolean; onUploaded: (f: FileDTO) => void; onError: (e: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [up, setUp] = useState(false);
  const send = async (file: File) => {
    if (file.size > limits.maxBytes) return onError(`${file.name} is ${fmtBytes(file.size)}; the ${limits.label} plan allows ${fmtBytes(limits.maxBytes)} per file.${limits.next ? " " + limits.next : ""}`);
    setUp(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      if (title.trim()) fd.set("title", title.trim());
      const r = await call<{ file: FileDTO }>("/api/agents/files", { method: "POST", body: fd });
      setTitle("");
      onUploaded(r.file);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUp(false);
      if (ref.current) ref.current.value = "";
    }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
      <input className="ag-input" placeholder="Title for visitors (optional), e.g. Winter menu" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="File title" />
      <label className="ag-shelf-btn cursor-pointer justify-center" aria-disabled={busy || up}>
        {up ? "Uploading…" : "Upload file"}
        <input ref={ref} type="file" accept={ACCEPT_ATTR} className="sr-only" disabled={busy || up} data-testid="file-input" onChange={(e) => e.currentTarget.files?.[0] && void send(e.currentTarget.files[0])} />
      </label>
    </div>
  );
}

function HoursEditor({ hours, busy, onChange }: { hours: OpeningHours | null; busy: boolean; onChange: (h: OpeningHours | null) => void }) {
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const [h, setH] = useState<OpeningHours>(hours ?? { timezone: tz || "UTC", days: {}, byAppointment: false });
  const setDay = (d: (typeof DAYS)[number], slot: { open: string; close: string } | null) => setH((x) => ({ ...x, days: { ...x.days, [d]: slot ? [slot] : [] } }));
  return (
    <section className="ag-frame p-4 sm:p-5" aria-labelledby="ag-hours-h">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="ag-hours-h" className="ag-label text-[#F4F1E9]">Opening hours</h2>
        <span className="ag-mono text-[11px] text-[rgba(244,241,233,.5)]">{hours ? "set" : "not shown"}</span>
      </div>
      <div className="grid gap-1.5">
        {DAYS.map((d) => {
          const s = h.days?.[d]?.[0] ?? null;
          return (
            <div key={d} className="grid grid-cols-[44px_auto_1fr] items-center gap-2 text-[13px]">
              <span className="ag-mono text-[rgba(244,241,233,.6)]">{DAY_LABEL[d]}</span>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={!!s} onChange={(e) => setDay(d, e.target.checked ? { open: "09:00", close: "17:00" } : null)} />
                <span className="text-[12px] text-[rgba(244,241,233,.6)]">{s ? "Open" : "Closed"}</span>
              </label>
              {s && (
                <span className="flex items-center gap-1.5">
                  <input type="time" className="ag-input h-8 w-[110px]" value={s.open} onChange={(e) => setDay(d, { ...s, open: e.target.value })} aria-label={`${DAY_LABEL[d]} opens`} />
                  <span aria-hidden>–</span>
                  <input type="time" className="ag-input h-8 w-[110px]" value={s.close} onChange={(e) => setDay(d, { ...s, close: e.target.value })} aria-label={`${DAY_LABEL[d]} closes`} />
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[200px_1fr]">
        <input className="ag-input" value={h.timezone} onChange={(e) => setH({ ...h, timezone: e.target.value })} aria-label="Timezone (IANA)" />
        <input className="ag-input" placeholder="Note, e.g. Closed on public holidays" maxLength={140} value={h.note ?? ""} onChange={(e) => setH({ ...h, note: e.target.value || undefined })} aria-label="Note" />
      </div>
      <label className="mt-2 flex items-center gap-2 text-[12.5px] text-[rgba(244,241,233,.7)]">
        <input type="checkbox" checked={h.byAppointment} onChange={(e) => setH({ ...h, byAppointment: e.target.checked })} /> By appointment only
      </label>
      <div className="mt-3 flex gap-2">
        <button type="button" className="ag-shelf-btn" disabled={busy} onClick={() => onChange(h)}>Keep these hours</button>
        {hours && (
          <button type="button" className="ag-shelf-btn" disabled={busy} onClick={() => onChange(null)} style={{ borderColor: "rgba(244,241,233,.25)", color: "rgba(244,241,233,.7)" }}>
            Remove hours
          </button>
        )}
      </div>
    </section>
  );
}
