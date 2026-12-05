"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cellTop, TILE_H, TILE_W } from "@/lib/iso";
import { api } from "@/features/launches/client/store";
import type { SponsorKindT, SponsorsAdmin as Data } from "@/features/launches/sponsor-types";
import { formatPrice } from "@/features/launches/types";

const RATE: Record<SponsorKindT, number> = { billboard: 4900, district: 9900, tour_stop: 2900, fascia_led: 3900, atrium_banner: 5900, totem: 1900, stage_wall: 7900, column_wrap: 2400 };
const KIND_LABEL: Record<SponsorKindT, string> = {
  billboard: "Plaza billboard",
  district: "District naming",
  tour_stop: "Guided-tour stop",
  fascia_led: "Mall: fascia LED banner",
  atrium_banner: "Mall: atrium banner",
  totem: "Mall: digital totem",
  stage_wall: "Mall: stage media wall",
  column_wrap: "Mall: column wrap",
};
const KIND_HINT: Record<SponsorKindT, string> = {
  billboard: "Rotates on the Tribe Center LED screen every 8 seconds.",
  district: "Pairs with a named district below (presented by…).",
  tour_stop: "Adds the room to the guided tour as a sponsored stop.",
  fascia_led: "Long LED banners along every terrace's slab edge in the mall; rotates every 8 seconds. Click flies to the store.",
  atrium_banner: "Tall LED banners hanging from the glass dome on both sides of the mall.",
  totem: "Freestanding digital totems at the walkway junctions by the glass lifts.",
  stage_wall: "The big media wall on the Tribe Center stage (shared with the plaza billboard rotation).",
  column_wrap: "LED wraps around the dome's support columns.",
};

const input = "h-10 w-full min-w-0 rounded-[2px] border border-white/15 bg-[#030B1C] px-3 text-sm text-[#DCE6FF] focus:border-[#F2C06B] focus:outline-none";
const label = "mb-1 block hp-label text-[#DCE6FF]/55";
const card = "rounded-[3px] border border-white/10 bg-[#121924]/80 p-5";
const gold = "inline-flex h-10 items-center justify-center rounded-[2px] bg-[#F2C06B] px-4 text-sm font-semibold text-[#020814] disabled:opacity-60";

function localInput(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function SponsorsAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<Data>("/api/launches/sponsors/admin"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request resolves
    void load();
  }, [load]);
  const say = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash(null), 3500);
    void load();
  };

  return (
    <main className="hp-keep-gold mx-auto max-w-6xl px-4 pb-24 pt-6 text-[#DCE6FF] sm:px-8">
      <Link href="/admin" className="text-sm text-[#DCE6FF]/55 hover:text-[#DCE6FF]">
        ← Admin
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Sponsorship</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#DCE6FF]/60">
            Sell placements in the district: the Tribe Center billboard, named districts and sponsored guided-tour stops. Bookings create a{" "}
            <strong className="text-[#9EDDD6]">simulated invoice</strong>: no payment is taken.
          </p>
        </div>
        {data && (
          <div className="flex gap-3">
            <Stat label="Live placements" value={String(data.activeCount)} />
            <Stat label="Booked (simulated)" value={formatPrice(data.bookedCents)} gold />
          </div>
        )}
      </div>
      {err && <p className="mt-6 rounded-[3px] border border-[#F08A7E]/40 p-3 text-sm text-[#F08A7E]">{err}</p>}
      {!data ? (
        <div className="mt-8 h-64 animate-pulse rounded-[3px] bg-white/5" />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="space-y-6">
            <BookSlot data={data} onDone={say} />
            <SlotList data={data} onChange={say} />
          </div>
          <div className="space-y-6">
            <DistrictBuilder data={data} onDone={say} />
            <DistrictList data={data} onChange={say} />
          </div>
        </div>
      )}
      {flash && (
        <div role="status" className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-[3px] bg-[#F2C06B] px-4 py-2 text-sm font-semibold text-[#020814] shadow-lg">
          {flash}
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className="rounded-[3px] border border-white/10 bg-white/[0.03] px-4 py-2 text-right">
      <p className={`text-xl font-semibold tabular-nums ${gold ? "text-[#F2C06B]" : ""}`}>{value}</p>
      <p className="text-[10px] hp-mono uppercase tracking-[0.12em] text-[#DCE6FF]/50">{label}</p>
    </div>
  );
}

function BookSlot({ data, onDone }: { data: Data; onDone: (m: string) => void }) {
  const [f, setF] = useState(() => {
    const s = new Date();
    s.setMinutes(0, 0, 0);
    return { roomSlug: data.rooms[0]?.slug ?? "", kind: "billboard" as SponsorKindT, startsAt: localInput(s), endsAt: localInput(new Date(s.getTime() + 7 * 864e5)), headline: "" };
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const days = Math.max(1, Math.ceil((new Date(f.endsAt).getTime() - new Date(f.startsAt).getTime()) / 864e5) || 1);
  const room = data.rooms.find((r) => r.slug === f.roomSlug);
  return (
    <form
      className={card}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api("/api/launches/sponsors/slots", {
            method: "POST",
            json: { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), headline: f.headline || null },
          });
          onDone(`Booked: ${KIND_LABEL[f.kind]} for ${room?.name ?? f.roomSlug}`);
        } catch (x) {
          setErr((x as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-lg font-semibold">Book a placement</h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Placement">
        {(Object.keys(KIND_LABEL) as SponsorKindT[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={f.kind === k}
            onClick={() => setF({ ...f, kind: k })}
            className={`rounded-[3px] border px-3 py-2 text-left text-sm ${f.kind === k ? "border-[#F2C06B] bg-[#F2C06B]/10" : "border-white/10 hover:border-white/25"}`}
          >
            <span className="block font-semibold">{KIND_LABEL[k]}</span>
            <span className="text-xs text-[#DCE6FF]/50">{formatPrice(RATE[k])}/day</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[#DCE6FF]/50">{KIND_HINT[f.kind]}</p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={label} htmlFor="sr">
            Sponsor (live room)
          </label>
          <select id="sr" className={input} value={f.roomSlug} onChange={(e) => setF({ ...f, roomSlug: e.target.value })}>
            {data.rooms.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="ss">
            Starts
          </label>
          <input id="ss" type="datetime-local" className={input} value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
        </div>
        <div>
          <label className={label} htmlFor="se">
            Ends
          </label>
          <input id="se" type="datetime-local" className={input} value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label className={label} htmlFor="sh">
            Headline (optional, defaults to the room&apos;s tagline)
          </label>
          <input id="sh" maxLength={80} className={input} value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} placeholder="Ship to production from your agent" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[3px] bg-white/[0.04] px-4 py-3">
        <div className="text-sm">
          <span className="text-[#DCE6FF]/60">Simulated invoice: </span>
          <strong className="tabular-nums">{formatPrice(days * RATE[f.kind])}</strong>
          <span className="text-[#DCE6FF]/45">
            {" "}
            ({days} day{days === 1 ? "" : "s"} × {formatPrice(RATE[f.kind])})
          </span>
        </div>
        <button className={gold} disabled={busy || !f.roomSlug}>
          {busy ? "Booking…" : "Book placement"}
        </button>
      </div>
      {err && <p className="mt-2 text-sm text-[#F08A7E]">{err}</p>}
    </form>
  );
}

function SlotList({ data, onChange }: { data: Data; onChange: (m: string) => void }) {
  const [now] = useState(() => Date.now());
  if (!data.slots.length) return null;
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Placements</h2>
      <ul className="mt-3 divide-y divide-white/5">
        {data.slots.map((s) => {
          const live = Date.parse(s.startsAt) <= now && Date.parse(s.endsAt) > now;
          const ended = Date.parse(s.endsAt) <= now;
          return (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: s.brand }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {s.roomName} <span className="font-normal text-[#DCE6FF]/50">· {KIND_LABEL[s.kind]}</span>
                </p>
                <p className="truncate text-xs text-[#DCE6FF]/50">
                  {new Date(s.startsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} –{" "}
                  {new Date(s.endsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                  {s.headline ? ` · “${s.headline}”` : ""}
                </p>
              </div>
              {s.isDemo ? (
                <span className="rounded-md border border-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#DCE6FF]/60">Demo</span>
              ) : (
                <span className="text-xs tabular-nums text-[#DCE6FF]/60">{formatPrice(s.priceCents)}</span>
              )}
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  live ? "bg-[#72C6BD]/20 text-[#72C6BD]" : ended ? "bg-white/5 text-[#DCE6FF]/40" : "bg-[#F2C06B]/15 text-[#F2C06B]"
                }`}
              >
                {live ? "Live" : ended ? "Ended" : "Booked"}
              </span>
              <button
                type="button"
                className="text-xs text-[#DCE6FF]/45 hover:text-[#F08A7E]"
                onClick={async () => {
                  if (!window.confirm("Remove this placement?")) return;
                  await api(`/api/launches/sponsors/slots/${s.id}`, { method: "DELETE" }).catch(() => {});
                  onChange("Placement removed");
                }}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------ districts */

const RANGE = { x0: -3, x1: 4, y0: -3, y1: 4 };
const S = 0.22; // mini-map scale

function DistrictBuilder({ data, onDone }: { data: Data; onDone: (m: string) => void }) {
  const [name, setName] = useState("");
  const [sponsor, setSponsor] = useState(data.rooms[0]?.slug ?? "");
  const [cells, setCells] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const roomAt = useMemo(() => new Map(data.rooms.map((r) => [`${r.x},${r.y}`, r])), [data.rooms]);
  const taken = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of data.districts) for (const [x, y] of d.cells) m.set(`${x},${y}`, d.name);
    return m;
  }, [data.districts]);
  const sponsorBrand = data.rooms.find((r) => r.slug === sponsor)?.brand ?? "#F2C06B";
  const plaza = new Set(["0,0", "1,0", "0,1", "1,1"]);

  const all: { x: number; y: number }[] = [];
  for (let y = RANGE.y0; y <= RANGE.y1; y++) for (let x = RANGE.x0; x <= RANGE.x1; x++) all.push({ x, y });
  const pts = all.map(({ x, y }) => cellTop(x, y));
  const minX = Math.min(...pts.map((p) => p.x)) - TILE_W / 2;
  const maxX = Math.max(...pts.map((p) => p.x)) + TILE_W / 2;
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y)) + TILE_H;

  const toggle = (k: string) => {
    if (plaza.has(k)) return;
    setCells((c) => {
      const n = new Set(c);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  return (
    <form
      className={card}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api("/api/launches/sponsors/districts", {
            method: "POST",
            json: { name, sponsorSlug: sponsor || null, cells: [...cells].map((k) => k.split(",").map(Number)) },
          });
          setCells(new Set());
          setName("");
          onDone(`District "${name}" is live on the map`);
        } catch (x) {
          setErr((x as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-lg font-semibold">Name a district</h2>
      <p className="mt-1 text-xs text-[#DCE6FF]/50">Pick cells on the map, name the area and choose who presents it. Visitors see a light boundary, a ground label and a chip when they pan into it.</p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="dn">
            District name
          </label>
          <input id="dn" required minLength={2} maxLength={40} className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="AI Valley" />
        </div>
        <div>
          <label className={label} htmlFor="dsp">
            Presented by
          </label>
          <select id="dsp" className={input} value={sponsor} onChange={(e) => setSponsor(e.target.value)}>
            <option value="">— no sponsor —</option>
            {data.rooms.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-4 overflow-hidden rounded-[3px] border border-white/10 bg-[#0b1017]">
        <svg viewBox={`${minX * S} ${minY * S} ${(maxX - minX) * S} ${(maxY - minY) * S}`} className="block h-auto w-full touch-manipulation" role="group" aria-label="District cell picker">
          {all.map(({ x, y }) => {
            const k = `${x},${y}`;
            const t = cellTop(x, y);
            const p = [t.x, t.y, t.x + TILE_W / 2, t.y + TILE_H / 2, t.x, t.y + TILE_H, t.x - TILE_W / 2, t.y + TILE_H / 2].map((v) => v * S).join(" ");
            const room = roomAt.get(k);
            const sel = cells.has(k);
            const isPlaza = plaza.has(k);
            const other = taken.get(k);
            return (
              <g key={k} onClick={() => toggle(k)} className={isPlaza ? "" : "cursor-pointer"}>
                <polygon
                  points={p}
                  fill={sel ? sponsorBrand : isPlaza ? "#2a3240" : room ? "#1d2633" : "#121821"}
                  fillOpacity={sel ? 0.55 : 1}
                  stroke={sel ? sponsorBrand : other ? "#F2C06B" : "rgba(220,230,255,0.14)"}
                  strokeWidth={sel ? 1.6 : 0.8}
                  strokeDasharray={other && !sel ? "3 2" : undefined}
                >
                  <title>{`${room ? room.name : isPlaza ? "Tribe Center" : "Open lot"} (${x}, ${y})${other ? ` · in ${other}` : ""}`}</title>
                </polygon>
                {room && <circle cx={t.x * S} cy={(t.y + TILE_H / 2) * S} r={3} fill={room.brand} pointerEvents="none" />}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#DCE6FF]/50">
          {cells.size} cell{cells.size === 1 ? "" : "s"} selected · dots are rooms (brand colour) · dashed = already in a district
        </p>
        <button className={gold} disabled={busy || !cells.size || name.trim().length < 2}>
          {busy ? "Saving…" : "Create district"}
        </button>
      </div>
      {err && <p className="mt-2 text-sm text-[#F08A7E]">{err}</p>}
    </form>
  );
}

function DistrictList({ data, onChange }: { data: Data; onChange: (m: string) => void }) {
  if (!data.districts.length) return null;
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Districts</h2>
      <ul className="mt-3 divide-y divide-white/5">
        {data.districts.map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-3">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: d.sponsor?.brand ?? "#F2C06B", boxShadow: `0 0 10px ${d.sponsor?.brand ?? "#F2C06B"}` }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {d.name}
                {d.sponsor && <span className="font-normal text-[#DCE6FF]/55"> — presented by {d.sponsor.name}</span>}
              </p>
              <p className="text-xs text-[#DCE6FF]/45">
                {d.cells.length} cells{d.endsAt ? ` · until ${new Date(d.endsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}
              </p>
            </div>
            {d.isDemo && <span className="rounded-md border border-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#DCE6FF]/60">Demo</span>}
            <button
              type="button"
              className="text-xs text-[#DCE6FF]/45 hover:text-[#F08A7E]"
              onClick={async () => {
                if (!window.confirm(`Remove district "${d.name}"?`)) return;
                await api(`/api/launches/sponsors/districts/${d.id}`, { method: "DELETE" }).catch(() => {});
                onChange("District removed");
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
