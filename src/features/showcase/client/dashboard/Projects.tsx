"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { LIMITS, type ProjectDTO } from "../../types";
import { api, ApiError } from "../store";
import { Cover } from "../Cover";
import type { Ctx } from "./ShowcaseDashboard";
import { Field, input, Section, TagInput } from "./ui";

type Form = { title: string; summary: string; url: string; repoUrl: string; stack: string[] };
const empty: Form = { title: "", summary: "", url: "", repoUrl: "", stack: [] };

export function ProjectsSection({ ctx }: { ctx: Ctx }) {
  const { data, q, reload, toast } = ctx;
  const [items, setItems] = useState<ProjectDTO[]>(data.projects);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(data.projects.length === 0);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror server data after reloads
  useEffect(() => setItems(data.projects), [data.projects]);

  const persist = async (next: ProjectDTO[]) => {
    setItems(next);
    try {
      await api(`/api/showcase/projects/reorder${q}`, { method: "POST", json: { ids: next.map((p) => p.id) } });
      toast("Order saved");
    } catch (e) {
      toast((e as Error).message, "coral");
      void reload();
    }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    void persist(next);
  };

  return (
    <Section
      id="projects"
      title="Featured projects"
      sub={`Up to ${LIMITS.projects}. Visitors can play each demo inside your room when the site allows framing; otherwise they get a preview card and an “Open demo” button. Drag to reorder.`}
      right={
        !adding &&
        items.length < LIMITS.projects && (
          <Button onClick={() => setAdding(true)} size="sm">
            + Add project
          </Button>
        )
      }
    >
      {adding && (
        <ProjectForm
          q={q}
          onCancel={items.length ? () => setAdding(false) : undefined}
          onSaved={(p) => {
            setAdding(false);
            toast(`Added “${p.title}”`);
            void reload();
          }}
        />
      )}
      {items.length > 0 && (
        <ol className="mt-4 space-y-2.5">
          {items.map((p, i) => (
            <li
              key={p.id}
              draggable={editing !== p.id}
              onDragStart={(e) => {
                drag.current = p.id;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", p.id);
              }}
              onDragOver={(e) => {
                if (!drag.current) return;
                e.preventDefault();
                setOver(p.id);
              }}
              onDragLeave={() => setOver((o) => (o === p.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                const from = items.findIndex((x) => x.id === drag.current);
                drag.current = null;
                setOver(null);
                if (from >= 0) move(from, i);
              }}
              onDragEnd={() => {
                drag.current = null;
                setOver(null);
              }}
              className={`rounded-[3px] border bg-[#0F151F] transition-colors ${over === p.id ? "border-[#9FD8D1]/70" : "border-white/[0.07]"}`}
            >
              {editing === p.id ? (
                <div className="p-3 sm:p-4">
                  <ProjectForm
                    q={q}
                    project={p}
                    onCancel={() => setEditing(null)}
                    onSaved={() => {
                      setEditing(null);
                      toast("Project updated");
                      void reload();
                    }}
                  />
                </div>
              ) : (
                <ProjectRow
                  p={p}
                  index={i}
                  count={items.length}
                  q={q}
                  onMove={move}
                  onEdit={() => setEditing(p.id)}
                  onChanged={(m) => {
                    toast(m);
                    void reload();
                  }}
                  onError={(m) => toast(m, "coral")}
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function ProjectRow({
  p,
  index,
  count,
  q,
  onMove,
  onEdit,
  onChanged,
  onError,
}: {
  p: ProjectDTO;
  index: number;
  count: number;
  q: string;
  onMove: (from: number, to: number) => void;
  onEdit: () => void;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (f: File) => {
    if (f.size > LIMITS.coverUploadBytes) return onError("Cover image is too large (max 4 MB before compression)");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", f);
      const r = await fetch(`/api/showcase/projects/${p.id}/cover${q}`, { method: "PUT", body: fd, credentials: "same-origin" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiError(r.status, d.error ?? "Upload failed");
      onChanged(`Cover saved (${Math.round(d.bytes / 1024)} KB WebP)`);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!confirm(`Remove “${p.title}” from your showcase?`)) return;
    try {
      await api(`/api/showcase/projects/${p.id}`, { method: "DELETE" });
      onChanged("Project removed");
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const removeCover = async () => {
    try {
      await api(`/api/showcase/projects/${p.id}/cover`, { method: "DELETE" });
      onChanged("Cover removed — a generated cover is shown instead");
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const embedPill =
    p.embed.status === "yes" ? (
      <Pill tone="teal" dot>
        Plays in room
      </Pill>
    ) : p.embed.status === "no" ? (
      <span title={p.embed.reason ?? ""}>
        <Pill tone="amber">Opens in new tab</Pill>
      </span>
    ) : (
      <Pill tone="muted">Embed check pending</Pill>
    );
  return (
    <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-3.5">
      <div className="flex items-center gap-3 sm:contents">
        <span className="hidden cursor-grab select-none px-1 text-[#F4F1E9]/35 sm:block" aria-hidden title="Drag to reorder">
          ⋮⋮
        </span>
        <div className="relative h-[68px] w-[108px] shrink-0 overflow-hidden rounded-[3px] bg-[#10151d]">
          <Cover id={p.id} title={p.title} url={p.url} brand="#9FD8D1" coverUrl={p.coverUrl} stack={[]} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="truncate">{p.title}</span>
            {p.isDemo && <Pill tone="muted">Demo</Pill>}
            {embedPill}
          </p>
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="block truncate text-[13px] text-[#72C6BD] hover:underline">
            {p.url.replace(/^https?:\/\//, "")}
          </a>
          {(p.summary || p.stack.length > 0) && (
            <p className="truncate text-[12.5px] text-[#F4F1E9]/55">
              {p.summary}
              {p.stack.length > 0 && <span className="text-[#F4F1E9]/40"> · {p.stack.join(", ")}</span>}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
        <Button size="sm" variant="ghost" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${p.title} up`}>
          ↑
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onMove(index, index + 1)} disabled={index === count - 1} aria-label={`Move ${p.title} down`}>
          ↓
        </Button>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button size="sm" variant="outline" loading={busy} onClick={() => file.current?.click()}>
          {p.coverUrl ? "Replace cover" : "Upload cover"}
        </Button>
        {p.coverUrl && (
          <Button size="sm" variant="ghost" onClick={removeCover}>
            Remove cover
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onEdit}>
          Edit
        </Button>
        <Button size="sm" variant="danger" onClick={del} aria-label={`Delete ${p.title}`}>
          Delete
        </Button>
      </div>
    </div>
  );
}

function ProjectForm({ q, project, onSaved, onCancel }: { q: string; project?: ProjectDTO; onSaved: (p: ProjectDTO) => void; onCancel?: () => void }) {
  const [f, setF] = useState<Form>(project ? { title: project.title, summary: project.summary, url: project.url, repoUrl: project.repoUrl ?? "", stack: project.stack } : empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const body = { title: f.title, summary: f.summary, url: f.url, repoUrl: f.repoUrl || null, stack: f.stack };
      const r = project
        ? await api<{ project: ProjectDTO }>(`/api/showcase/projects/${project.id}`, { method: "PATCH", json: body })
        : await api<{ project: ProjectDTO }>(`/api/showcase/projects${q}`, { method: "POST", json: body });
      onSaved(r.project);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-[3px] border border-dashed border-white/15 p-3 sm:grid-cols-2 sm:p-4">
      <Field label="Title *">
        <input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} required placeholder="e.g. Invoice copilot" />
      </Field>
      <Field label="Live demo URL *" hint="https:// is added if you leave it out">
        <input className={input} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={600} required placeholder="https://demo.example.com" inputMode="url" />
      </Field>
      <Field label="One-liner" className="sm:col-span-2">
        <input className={input} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} maxLength={160} placeholder="What it does, in one sentence" />
      </Field>
      <Field label="GitHub repo (optional)" hint="Public repos get a live card: stars, forks, language, last push">
        <input className={input} value={f.repoUrl} onChange={(e) => setF({ ...f, repoUrl: e.target.value })} maxLength={600} placeholder="https://github.com/you/project" inputMode="url" />
      </Field>
      <Field label={`Built with (max ${LIMITS.stackTags})`} hint="Press Enter or comma after each">
        <TagInput value={f.stack} onChange={(stack) => setF({ ...f, stack })} max={LIMITS.stackTags} placeholder="Next.js, Postgres, Claude" />
      </Field>
      {err && <p className="text-sm text-[#F08A7E] sm:col-span-2">{err}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={busy}>
          {project ? "Save changes" : "Add project"}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
