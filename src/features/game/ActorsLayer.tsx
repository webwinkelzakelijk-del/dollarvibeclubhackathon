"use client";
import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { cellTop, TILE_W } from "@/lib/iso";
import { SLAB_HEIGHT, towerTiles } from "@/lib/room-template";
import { key } from "./grid";
import { ReactionArt, Silhouette } from "./art";
import { game, useGame, useHydrated, type Actor } from "./store";
import { act, getGrid, markerFx, renderHooks, useGameEngine } from "./engine";
import s from "./game.module.css";

function ActorView({ a }: { a: Actor }) {
  // Re-rendered by timers (renderHooks.bump) when reactions / bubbles expire.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const emoteOn = a.emote && now - a.emote.at < 2400;
  const chatOn = a.chat && now - a.chat.at < 5000;
  const prompt = useGame((u) => (a.kind === "me" ? u.prompt : null));
  return (
    <div
      ref={(el) => {
        if (el) renderHooks.els.set(a.id, el);
        else renderHooks.els.delete(a.id);
      }}
      className={`${s.actor} ${a.facing.left ? s.facingLeft : ""} ${emoteOn && a.emote?.id === "wave" ? s.waving : ""}`}
      data-actor={a.kind}
    >
      <div className={s.scaler}>
        {prompt?.kind === "enter" && !chatOn ? (
          <button type="button" data-game-ui data-interactive className={s.prompt} onClick={act} onPointerDown={(e) => e.stopPropagation()}>
            Visit {prompt.name}
            <kbd>E</kbd>
          </button>
        ) : null}
        {chatOn ? <div className={s.bubble}>{a.chat!.text}</div> : null}
        {emoteOn && !chatOn && prompt?.kind !== "enter" ? (
          <div key={a.emote!.at} className={s.emote}>
            <ReactionArt id={a.emote!.id} size={18} color={a.emote!.id === "heart" ? "#F2C06B" : "#F4F1E9"} />
          </div>
        ) : null}
        <div className={`${s.tag} ${a.kind === "me" ? s.tagMe : ""} ${a.kind === "npc" ? s.tagNpc : ""}`}>
          {a.kind === "me" ? "You" : a.kind === "npc" ? `${a.name} team` : a.name}
        </div>
        <div style={{ position: "relative" }}>
          {a.kind === "me" ? <span className={s.ring} /> : null}
          <Silhouette look={a.look} muted={a.kind === "npc"} />
        </div>
      </div>
    </div>
  );
}

function Marker() {
  const m = markerFx;
  // eslint-disable-next-line react-hooks/purity
  if (!m || performance.now() - m.at > 900) return null;
  const p = cellTop(m.x, m.y);
  return (
    <div key={m.at} className={s.marker} style={{ transform: `translate(${p.x}px, ${p.y}px)`, zIndex: 0 }}>
      <svg width="36" height="18" viewBox="0 0 36 18" aria-hidden>
        <ellipse cx="18" cy="9" rx="16" ry="7.5" fill="none" stroke="#F2C06B" strokeWidth="1.5" />
        <ellipse cx="18" cy="9" rx="3.5" ry="1.7" fill="#F2C06B" />
      </svg>
    </div>
  );
}

/** World-space actors: you, other visitors, residents and the plaza lamps. Also hosts the game engine. */
export function ActorsLayer() {
  const layerRef = useRef<HTMLDivElement>(null);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const ids = useGame((u) => u.actorIds);
  useGameEngine(layerRef);

  useEffect(() => {
    renderHooks.bump = () => bump();
    // ONE shared frame loop (engine.ts) calls this; write to the DOM only what actually changed.
    const last = new Map<string, string>();
    renderHooks.onFrame = (now: number) => {
      const { actors } = game().sim;
      const grid = getGrid();
      for (const [id, el] of renderHooks.els) {
        const a = actors.get(id);
        if (!a) continue;
        const p = cellTop(a.x, a.y);
        // Rooms raised by votes (towers): stand on the raised floor.
        const room = grid.roomAt.get(key(Math.floor(a.x), Math.floor(a.y)));
        const raise = room ? (towerTiles(room.netVotes) - 1) * SLAB_HEIGHT * (TILE_W / 512) : 0;
        const tf = `translate3d(${p.x.toFixed(1)}px, ${(p.y - raise).toFixed(1)}px, 0)`;
        const sig = `${tf}|${a.moving ? 1 : 0}|${a.facing.left ? 1 : 0}`;
        // now === 0: forced pass after a React render (className was reset) — always write.
        if (now !== 0 && last.get(id) === sig) continue;
        last.set(id, sig);
        el.style.transform = tf;
        el.style.zIndex = String(Math.round(p.y) + 10000);
        el.classList.toggle(s.walking, a.moving);
        el.classList.toggle(s.facingLeft, a.facing.left);
      }
    };
    const t = setInterval(() => markerFx && bump(), 450);
    return () => {
      renderHooks.onFrame = null;
      renderHooks.bump = () => {};
      clearInterval(t);
    };
  }, []);

  // Position freshly rendered actors before paint (no 1-frame jump at the origin).
  useLayoutEffect(() => {
    renderHooks.onFrame?.(0);
  });

  const hydrated = useHydrated();
  if (!hydrated) return <div ref={layerRef} className={s.layer} data-game-layer="actors" />;
  const actors = game().sim.actors;
  return (
    <div ref={layerRef} className={s.layer} data-game-layer="actors">
      <Marker />
      {ids.map((id) => {
        const a = actors.get(id);
        return a ? <ActorView key={id} a={a} /> : null;
      })}
    </div>
  );
}
