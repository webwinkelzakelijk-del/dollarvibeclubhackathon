"use client";
import { useCallback, useEffect, useState } from "react";
import type { LaunchDTO, MyLaunches, UpdateDTO } from "@/features/launches/types";
import { useRouter } from "next/navigation";
import { api, ApiError, useNow } from "@/features/launches/client/store";
import { localWhen, shortDuration, timeAgo } from "@/features/launches/client/format";
import "@/features/launches/launches.css";
import { KIND_META, RocketIcon } from "@/features/launches/client/icons";

const input =
  "h-11 w-full rounded-xl border border-[#566675] bg-[#10151D] px-3 text-[15px] text-[#F4F1E9] placeholder:text-[#F4F1E9]/35 focus:border-[#F2C06B] focus:outline-none";
const label = "mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-[#F4F1E9]/60";
const primary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#F7CF85] to-[#E5AE52] px-5 text-sm font-bold text-[#10151D] shadow-[0_3px_0_#9a7232] transition-transform active:scale-95 disabled:opacity-60";
const ghost = "inline-flex h-10 items-center justify-center rounded-xl border border-[#566675] px-3 text-sm text-[#F4F1E9]/85 hover:border-[#F4F1E9] disabled:opacity-60";

/** datetime-local value (viewer's local time) <-> ISO */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}
function defaultStart(): string {
  const d = new Date(Date.now() + 864e5);
  d.setHours(20, 0, 0, 0);
  return toLocalInput(d.toISOString());
}

type Form = { title: string; description: string; startsAt: string; durationMinutes: number; url: string };
const emptyForm = (): Form => ({ title: "", description: "", startsAt: defaultStart(), durationMinutes: 120, url: "" });

export default function LaunchesDashboard({ initialRoom }: { initialRoom: string }) {
  const router = useRouter();
  const [data, setData] = useState<MyLaunches | null>(null);
  const [room, setRoom] = useState<string>(initialRoom);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(async (slug: string) => {
    try {
      const d = await api<MyLaunches>(`/api/launches/mine${slug ? `?room=${encodeURIComponent(slug)}` : ""}`);
      setData(d);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace(`/login?next=${encodeURIComponent("/dashboard/launches")}`);
        return;
      }
      setError((e as Error).message);
    }
  }, [router]);

  useEffect(() => {
    // Fetch-on-mount: setState only happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(initialRoom);
  }, [load, initialRoom]);

  const say = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash(null), 3500);
  };

  if (error) return <Shell><p className="rounded-xl border border-[#F2C06B]/50 p-4 text-sm">{error}</p></Shell>;
  if (!data) return <Shell><div className="h-40 animate-pulse rounded-2xl bg-white/5" /></Shell>;

  const target = data.room;
  const pickRoom = (slug: string) => {
    setRoom(slug);
    const u = new URL(window.location.href);
    if (slug) u.searchParams.set("room", slug);
    else u.searchParams.delete("room");
    window.history.replaceState(null, "", u);
    void load(slug);
  };

  return (
    <Shell>
      {data.isAdmin && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#566675] p-3 text-sm">
          <span className="text-[#F4F1E9]/70">Admin: manage launches for</span>
          <select value={room || target?.slug || ""} onChange={(e) => pickRoom(e.target.value)} className="h-10 min-w-48 rounded-xl border border-[#566675] bg-[#10151D] px-3 text-[15px] text-[#F4F1E9]">
            {!target && <option value="">— pick a room —</option>}
            {data.rooms.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!target ? (
        <div className="vtl-panel">
          <p className="text-lg font-semibold">You don&apos;t have a live room yet</p>
          <p className="mt-1 text-sm text-[#F4F1E9]/70">
            Launch nights are for rooms on the map. Build your room, submit it, and once an admin approves it you can schedule launches here or through your agent
            (MCP tool <code className="text-[#72C6BD]">schedule_launch</code>).
          </p>
          <a href="/dashboard" className={`${primary} mt-4`}>
            Go to my dashboard
          </a>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold">
                {target.name} <span className="text-sm font-normal text-[#F4F1E9]/50">· {data.followerCount} followers</span>
              </h2>
              <a href={`/p/${target.slug}`} className="text-sm text-[#72C6BD] underline underline-offset-4">
                See it on the map →
              </a>
            </div>
            <ScheduleForm roomSlug={data.isAdmin ? target.slug : null} onDone={() => (say("Launch scheduled. The countdown is live on the map."), load(room))} />
            <LaunchList launches={data.launches} roomSlug={data.isAdmin ? target.slug : null} onChange={(m) => (say(m), load(room))} />
          </div>
          <div className="space-y-6">
            <UpdateForm roomSlug={data.isAdmin ? target.slug : null} launches={data.launches} onDone={() => (say("Update posted to your followers."), load(room))} />
            <UpdateList updates={data.updates} onChange={(m) => (say(m), load(room))} />
          </div>
        </div>
      )}
      {flash && (
        <div role="status" className="vtl-pop fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-xl bg-[#F2C06B] px-4 py-2 text-sm font-semibold text-[#10151D] shadow-lg">
          {flash}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-[#10151D] px-4 py-6 text-[#F4F1E9] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <a href="/dashboard" className="text-sm text-[#F4F1E9]/60 hover:text-[#F4F1E9]">
          ← Dashboard
        </a>
        <h1 className="mt-2 flex items-center gap-3 text-3xl font-bold">
          <span className="text-[#F2C06B]"><RocketIcon size={28} /></span> Launch events
        </h1>
        <p className="mb-8 mt-2 max-w-2xl text-[15px] text-[#F4F1E9]/70">
          Give people a reason to come back. Schedule a launch event: your room gets a countdown on the map, visitors RSVP and add it to their calendar,
          followers are notified, and the sky above your room lights up in your brand colours when you go live.
        </p>
        {children}
      </div>
    </main>
  );
}

function FormFields({ form, set }: { form: Form; set: (f: Form) => void }) {
  return (
    <>
      <div>
        <label className={label} htmlFor="lt">
          Title
        </label>
        <input id="lt" className={input} maxLength={80} required value={form.title} onChange={(e) => set({ ...form, title: e.target.value })} placeholder="v2.0 launch event" />
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label className={label} htmlFor="ls">
            Starts (your time)
          </label>
          <input id="ls" type="datetime-local" className={input} required value={form.startsAt} onChange={(e) => set({ ...form, startsAt: e.target.value })} />
        </div>
        <div>
          <label className={label} htmlFor="ld">
            Live for
          </label>
          <select id="ld" className={input} value={form.durationMinutes} onChange={(e) => set({ ...form, durationMinutes: Number(e.target.value) })}>
            {[30, 60, 90, 120, 180, 240, 360, 720].map((m) => (
              <option key={m} value={m}>
                {shortDuration(m * 60_000)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className={label} htmlFor="lu">
          Link (optional)
        </label>
        <input id="lu" type="url" className={input} value={form.url} onChange={(e) => set({ ...form, url: e.target.value })} placeholder="https://… livestream or product page" />
      </div>
      <div>
        <label className={label} htmlFor="lx">
          What happens (optional)
        </label>
        <textarea
          id="lx"
          rows={3}
          maxLength={600}
          className={`${input} h-auto py-2`}
          value={form.description}
          onChange={(e) => set({ ...form, description: e.target.value })}
          placeholder="Live demo, Q&A, launch discount for everyone who shows up…"
        />
      </div>
    </>
  );
}

function payload(f: Form) {
  return { title: f.title, description: f.description, startsAt: new Date(f.startsAt).toISOString(), durationMinutes: f.durationMinutes, url: f.url || null };
}

function ScheduleForm({ roomSlug, onDone }: { roomSlug: string | null; onDone: () => void }) {
  const [form, setForm] = useState<Form>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/api/launches", { method: "POST", json: { ...payload(form), roomSlug } });
      setForm(emptyForm());
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="vtl-panel space-y-4">
      <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-[#F2C06B]">Schedule a launch</h3>
      <FormFields form={form} set={setForm} />
      {err && <p className="text-sm text-[#F2C06B]">{err}</p>}
      <button className={primary} disabled={busy}>
        {busy ? "Scheduling…" : "Schedule launch"}
      </button>
    </form>
  );
}

function LaunchList({ launches, roomSlug, onChange }: { launches: LaunchDTO[]; roomSlug: string | null; onChange: (m: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const now = useNow(30_000);
  void roomSlug;
  if (!launches.length) return <p className="text-sm text-[#F4F1E9]/60">No launches yet.</p>;
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-[#F4F1E9]/60">Your launches</h3>
      {launches.map((l) => {
        const s = Date.parse(l.startsAt);
        const status = now < s ? "upcoming" : now < s + l.durationMinutes * 60_000 ? "live" : "ended";
        return editing === l.id ? (
          <EditLaunch key={l.id} launch={l} onCancel={() => setEditing(null)} onDone={() => (setEditing(null), onChange("Launch updated."))} />
        ) : (
          <div key={l.id} className="rounded-2xl border border-[#566675] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{l.title}</p>
                <p className="text-sm text-[#72C6BD]">{localWhen(l.startsAt)}</p>
                <p className="text-xs text-[#F4F1E9]/55">
                  {status === "upcoming" ? `in ${shortDuration(s - now)}` : status === "live" ? "LIVE now" : "ended"} · {l.rsvpCount} attending ·{" "}
                  {shortDuration(l.durationMinutes * 60_000)}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                  status === "live" ? "bg-[#F2C06B] text-[#10151D]" : status === "upcoming" ? "border border-[#72C6BD] text-[#72C6BD]" : "bg-white/10 text-[#F4F1E9]/60"
                }`}
              >
                {status}
              </span>
            </div>
            {status !== "ended" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={ghost} onClick={() => setEditing(l.id)}>
                  Edit
                </button>
                <button
                  type="button"
                  className={ghost}
                  onClick={async () => {
                    if (!window.confirm(`Cancel "${l.title}"? The countdown disappears from the map.`)) return;
                    try {
                      await api(`/api/launches/${l.id}`, { method: "DELETE" });
                      onChange("Launch cancelled.");
                    } catch (e) {
                      onChange((e as Error).message);
                    }
                  }}
                >
                  Cancel launch
                </button>
                <a className={ghost} href={`/api/launches/${l.id}/ics`}>
                  .ics
                </a>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function EditLaunch({ launch, onCancel, onDone }: { launch: LaunchDTO; onCancel: () => void; onDone: () => void }) {
  const [form, setForm] = useState<Form>({
    title: launch.title,
    description: launch.description,
    startsAt: toLocalInput(launch.startsAt),
    durationMinutes: launch.durationMinutes,
    url: launch.url ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="vtl-panel space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api(`/api/launches/${launch.id}`, { method: "PATCH", json: payload(form) });
          onDone();
        } catch (x) {
          setErr((x as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <FormFields form={form} set={setForm} />
      {err && <p className="text-sm text-[#F2C06B]">{err}</p>}
      <div className="flex gap-2">
        <button className={primary} disabled={busy}>
          Save
        </button>
        <button type="button" className={ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function UpdateForm({ roomSlug, launches, onDone }: { roomSlug: string | null; launches: LaunchDTO[]; onDone: () => void }) {
  const [f, setF] = useState({ kind: "update", title: "", body: "", url: "", launchId: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = useNow(60_000);
  const upcoming = launches.filter((l) => Date.parse(l.startsAt) + l.durationMinutes * 60_000 > now);
  return (
    <form
      className="vtl-panel space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api("/api/launches/updates", { method: "POST", json: { ...f, url: f.url || null, launchId: f.launchId || null, roomSlug } });
          setF({ kind: "update", title: "", body: "", url: "", launchId: "" });
          onDone();
        } catch (x) {
          setErr((x as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-[#72C6BD]">Post an update</h3>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind">
        {[
          ["update", "Update"],
          ["launch", "Launch"],
          ["milestone", "Milestone"],
        ].map(([k, l]) => (
          <button
            type="button"
            role="radio"
            aria-checked={f.kind === k}
            key={k}
            onClick={() => setF({ ...f, kind: k })}
            className={`h-10 rounded-full border px-4 text-sm ${f.kind === k ? "border-[#F2C06B] bg-[#F2C06B]/15 text-[#F2C06B]" : "border-[#566675] text-[#F4F1E9]/75"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div>
        <label className={label} htmlFor="ut">
          Headline
        </label>
        <input id="ut" className={input} required maxLength={100} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="We just hit 1,000 users" />
      </div>
      <div>
        <label className={label} htmlFor="ub">
          Details (optional)
        </label>
        <textarea id="ub" rows={3} maxLength={1000} className={`${input} h-auto py-2`} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="uu">
            Link (optional)
          </label>
          <input id="uu" type="url" className={input} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" />
        </div>
        {upcoming.length > 0 && (
          <div>
            <label className={label} htmlFor="ul">
              About a launch
            </label>
            <select id="ul" className={input} value={f.launchId} onChange={(e) => setF({ ...f, launchId: e.target.value })}>
              <option value="">—</option>
              {upcoming.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {err && <p className="text-sm text-[#F2C06B]">{err}</p>}
      <button className={primary} disabled={busy}>
        {busy ? "Posting…" : "Post to followers"}
      </button>
    </form>
  );
}

function UpdateList({ updates, onChange }: { updates: UpdateDTO[]; onChange: (m: string) => void }) {
  const now = useNow(60_000);
  if (!updates.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-[#F4F1E9]/60">Recent updates</h3>
      {updates.map((u) => (
        <div key={u.id} className="flex items-start justify-between gap-3 rounded-xl border border-[#566675]/70 px-3 py-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              <span className="text-[#F4F1E9]/50">{KIND_META[u.kind].label} · </span>{u.title}
            </p>
            <p className="text-xs text-[#F4F1E9]/50">
              {timeAgo(u.createdAt, now)} · {u.repostCount} reposts
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 text-xs text-[#F4F1E9]/50 underline hover:text-[#F2C06B]"
            onClick={async () => {
              if (!window.confirm("Delete this update?")) return;
              try {
                await api(`/api/launches/updates/${u.id}`, { method: "DELETE" });
                onChange("Update deleted.");
              } catch (e) {
                onChange((e as Error).message);
              }
            }}
          >
            Delete
          </button>
        </div>
      ))}
    </section>
  );
}
