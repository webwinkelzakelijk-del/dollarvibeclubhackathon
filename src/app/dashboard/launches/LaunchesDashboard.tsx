"use client";
import { useCallback, useEffect, useState } from "react";
import { formatPrice, type LaunchDTO, type MyLaunches, type UpdateDTO } from "@/features/launches/types";
import { useRouter } from "next/navigation";
import { api, ApiError, useNow } from "@/features/launches/client/store";
import { localWhen, shortDuration, timeAgo } from "@/features/launches/client/format";
import "@/features/launches/hud.css";
import { KIND_META, RocketIcon } from "@/features/launches/client/icons";

const input =
  "h-11 w-full rounded-[3px] border border-[#6E7FA6] bg-[#020814] px-3 text-[15px] text-[#DCE6FF] placeholder:text-[#DCE6FF]/35 focus:border-[#5FB6FF] focus:outline-none";
const label = "mb-1 block text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/60";
const primary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[3px] bg-gradient-to-b from-[#F7CF85] to-[#E5AE52] px-5 text-sm font-bold text-[#020814] shadow-[0_3px_0_#9a7232] transition-transform active:scale-95 disabled:opacity-60";
const ghost = "inline-flex h-10 items-center justify-center rounded-[3px] border border-[#6E7FA6] px-3 text-sm text-[#DCE6FF]/85 hover:border-[#DCE6FF] disabled:opacity-60";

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

type Form = { title: string; description: string; startsAt: string; durationMinutes: number; url: string; paid: boolean; price: string; capacity: string };
const emptyForm = (): Form => ({ title: "", description: "", startsAt: defaultStart(), durationMinutes: 120, url: "", paid: false, price: "25", capacity: "" });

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

  if (error) return <Shell><p className="rounded-[3px] border border-[#5FB6FF]/50 p-4 text-sm">{error}</p></Shell>;
  if (!data) return <Shell><div className="h-40 animate-pulse rounded-[3px] bg-white/5" /></Shell>;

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
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-[3px] border border-dashed border-[#6E7FA6] p-3 text-sm">
          <span className="text-[#DCE6FF]/70">Admin: manage launches for</span>
          <select value={room || target?.slug || ""} onChange={(e) => pickRoom(e.target.value)} className="h-10 min-w-48 rounded-[3px] border border-[#6E7FA6] bg-[#020814] px-3 text-[15px] text-[#DCE6FF]">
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
          <p className="mt-1 text-sm text-[#DCE6FF]/70">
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
                {target.name} <span className="text-sm font-normal text-[#DCE6FF]/50">· {data.followerCount} followers</span>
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
        <div role="status" className="vtl-pop fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-[3px] bg-gradient-to-b from-[#4aa0ff] to-[#1f6fe0] px-4 py-2 text-sm font-semibold text-white shadow-lg">
          {flash}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-[#020814] px-4 py-6 text-[#DCE6FF] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <a href="/dashboard" className="text-sm text-[#DCE6FF]/60 hover:text-[#DCE6FF]">
          ← Dashboard
        </a>
        <h1 className="mt-2 flex items-center gap-3 text-3xl font-bold">
          <span className="text-[#5FB6FF]"><RocketIcon size={28} /></span> Launch events
        </h1>
        <p className="mb-8 mt-2 max-w-2xl text-[15px] text-[#DCE6FF]/70">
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
      <fieldset className="rounded-[3px] border border-[#6E7FA6]/70 p-3">
        <legend className="px-1 text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/60">Admission</legend>
        <div className="flex gap-2" role="radiogroup" aria-label="Admission">
          {[
            [false, "Free RSVP"],
            [true, "Paid ticket"],
          ].map(([v, l]) => (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={form.paid === v}
              onClick={() => set({ ...form, paid: v as boolean })}
              className={`h-10 flex-1 rounded-[2px] border text-sm ${form.paid === v ? "border-[#5FB6FF] bg-[#5FB6FF]/15 text-[#5FB6FF]" : "border-[#6E7FA6] text-[#DCE6FF]/75"}`}
            >
              {l as string}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {form.paid && (
            <div>
              <label className={label} htmlFor="lp">
                Price (USD)
              </label>
              <input id="lp" type="number" min={1} max={1000} step="0.5" inputMode="decimal" className={input} value={form.price} onChange={(e) => set({ ...form, price: e.target.value })} />
            </div>
          )}
          <div className={form.paid ? "" : "col-span-2"}>
            <label className={label} htmlFor="lc">
              Capacity (optional)
            </label>
            <input id="lc" type="number" min={1} inputMode="numeric" className={input} value={form.capacity} onChange={(e) => set({ ...form, capacity: e.target.value })} placeholder="Unlimited" />
          </div>
        </div>
        {form.paid && <p className="mt-2 text-xs text-[#DCE6FF]/50">Payments are simulated in this demo: buyers see a labelled demo checkout and no card is charged.</p>}
      </fieldset>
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
  return {
    title: f.title,
    description: f.description,
    startsAt: new Date(f.startsAt).toISOString(),
    durationMinutes: f.durationMinutes,
    url: f.url || null,
    ticketPrice: f.paid ? Number(f.price) || null : null,
    capacity: f.capacity ? Number(f.capacity) : null,
  };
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
      <h3 className="text-sm font-bold hp-mono uppercase tracking-[0.12em] text-[#5FB6FF]">Schedule a launch</h3>
      <FormFields form={form} set={setForm} />
      {err && <p className="text-sm text-[#5FB6FF]">{err}</p>}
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
  if (!launches.length) return <p className="text-sm text-[#DCE6FF]/60">No launches yet.</p>;
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/60">Your launches</h3>
      {launches.map((l) => {
        const s = Date.parse(l.startsAt);
        const status = now < s ? "upcoming" : now < s + l.durationMinutes * 60_000 ? "live" : "ended";
        return editing === l.id ? (
          <EditLaunch key={l.id} launch={l} onCancel={() => setEditing(null)} onDone={() => (setEditing(null), onChange("Launch updated."))} />
        ) : (
          <div key={l.id} className="rounded-[3px] border border-[#6E7FA6] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{l.title}</p>
                <p className="text-sm text-[#72C6BD]">{localWhen(l.startsAt)}</p>
                <p className="text-xs text-[#DCE6FF]/55">
                  {status === "upcoming" ? `in ${shortDuration(s - now)}` : status === "live" ? "LIVE now" : "ended"} · {l.rsvpCount}
                  {l.capacity ? ` / ${l.capacity}` : ""} attending · {shortDuration(l.durationMinutes * 60_000)} ·{" "}
                  {l.ticketPriceCents ? `${formatPrice(l.ticketPriceCents)} ticket` : "free RSVP"}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                  status === "live" ? "bg-gradient-to-b from-[#4aa0ff] to-[#1f6fe0] text-white" : status === "upcoming" ? "border border-[#72C6BD] text-[#72C6BD]" : "bg-white/10 text-[#DCE6FF]/60"
                }`}
              >
                {status}
              </span>
            </div>
            {l.ticketPriceCents ? (
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-[3px] bg-white/[0.04] p-3 text-center">
                <div>
                  <p className="text-lg font-semibold tabular-nums">{l.ticketsSold}</p>
                  <p className="text-[10px] hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/50">Tickets sold</p>
                </div>
                <div>
                  <p className="text-lg font-semibold tabular-nums text-[#5FB6FF]">{formatPrice(l.ticketsSold * l.ticketPriceCents)}</p>
                  <p className="text-[10px] hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/50">Revenue (sim.)</p>
                </div>
                <div>
                  <p className="text-lg font-semibold tabular-nums">{l.spotsLeft ?? "∞"}</p>
                  <p className="text-[10px] hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/50">Spots left</p>
                </div>
              </div>
            ) : null}
            <Attendees launchId={l.id} count={l.rsvpCount} />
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

type AttendeeRow = { name: string; username: string; rsvpAt: string; ticketCode: string | null; paidCents: number };

function Attendees({ launchId, count }: { launchId: string; count: number }) {
  const [rows, setRows] = useState<AttendeeRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        const r = await api<{ attendees: AttendeeRow[] }>(`/api/launches/${launchId}/attendees`);
        setRows(r.attendees);
      } catch (e) {
        setErr((e as Error).message);
      }
    }
  };
  if (!count) return null;
  return (
    <div className="mt-3">
      <button type="button" onClick={toggle} aria-expanded={open} className="text-sm font-semibold text-[#72C6BD] hover:underline">
        {open ? "Hide" : "Show"} attendee list ({count})
      </button>
      {open && (
        <div className="mt-2 max-h-64 overflow-y-auto rounded-[3px] border border-white/10">
          {err ? (
            <p className="p-3 text-sm text-[#F08A7E]">{err}</p>
          ) : !rows ? (
            <p className="p-3 text-sm text-[#DCE6FF]/50">Loading…</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-[#141b25] text-[10px] hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/50">
                <tr>
                  <th className="px-3 py-2 font-semibold">Attendee</th>
                  <th className="px-3 py-2 font-semibold">Ticket</th>
                  <th className="px-3 py-2 text-right font-semibold">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map((r) => (
                  <tr key={r.username}>
                    <td className="px-3 py-2">
                      {r.name} <span className="text-xs text-[#DCE6FF]/40">@{r.username}</span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-[#DCE6FF]/70">{r.ticketCode ?? "RSVP"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.paidCents ? formatPrice(r.paidCents) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function EditLaunch({ launch, onCancel, onDone }: { launch: LaunchDTO; onCancel: () => void; onDone: () => void }) {
  const [form, setForm] = useState<Form>({
    title: launch.title,
    description: launch.description,
    startsAt: toLocalInput(launch.startsAt),
    durationMinutes: launch.durationMinutes,
    url: launch.url ?? "",
    paid: !!launch.ticketPriceCents,
    price: launch.ticketPriceCents ? String(launch.ticketPriceCents / 100) : "25",
    capacity: launch.capacity ? String(launch.capacity) : "",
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
      {err && <p className="text-sm text-[#5FB6FF]">{err}</p>}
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
      <h3 className="text-sm font-bold hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">Post an update</h3>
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
            className={`h-10 rounded-full border px-4 text-sm ${f.kind === k ? "border-[#5FB6FF] bg-[#5FB6FF]/15 text-[#5FB6FF]" : "border-[#6E7FA6] text-[#DCE6FF]/75"}`}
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
      {err && <p className="text-sm text-[#5FB6FF]">{err}</p>}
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
      <h3 className="text-sm font-bold hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/60">Recent updates</h3>
      {updates.map((u) => (
        <div key={u.id} className="flex items-start justify-between gap-3 rounded-[3px] border border-[#6E7FA6]/70 px-3 py-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              <span className="text-[#DCE6FF]/50">{KIND_META[u.kind].label} · </span>{u.title}
            </p>
            <p className="text-xs text-[#DCE6FF]/50">
              {timeAgo(u.createdAt, now)} · {u.repostCount} reposts
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 text-xs text-[#DCE6FF]/50 underline hover:text-[#5FB6FF]"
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
