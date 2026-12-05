"use client";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useWorld } from "@/extensions/world-context";
import type { WorldEvent } from "@/lib/events";
import { cellTop, worldToCell, type Pt } from "@/lib/iso";
import { buildGrid, isPlaza, isWalkable, key, mainframeSpot, planPath, type Grid } from "./grid";
import { game, setUi, syncActorIds, type Actor } from "./store";
import { REACTIONS, guestName, isLook, type ReactionId } from "./looks";
import { heartbeatDue, sendLeave, sendPresence } from "./net";
import { act, emote, renderHooks, setActWorld } from "./engine-lite";
export { act, emote, renderHooks };
import { npcAt, npcLook, pickResidents } from "./npc";
import { localHour } from "./time";
import s from "./game.module.css";
import { usePassportSync } from "./passport-sync";

export const SPEED = 290; // world px / s
const STALE_MS = 30_000;

export const input = { keys: new Set<string>() };

let path: Pt[] = [];
let grid: Grid = { walk: new Set(), roomAt: new Map() };
export let markerFx: { x: number; y: number; at: number } | null = null;

export function getGrid() {
  return grid;
}

export function walkTo(p: Pt, showMarker = true): boolean {
  const { me } = game().sim;
  const pts = planPath(grid, me, p);
  if (!pts) return false;
  path = pts;
  if (showMarker) {
    const last = pts[pts.length - 1];
    markerFx = { x: last.x, y: last.y, at: performance.now() };
    renderHooks.bump();
  }
  return true;
}

function facingFrom(dx: number, dy: number, prev: Actor["facing"]): Actor["facing"] {
  // dx, dy in WORLD px
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return prev;
  return { left: Math.abs(dx) > 0.3 ? dx < 0 : prev.left, back: Math.abs(dy) > 0.3 ? dy < 0 : prev.back };
}

/** Move continuous cell position by a world-space delta with wall sliding. */
function tryMove(a: Actor, wdx: number, wdy: number): boolean {
  const c0 = cellTop(a.x, a.y);
  const n = worldToCell(c0.x + wdx, c0.y + wdy);
  const ok = (x: number, y: number) => {
    const m = 0.1;
    return isWalkable(grid, x - m, y - m) && isWalkable(grid, x + m, y - m) && isWalkable(grid, x - m, y + m) && isWalkable(grid, x + m, y + m);
  };
  if (ok(n.x, n.y)) {
    a.x = n.x;
    a.y = n.y;
    return true;
  }
  if (ok(n.x, a.y)) {
    a.x = n.x;
    return true;
  }
  if (ok(a.x, n.y)) {
    a.y = n.y;
    return true;
  }
  return false;
}

function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

function findStage(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur && cur !== document.body) {
    if (getComputedStyle(cur).transform !== "none") return cur;
    cur = cur.parentElement;
  }
  return null;
}

/** Remote presence payload -> actor. */
function onAvatar(p: Record<string, unknown>) {
  const s = game();
  const id = typeof p.clientId === "string" ? p.clientId : "";
  if (!id || id === s.clientId) return;
  if (p.leave) {
    if (s.sim.actors.delete(id)) syncActorIds();
    return;
  }
  const x = Number(p.x);
  const y = Number(p.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  let a = s.sim.actors.get(id);
  const isNew = !a;
  if (!a) {
    a = {
      id,
      kind: "remote",
      name: String(p.name ?? guestName(id)).slice(0, 40),
      look: isLook(p.look) ? p.look : { tone: 0, style: "suit" },
      x,
      y,
      tx: x,
      ty: y,
      facing: { left: false, back: false },
      moving: false,
      emote: null,
      chat: null,
      seen: Date.now(),
    };
    s.sim.actors.set(id, a);
  }
  a.tx = x;
  a.ty = y;
  a.seen = Date.now();
  a.userId = typeof p.userId === "string" ? p.userId : null;
  const name = String(p.name ?? a.name).slice(0, 40);
  const look = isLook(p.look) ? p.look : a.look;
  const f = p.facing as Actor["facing"] | undefined;
  let changed = name !== a.name || look.tone !== a.look.tone || look.style !== a.look.style;
  a.name = name;
  a.look = look;
  if (f && typeof f === "object") {
    const nf = { left: !!f.left, back: !!f.back };
    if (!a.moving && (nf.left !== a.facing.left || nf.back !== a.facing.back)) changed = true;
    if (!a.moving) a.facing = nf;
  }
  const e = p.emote as { id?: string; at?: number } | null;
  if (e && REACTIONS.includes(e.id as ReactionId) && typeof e.at === "number" && (!a.emote || e.at > a.emote.at) && Date.now() - e.at < 5000) {
    // Use local receive time so clock skew between devices never hides the emote.
    a.emote = { id: e.id as ReactionId, at: Date.now() };
    changed = true;
    setTimeout(() => renderHooks.bump(), 2500);
  }
  if (isNew) {
    syncActorIds();
    if (p.hello) setTimeout(() => sendPresence({ force: true }), 200 + Math.random() * 1200);
  } else if (changed) renderHooks.bump();
}

function onChat(p: Record<string, unknown>) {
  const s = game();
  const text = String(p.text ?? "").trim().slice(0, 160);
  if (!text) return;
  const cid = typeof p.clientId === "string" ? p.clientId : null;
  const uid = typeof p.userId === "string" ? p.userId : null;
  const name = typeof p.name === "string" ? p.name : null;
  let target: Actor | undefined = cid ? s.sim.actors.get(cid) : undefined;
  if (!target && uid) target = [...s.sim.actors.values()].find((a) => a.userId === uid);
  if (!target && name) target = [...s.sim.actors.values()].find((a) => a.kind !== "npc" && a.name === name);
  if (!target) return;
  target.chat = { text, at: Date.now() };
  renderHooks.bump();
  setTimeout(() => renderHooks.bump(), 5100);
}

/**
 * The game engine: mounted once by ActorsLayer. Owns the rAF loop, input, networking,
 * residents, prompts and camera follow.
 */
export function useGameEngine(layerRef: React.RefObject<HTMLDivElement | null>) {
  const world = useWorld();
  const worldLatest = useRef(world);
  const g = useMemo(() => buildGrid(world.rooms), [world.rooms]);
  useLayoutEffect(() => {
    worldLatest.current = world;
    setActWorld(world);
    grid = g;
  });
  usePassportSync(world);

  // Name follows the signed-in viewer.
  useEffect(() => {
    const { me } = game().sim;
    me.name = world.viewer?.displayName?.slice(0, 40) || guestName(me.id);
    renderHooks.bump();
    sendPresence({ force: true });
  }, [world.viewer]);

  // Spawn on the plaza; say hello so others reply with their positions.
  useEffect(() => {
    const { me } = game().sim;
    if (!isWalkable(grid, me.x, me.y)) {
      me.x = 0.6 + Math.random() * 0.8;
      me.y = 0.6 + Math.random() * 0.8;
    }
    sendPresence({ hello: true });
    const leave = () => sendLeave();
    // Hidden tab: stop heartbeats (others drop us after 30 s) and pause animations; say hello on return.
    const vis = () => {
      layerRef.current?.classList.toggle(s.paused, document.hidden);
      if (!document.hidden) sendPresence({ hello: true });
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", vis);
    // One-time onboarding, as a quiet host toast.
    let hintTimer: ReturnType<typeof setTimeout> | undefined;
    if (!game().ui.hintSeen) {
      hintTimer = setTimeout(() => {
        worldLatest.current.toast(
          window.matchMedia("(pointer: coarse)").matches
            ? "You're on the map. Tap the plaza to walk; tap a place to visit."
            : "You're on the map. Click the plaza or double-click to walk; click a place to visit. Arrow keys move, E enters a nearby place.",
          { tone: "info", durationMs: 6500 },
        );
        setUi({ hintSeen: true });
      }, 2500);
    }
    return () => {
      clearTimeout(hintTimer);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", vis);
      sendLeave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live events (single shared SSE via the host).
  useEffect(
    () =>
      world.onWorldEvent((e: WorldEvent) => {
        if (e.type === "game.avatar") onAvatar(e.payload);
        else if (e.type === "chat.message") onChat(e.payload);
      }),
    [world],
  );

  // Host entered a room (tap on a room, search, tour...) -> walk your avatar in to its screen.
  const entered = world.enteredSlug;
  useEffect(() => {
    if (!entered) return;
    const room = world.roomBySlug(entered);
    if (!room) return;
    walkTo(mainframeSpot(room), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entered]);

  // Live clock for day/night.
  useEffect(() => {
    const tick = () => setUi({ liveHour: localHour() });
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  // Counter-scale actors so they stay legible when zoomed out.
  useEffect(() => {
    const apply = (z: number) => {
      const sc = Math.min(1.8, Math.max(1, 0.55 / Math.max(0.05, z)));
      const el = layerRef.current;
      if (!el) return;
      el.style.setProperty("--game-s", sc.toFixed(3));
      // Far out: hide resident labels and still the stride/breathing animations.
      el.classList.toggle(s.farOut, z < 0.42);
      el.classList.toggle(s.quiet, z < 1.6); // resident "<Brand> team" tags only when zoomed in close
    };
    apply(world.camera.get().zoom);
    return world.camera.onChange((c) => apply(c.zoom));
  }, [world.camera, layerRef]);

  // Keyboard.
  useEffect(() => {
    const MOVE = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (MOVE.has(k)) {
        input.keys.add(k);
        path = [];
        if (k.startsWith("arrow")) e.preventDefault();
      } else if (k === "e" || (k === "enter" && game().ui.prompt)) {
        if (game().ui.prompt) {
          e.preventDefault();
          act();
        }
      } else if (/^[1-3]$/.test(k)) {
        emote(REACTIONS[Number(k) - 1]);
      } else if (k === "escape") {
        setUi({ panel: null });
      }
    };
    const up = (e: KeyboardEvent) => input.keys.delete(e.key.toLowerCase());
    const blur = () => input.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Click / tap to walk (see docs/game.md for the rules that keep pan + tap-to-enter intact).
  useEffect(() => {
    let downAt: { x: number; y: number; t: number; entered: string | null } | null = null;
    const pd = (e: PointerEvent) => {
      // Remember which room we were in BEFORE this tap: a tap that makes the host enter a room
      // must not also count as "walk inside the current room".
      downAt = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now(), entered: worldLatest.current.enteredSlug } : null;
    };
    const click = (e: MouseEvent) => {
      const w = worldLatest.current;
      if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8 || performance.now() - downAt.t > 700) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest("[data-game-ui]")) return;
      // host integration: a tap the host used to enter a building (3D facades overlap plaza cells) never walks
      const tapRoom = Number(document.querySelector<HTMLElement>(".vt-viewport")?.dataset.tapRoom ?? 0);
      if (tapRoom && performance.now() - tapRoom < 600) return;
      const stage = findStage(layerRef.current);
      const surface = stage?.parentElement;
      if (!stage || !surface || !surface.contains(target)) return;
      const inStage = stage.contains(target);
      if (!inStage && target.closest("button, a, input, textarea, select, [role=dialog], [role=button]")) return;
      const wp = w.camera.screenToWorld(e.clientX, e.clientY);
      const c = worldToCell(wp.x, wp.y);
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      if (!grid.walk.has(key(cx, cy))) return;
      // Plaza floor, a double-click anywhere walkable, or a spot inside the room you're in.
      // A single tap on another room is the host's (it enters it); the "entered" effect walks you in.
      if (isPlaza(cx, cy) || e.detail >= 2 || (downAt.entered && grid.roomAt.get(key(cx, cy))?.slug === downAt.entered)) {
        walkTo(c);
      }
    };
    window.addEventListener("pointerdown", pd, true);
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("pointerdown", pd, true);
      window.removeEventListener("click", click, true);
    };
  }, [layerRef]);

  // The frame loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSweep = 0;
    let lastCam = { x: NaN, y: NaN };
    let wasMoving = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = game();
      const me = s.sim.me;
      const w = worldLatest.current;

      // --- me: keyboard / joystick / path
      let vx = 0;
      let vy = 0;
      const k = input.keys;
      if (k.has("w") || k.has("arrowup")) vy -= 1;
      if (k.has("s") || k.has("arrowdown")) vy += 1;
      if (k.has("a") || k.has("arrowleft")) vx -= 1;
      if (k.has("d") || k.has("arrowright")) vx += 1;
      let moving = false;
      const before = cellTop(me.x, me.y);
      if (vx || vy) {
        path = [];
        const len = Math.hypot(vx, vy);
        const m = Math.min(1, len);
        // screen-space direction; iso tiles are 2:1 so vertical feels slower — compensate a bit
        moving = tryMove(me, (vx / len) * SPEED * m * dt, (vy / len) * SPEED * 0.75 * m * dt);
      } else if (path.length) {
        let budget = SPEED * dt;
        while (budget > 0 && path.length) {
          const cur = cellTop(me.x, me.y);
          const tgt = cellTop(path[0].x, path[0].y);
          const d = Math.hypot(tgt.x - cur.x, tgt.y - cur.y);
          if (d <= budget) {
            me.x = path[0].x;
            me.y = path[0].y;
            path.shift();
            budget -= d;
          } else {
            const n = worldToCell(cur.x + ((tgt.x - cur.x) / d) * budget, cur.y + ((tgt.y - cur.y) / d) * budget);
            me.x = n.x;
            me.y = n.y;
            budget = 0;
          }
        }
        moving = true;
      }
      const after = cellTop(me.x, me.y);
      const nf = facingFrom(after.x - before.x, after.y - before.y, me.facing);
      if (nf.left !== me.facing.left || nf.back !== me.facing.back) {
        me.facing = nf;
        renderHooks.bump();
      }
      me.moving = moving;
      if (moving) sendPresence();
      else if (wasMoving) sendPresence({ force: true });
      else if (heartbeatDue() && !document.hidden) sendPresence({ force: true });
      wasMoving = moving;

      // --- remotes: glide toward their latest network position
      for (const a of s.sim.actors.values()) {
        if (a.kind !== "remote") continue;
        const cur = cellTop(a.x, a.y);
        const tgt = cellTop(a.tx, a.ty);
        const d = Math.hypot(tgt.x - cur.x, tgt.y - cur.y);
        if (d > 600) {
          a.x = a.tx;
          a.y = a.ty;
          a.moving = false;
        } else if (d > 1) {
          const step = Math.min(d, Math.max(SPEED * 1.15 * dt, d * 6 * dt));
          const n = worldToCell(cur.x + ((tgt.x - cur.x) / d) * step, cur.y + ((tgt.y - cur.y) / d) * step);
          a.x = n.x;
          a.y = n.y;
          const f = facingFrom(tgt.x - cur.x, tgt.y - cur.y, a.facing);
          if (f.left !== a.facing.left || f.back !== a.facing.back) {
            a.facing = f;
            renderHooks.bump();
          }
          a.moving = true;
        } else a.moving = false;
      }

      // --- residents + stale sweep (2x per second)
      if (now - lastSweep > 500) {
        lastSweep = now;
        const t = Date.now();
        let dirty = false;
        for (const a of [...s.sim.actors.values()])
          if (a.kind === "remote" && t - a.seen > STALE_MS) {
            s.sim.actors.delete(a.id);
            dirty = true;
          }
        const humans = [...s.sim.actors.values()].filter((a) => a.kind !== "npc").length;
        const want = pickResidents(w.rooms, humans, t);
        const wantIds = new Set(want.map((r) => `npc:${r.slug}`));
        for (const a of [...s.sim.actors.values()])
          if (a.kind === "npc" && !wantIds.has(a.id)) {
            s.sim.actors.delete(a.id);
            dirty = true;
          }
        for (const r of want) {
          const id = `npc:${r.slug}`;
          if (!s.sim.actors.has(id)) {
            const st = npcAt(grid, r, t);
            s.sim.actors.set(id, {
              id,
              kind: "npc",
              name: r.profile.name,
              homeSlug: r.slug,
              look: npcLook(r.slug),
              x: st.x,
              y: st.y,
              tx: st.x,
              ty: st.y,
              facing: { left: false, back: false },
              moving: false,
              emote: null,
              chat: null,
              seen: t,
            });
            dirty = true;
          }
        }
        if (dirty) syncActorIds();
      }
      const t = Date.now();
      for (const a of s.sim.actors.values()) {
        if (a.kind !== "npc" || !a.homeSlug) continue;
        const r = w.roomBySlug(a.homeSlug);
        if (!r) continue;
        const st = npcAt(grid, r, t);
        a.x = st.x;
        a.y = st.y;
        a.moving = st.moving;
        if (st.moving) {
          const wx = (st.vx - st.vy) * 128;
          const wy = (st.vx + st.vy) * 64;
          const f = facingFrom(wx, wy, a.facing);
          if (f.left !== a.facing.left || f.back !== a.facing.back) {
            a.facing = f;
            renderHooks.bump();
          }
        }
        if (st.waveAt && (!a.emote || a.emote.at !== st.waveAt)) {
          a.emote = { id: "wave", at: st.waveAt };
          a.facing = { left: a.facing.left, back: false };
          renderHooks.bump();
          setTimeout(() => renderHooks.bump(), 2500);
        }
      }

      // --- contextual prompt
      const ui = s.ui;
      let prompt: typeof ui.prompt = null;
      if (!moving) {
        const room = grid.roomAt.get(key(Math.floor(me.x), Math.floor(me.y)));
        if (room) {
          if (w.enteredSlug !== room.slug) prompt = { kind: "enter", slug: room.slug, name: room.profile.name };
          else if (w.profileSlug !== room.slug) {
            const mf = mainframeSpot(room);
            const a = cellTop(mf.x, mf.y);
            const b = cellTop(me.x, me.y);
            if (Math.hypot(a.x - b.x, a.y - b.y) < 60) prompt = { kind: "profile", slug: room.slug, name: room.profile.name };
          }
        }
      }
      if (prompt?.slug !== ui.prompt?.slug || prompt?.kind !== ui.prompt?.kind) setUi({ prompt });

      // --- camera follow
      if (ui.follow) {
        const p = cellTop(me.x, me.y);
        if (Math.abs(p.x - lastCam.x) > 0.5 || Math.abs(p.y - lastCam.y) > 0.5) {
          lastCam = p;
          w.camera.panTo(p.x, p.y - 40, { animate: false });
        }
      } else lastCam = { x: NaN, y: NaN };

      renderHooks.onFrame?.(now);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}
