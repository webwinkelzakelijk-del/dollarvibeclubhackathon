import type { LiveRoom } from "@/lib/rooms";
import { cellTop, type Pt } from "@/lib/iso";
import { PLAZA_CELLS } from "@/lib/room-template";
import { HATS, AVATAR_COLORS, hash, type Look } from "./looks";
import { mainframeSpot, planPath, rng, type Grid } from "./grid";

/**
 * Ambient residents. Fully deterministic from wall-clock time + room list, so every client
 * sees the same residents in the same places without any server state.
 */
export const NPC_SPEED = 150; // world px / s (a stroll)
const CYCLE = 44_000;

type Seg = { pts: Pt[]; lens: number[]; total: number };
type Plan = { start: number; segs: Array<{ t0: number; t1: number; seg: Seg | null; at: Pt }>; waves: number[] };

const plans = new Map<string, Plan>();

function seg(pts: Pt[]): Seg {
  const lens = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = cellTop(pts[i - 1].x, pts[i - 1].y);
    const b = cellTop(pts[i].x, pts[i].y);
    lens.push(lens[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { pts, lens, total: lens[lens.length - 1] };
}

function along(s: Seg, d: number): Pt {
  if (d <= 0) return s.pts[0];
  for (let i = 1; i < s.pts.length; i++) {
    if (d <= s.lens[i]) {
      const t = (d - s.lens[i - 1]) / Math.max(1e-6, s.lens[i] - s.lens[i - 1]);
      return { x: s.pts[i - 1].x + (s.pts[i].x - s.pts[i - 1].x) * t, y: s.pts[i - 1].y + (s.pts[i].y - s.pts[i - 1].y) * t };
    }
  }
  return s.pts[s.pts.length - 1];
}

function planFor(g: Grid, room: LiveRoom, cycle: number, offset: number): Plan {
  const k = `${room.slug}:${room.x},${room.y}:${cycle}`;
  const hit = plans.get(k);
  if (hit) return hit;
  const r = rng(hash(k));
  const home = mainframeSpot(room);
  const [px, py] = PLAZA_CELLS[Math.floor(r() * PLAZA_CELLS.length)];
  const plazaPt = { x: px + 0.25 + r() * 0.5, y: py + 0.25 + r() * 0.5 };
  const start = cycle * CYCLE + offset;
  const out = planPath(g, home, plazaPt);
  const back = planPath(g, plazaPt, home);
  const segs: Plan["segs"] = [];
  let t = start;
  const push = (dur: number, s: Seg | null, at: Pt) => {
    segs.push({ t0: t, t1: t + dur, seg: s, at });
    t += dur;
  };
  push(5_000 + r() * 3_000, null, home);
  if (out && back) {
    const so = seg([home, ...out]);
    push((so.total / NPC_SPEED) * 1000, so, home);
    push(8_000 + r() * 4_000, null, plazaPt);
    const sb = seg([plazaPt, ...back]);
    push((sb.total / NPC_SPEED) * 1000, sb, plazaPt);
  }
  push(Math.max(0, start + CYCLE - t), null, home);
  const p: Plan = { start, segs, waves: [segs[0].t0 + 2000, (segs[2]?.t0 ?? segs[0].t0) + 1500] };
  if (plans.size > 200) plans.clear();
  plans.set(k, p);
  return p;
}

export type NpcState = { x: number; y: number; moving: boolean; vx: number; vy: number; waveAt: number | null };

export function npcAt(g: Grid, room: LiveRoom, now: number): NpcState {
  const offset = hash(room.slug) % CYCLE;
  const cycle = Math.floor((now - offset) / CYCLE);
  const p = planFor(g, room, cycle, offset);
  let state: NpcState = { ...mainframeSpot(room), moving: false, vx: 0, vy: 0, waveAt: null };
  for (const s of p.segs) {
    if (now >= s.t0 && now < s.t1) {
      if (s.seg) {
        const d = ((now - s.t0) / 1000) * NPC_SPEED;
        const a = along(s.seg, d);
        const b = along(s.seg, d + 4);
        state = { x: a.x, y: a.y, moving: true, vx: b.x - a.x, vy: b.y - a.y, waveAt: null };
      } else state = { x: s.at.x, y: s.at.y, moving: false, vx: 0, vy: 0, waveAt: null };
      break;
    }
  }
  const w = p.waves.filter((t) => t <= now && now - t < 2400).pop();
  state.waveAt = w ?? null;
  return state;
}

/** Which rooms get a resident right now (rotates hourly), given how many humans are online. */
export function pickResidents(rooms: LiveRoom[], humans: number, now: number): LiveRoom[] {
  const n = Math.max(0, Math.min(4, 6 - humans));
  if (!n || !rooms.length) return [];
  const epoch = Math.floor(now / 3_600_000);
  return [...rooms].sort((a, b) => hash(a.slug + epoch) - hash(b.slug + epoch)).slice(0, n);
}

export function npcLook(slug: string): Look {
  const h = hash(slug + ":look");
  return { color: h % AVATAR_COLORS.length, hat: HATS[(h >>> 5) % HATS.length] };
}
