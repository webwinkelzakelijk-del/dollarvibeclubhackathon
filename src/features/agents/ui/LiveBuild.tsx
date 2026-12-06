"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StepDTO } from "../server/steps";
import type { LiveState } from "../server/live";

/**
 * F-4 LIVE BUILD view: a holographic construction preview of the owner's latest (private) draft + the
 * agent's step log, streamed over a private SSE (/api/agents/live/stream). Used by /dashboard/agent-live (owner),
 * /live/<token> (someone the owner shared the link with) and the in-world dock (compact).
 */

type State = LiveState & { via: "owner" | "admin" | "share" };
const REPAINT = new Set(["room", "art", "kit", "brand", "space", "profile", "links", "files", "review"]);

const STATUS_LABEL: Record<string, string> = { draft: "Private draft", submitted: "In review", approved: "Approved", changes_requested: "Changes requested", superseded: "Superseded" };

function q(token?: string, owner?: string) {
  const p = new URLSearchParams();
  if (token) p.set("token", token);
  if (owner) p.set("owner", owner);
  const s = p.toString();
  return s ? `?${s}` : "";
}

function hhmm(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export function useLiveBuild(opts: { token?: string; owner?: string; enabled?: boolean }) {
  const { token, owner, enabled = true } = opts;
  const [state, setState] = useState<State | null>(null);
  const [steps, setSteps] = useState<StepDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<number>(0);
  const lastId = useRef(0);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agents/live${q(token, owner)}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setState(j as State);
      setSteps((prev) => {
        const map = new Map<number, StepDTO>();
        for (const s of [...(j.steps as StepDTO[]), ...prev]) map.set(s.id, s);
        const all = [...map.values()].sort((a, b) => a.id - b.id).slice(-120);
        lastId.current = Math.max(lastId.current, all[all.length - 1]?.id ?? 0);
        return all;
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the live build.");
    }
  }, [token, owner]);

  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled || !state) return;
    const es = new EventSource(`/api/agents/live/stream${q(token, owner)}${q(token, owner) ? "&" : "?"}since=${lastId.current}`);
    es.addEventListener("step", (ev) => {
      try {
        const s = JSON.parse((ev as MessageEvent).data) as StepDTO;
        if (s.id <= lastId.current) return;
        lastId.current = s.id;
        setSteps((prev) => [...prev, s].slice(-120));
        setFresh(s.id);
        if (REPAINT.has(s.kind)) {
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void load(), 350);
        } else setState((st) => (st ? { ...st, agentActive: true } : st));
      } catch {}
    });
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, !!state, token, owner]);

  return { state, steps, error, fresh, reload: load };
}

/* ---------------------------------- hologram ---------------------------------- */

/** Wireframe plot + tower (iso), teal lines, floors print one by one. Pure SVG: no WebGL on the dashboard. */
function HoloPlot({ floors, stamp, brand }: { floors: number; stamp: number; brand: string | null }) {
  const W = 400;
  const H = 344;
  const cx = W / 2;
  const cy = 250;
  const hw = 150;
  const hh = 75;
  const fw = 0.56; // tower footprint
  const fh = 34;
  const n = Math.max(1, Math.min(8, floors));
  const P = (x: number, y: number) => [cx + (x - y) * hw, cy - hh + (x + y) * hh] as const; // x,y in 0..1 over the plot diamond
  const grid: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const [ax, ay] = P(t, 0);
    const [bx, by] = P(t, 1);
    const [cx2, cy2] = P(0, t);
    const [dx, dy] = P(1, t);
    grid.push(`M${ax} ${ay}L${bx} ${by}`, `M${cx2} ${cy2}L${dx} ${dy}`);
  }
  const a = (1 - fw) / 2;
  const b = 1 - a;
  const foot = [P(a, a), P(b, a), P(b, b), P(a, b)];
  const ring = (lift: number) => foot.map(([x, y]) => `${x},${y - lift}`).join(" ");
  return (
    <svg className="ag-stage__grid" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
      <defs>
        <linearGradient id="ag-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#72C6BD" stopOpacity="0.0" />
          <stop offset="1" stopColor="#72C6BD" stopOpacity="0.16" />
        </linearGradient>
      </defs>
      <polygon points={[P(0, 0), P(1, 0), P(1, 1), P(0, 1)].map(([x, y]) => `${x},${y}`).join(" ")} fill="rgba(86,102,117,0.10)" stroke="rgba(244,241,233,0.35)" strokeWidth="1" />
      <path d={grid.join("")} stroke="rgba(86,102,117,0.55)" strokeWidth="0.6" fill="none" />
      <polygon points={ring(0)} fill="url(#ag-fade)" stroke={brand ?? "#F2C06B"} strokeOpacity="0.8" strokeWidth="1.2" />
      <g key={stamp}>
        {Array.from({ length: n }, (_, i) => (
          <g key={i} style={{ animation: `ag-step-in .5s ${0.12 * i}s both` }}>
            <polygon points={ring((i + 1) * fh)} fill="none" stroke="#72C6BD" strokeOpacity={0.35 + (0.4 * (i + 1)) / n} strokeWidth="0.9" />
            {foot.map(([x, y], k) => (
              <line key={k} x1={x} y1={y - i * fh} x2={x} y2={y - (i + 1) * fh} stroke="#72C6BD" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="3 3" />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}

export function LiveBuild({ token, owner, compact = false, worldHref }: { token?: string; owner?: string; compact?: boolean; worldHref?: string }) {
  const { state, steps, error, fresh } = useLiveBuild({ token, owner });
  const [printing, setPrinting] = useState(0);
  const lastArt = useRef<string | null>(null);

  useEffect(() => {
    const art = state?.latest?.artUrl ?? null;
    if (art && art !== lastArt.current) {
      lastArt.current = art;
      setPrinting((p) => p + 1);
    }
  }, [state?.latest?.artUrl]);

  const reversed = useMemo(() => [...steps].reverse(), [steps]);
  const l = state?.latest ?? null;
  const live = !!state?.agentActive;

  if (error && !state)
    return (
      <div className="ag-root ag-frame p-6">
        <p className="ag-label">Live build</p>
        <p className="mt-2 text-sm text-[#F4F1E9]/70">{error}</p>
      </div>
    );

  const stage = (
    <div className="ag-frame ag-stage" aria-label="Holographic construction preview">
      <HoloPlot floors={l?.floors ?? 2} stamp={printing} brand={l?.brand?.primary ?? null} />
      {l ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={printing} className="ag-stage__art is-printing" src={l.artUrl} alt={`Draft room art: ${l.name}`} />
      ) : (
        <div className="ag-stage__empty">
          <div>
            <p className="ag-label">Plot reserved</p>
            <p className="mt-2 max-w-[28ch] text-sm text-[#F4F1E9]/65">Waiting for your agent. Ask Claude Code, Codex or Gemini CLI to build your room; every call shows up here live.</p>
          </div>
        </div>
      )}
      <div className="ag-stage__tint" />
      <div key={`b${fresh}`} className={`ag-beam${fresh ? " is-on" : ""}`} />
      <div className="ag-hud ag-hud--top">
        <span className={`ag-chip ${live ? "ag-chip--teal" : ""}`}>
          <span className={`ag-dot${live ? " is-live" : ""}`} /> {live ? "Agent building" : "Idle"}
        </span>
        {l && <span className={`ag-chip ${l.status === "approved" ? "ag-chip--teal" : "ag-chip--gold"}`}>{STATUS_LABEL[l.status] ?? l.status} · v{l.version}</span>}
      </div>
      {l && (
        <div className="ag-hud ag-hud--bottom">
          <span className="ag-sign">
            {l.brand && <span className="ag-swatch" style={{ background: l.brand.primary }} />}
            {l.sign}
          </span>
          {!compact && (
            <span className="ag-chip">
              {l.floors} fl · {l.style ?? "kit"}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (compact)
    return (
      <div className="ag-root">
        {stage}
        <ul className="mt-2 space-y-1">
          {reversed.slice(0, 3).map((s) => (
            <li key={s.id} className={`truncate text-[12.5px] ${s.ok ? "text-[#F4F1E9]/85" : "text-[#F4F1E9]/45"}`}>
              <span className="ag-mono mr-2 text-[10.5px] text-[#566675]">{hhmm(s.at)}</span>
              {s.summary}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <div className="ag-root ag-live">
      <div>
        {stage}
        {l && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-[#F4F1E9]/70">
            <span className="text-[#F4F1E9]">{l.name}</span>
            <span className="text-[#566675]">·</span>
            <span>{l.category}</span>
            <span className="text-[#566675]">·</span>
            <span className="truncate">{l.tagline}</span>
          </div>
        )}
        {state && (
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="ag-chip">{state.extras.links} links</span>
            <span className="ag-chip">{state.extras.downloads} downloads</span>
            <span className="ag-chip">{state.extras.hours ? "hours set" : "no hours"}</span>
            {state.extras.dirty && <span className="ag-chip ag-chip--gold">unsaved extras</span>}
            {worldHref && state.via !== "share" && (
              <a className="ag-chip ag-chip--teal" href={worldHref}>
                See it in the world ›
              </a>
            )}
          </div>
        )}
      </div>
      <div className="ag-frame ag-log p-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <p className="ag-label">Step log</p>
          <p className="ag-label">{steps.length ? `${steps.length} steps` : "streaming"}</p>
        </div>
        {reversed.length ? (
          <ol className="ag-log__list" aria-live="polite">
            {reversed.map((s) => (
              <li key={s.id} className={`ag-step${s.id === fresh ? " is-new" : ""}${s.ok ? "" : " is-failed"}`}>
                <span className="ag-step__time">{hhmm(s.at)}</span>
                <div>
                  <div>{s.summary}</div>
                  <div className="ag-step__meta">
                    <b>{s.source}</b>
                    <span>{s.tool}</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="grid flex-1 place-items-center p-6 text-center text-sm text-[#F4F1E9]/55">No agent steps yet. They stream in here the moment your agent calls a tool.</div>
        )}
      </div>
    </div>
  );
}
