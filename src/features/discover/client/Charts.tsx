"use client";
/**
 * #10 TRIBE CHARTS HUD panel: the four weekly boards as tabs. A row flies to the brand (hover lights it); the
 * arrow opens the room.
 */
import { useEffect, useRef, useState } from "react";
import { holoGsap } from "@/features/holo/ui/motion";
import { prefersReducedMotion } from "@/features/holo/tokens";
import { holoSound } from "@/features/holo/ui/sound";
import type { ChartKey } from "../types";
import { useCharts } from "./charts-data";
import type { DiscoverHost } from "./host";

export function ChartsPanel({ host, onClose }: { host: DiscoverHost; onClose: () => void }) {
  const charts = useCharts(true);
  const [tab, setTab] = useState<ChartKey>("votes");
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const board = charts?.boards.find((b) => b.key === tab) ?? null;

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    holoGsap().fromTo(el, { autoAlpha: 0, x: 24 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: "expo.out" });
  }, []);
  useEffect(() => {
    const el = listRef.current;
    if (!el || prefersReducedMotion()) return;
    holoGsap().fromTo(el.children, { autoAlpha: 0, x: 14 }, { autoAlpha: 1, x: 0, duration: 0.4, stagger: 0.045, ease: "expo.out", clearProps: "transform" });
  }, [tab, charts?.at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const max = board?.rows.reduce((m, r) => Math.max(m, Math.abs(r.value)), 0) || 1;

  return (
    <div ref={ref} className="holo dsc-panel dsc-charts holo-cut holo-cut-tl holo-cut-br holo-hair" role="dialog" aria-label="Tribe Charts">
      <div className="dsc-panel-head">
        <span className="holo-label">Tribe Charts</span>
        <span className="holo-label holo-label-sm holo-dim">this week</span>
        <button type="button" className="dsc-x" onClick={onClose} aria-label="Close Tribe Charts">
          ✕
        </button>
      </div>
      <div className="dsc-tabs" role="tablist">
        {(charts?.boards ?? []).map((b) => (
          <button
            key={b.key}
            type="button"
            role="tab"
            aria-selected={b.key === tab}
            className={`dsc-tab${b.key === tab ? " is-on" : ""}`}
            onClick={() => {
              holoSound.play("tick");
              setTab(b.key);
            }}
          >
            {b.title}
          </button>
        ))}
      </div>
      {board && <div className="holo-label holo-label-sm holo-dim dsc-blurb">{board.blurb}</div>}
      <ol ref={listRef} className="dsc-rank" key={tab}>
        {board?.rows.map((r, i) => (
          <li key={r.slug}>
            <button
              type="button"
              className="dsc-rank-row"
              onPointerEnter={() => host.setHover(r.slug)}
              onPointerLeave={() => host.setHover(null)}
              onClick={() => {
                void host.blocks?.flyToBrand?.(r.slug);
                host.setHover(r.slug);
              }}
              style={r.brand ? ({ "--dsc-accent": r.brand } as React.CSSProperties) : undefined}
            >
              <span className={`holo-num dsc-rank-n${i === 0 ? " is-top" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
              <span className="dsc-rank-main">
                <span className="dsc-rank-name">
                  {r.name}
                  {r.demo && <span className="dsc-demo">DEMO</span>}
                </span>
                <span className="dsc-rank-bar" aria-hidden>
                  <i style={{ width: `${Math.max(6, (Math.abs(r.value) / max) * 100)}%` }} />
                </span>
              </span>
              <span className="holo-num dsc-rank-v">{r.label}</span>
            </button>
            <button type="button" className="dsc-rank-go" aria-label={`Open ${r.name}'s room`} onClick={() => host.enterRoom(r.slug)}>
              ▸
            </button>
          </li>
        ))}
        {board && !board.rows.length && <li className="dsc-empty">{board.key === "votes" ? "No votes yet: open a room and vote it up." : "Counting visits: check back in a bit."}</li>}
        {!charts && <li className="dsc-empty">Loading the charts…</li>}
      </ol>
      {board?.fallback && <div className="holo-label holo-label-sm holo-dim dsc-blurb">Nobody voted this week yet: showing all-time</div>}
    </div>
  );
}
