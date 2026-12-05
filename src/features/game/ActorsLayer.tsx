"use client";
import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { cellTop } from "@/lib/iso";
import { AVATAR_COLORS } from "./looks";
import { AvatarArt, EmoteArt } from "./art";
import { game, useGame, type Actor } from "./store";
import { act, markerFx, renderHooks, useGameEngine } from "./engine";
import { Lamps } from "./Lamps";
import s from "./game.module.css";

function ActorView({ a }: { a: Actor }) {
  // Re-rendered by timers (renderHooks.bump) when emotes / bubbles expire.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const emoteOn = a.emote && now - a.emote.at < 2400;
  const chatOn = a.chat && now - a.chat.at < 5000;
  const prompt = useGame((u) => (a.kind === "me" ? u.prompt : null));
  const color = AVATAR_COLORS[a.look.color];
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
        {prompt && !chatOn ? (
          <button type="button" data-game-ui className={s.prompt} onClick={act} onPointerDown={(e) => e.stopPropagation()}>
            {prompt.kind === "enter" ? `Enter ${prompt.name}` : "Meet the owner"}
            <kbd>E</kbd>
          </button>
        ) : null}
        {chatOn ? <div className={s.bubble}>{a.chat!.text}</div> : null}
        {emoteOn && !chatOn && !prompt ? (
          <div key={a.emote!.at} className={s.emote}>
            <EmoteArt id={a.emote!.id} />
          </div>
        ) : null}
        <div className={`${s.tag} ${a.kind === "me" ? s.tagMe : ""} ${a.kind === "npc" ? s.tagNpc : ""}`}>
          {a.kind === "npc" ? <span className={s.npcBadge}>RESIDENT</span> : <span className={s.dot} style={{ background: color }} />}
          <span>{a.kind === "me" ? `${a.name} (you)` : a.name}</span>
        </div>
        <AvatarArt look={a.look} back={a.facing.back} npc={a.kind === "npc"} />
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
      <svg width="44" height="22" viewBox="0 0 44 22" aria-hidden>
        <ellipse cx="22" cy="11" rx="20" ry="9.5" fill="none" stroke="#F2C06B" strokeWidth="2.5" />
        <ellipse cx="22" cy="11" rx="7" ry="3.3" fill="#F2C06B" />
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
    renderHooks.onFrame = () => {
      const { actors } = game().sim;
      for (const [id, el] of renderHooks.els) {
        const a = actors.get(id);
        if (!a) continue;
        const p = cellTop(a.x, a.y);
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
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

  const actors = game().sim.actors;
  return (
    <div ref={layerRef} className={s.layer} data-game-layer="actors">
      <Lamps />
      <Marker />
      {ids.map((id) => {
        const a = actors.get(id);
        return a ? <ActorView key={id} a={a} /> : null;
      })}
    </div>
  );
}
