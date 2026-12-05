import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { buildBoard, buildChase, buildDrones, buildMobiles, buildMotes, buildRain, buildRipples, buildTurntables, type BoardRow, type LifeUniforms } from "./effects";
import { lifeLayout } from "./layout";

/**
 * T-7 — "more animated things inside the mall" (Kevin). Calm, premium, flagship-mall motion:
 *   1. drifting light motes high in the dome by day, sparkles by night; fireflies low over the moat at night
 *   2. three small drones with a VIBE TRIBE banner on a slow high arc BEHIND the mall
 *   3. two kinetic brass/white/teal mobiles hanging from the dome, tiers turning at different speeds
 *   4. six walkway turntables: stone plinths with rotating holographic gems in the brands' colours
 *   5. ripples running across the dais around the fountain
 *   6. a light chase along the slab LED strips every 30 s
 *   7. a split-flap ARRIVALS board on the right outer facade (newest stores + launches, flips every 9 s)
 *   8. an LED rain curtain on the left outer facade
 * Placement (./layout.ts) is proven by ./check.ts: nothing covers a storefront from the default camera,
 * nothing intersects a store / lift / stair / plaza prop / ad. No people, no cars.
 *
 * Perf: one material per effect, ~10 draw calls on high, 6 on low; everything animates in shaders from one
 * shared uTime (tick only writes two uniforms: zero per-frame allocations); canvas redraws only on page flips.
 * Low quality: static (time frozen), motes reduced, drones / chase / ripples off. `busy` tells the host
 * whether frames are wanted (true on medium/high while the tab is visible).
 *
 *   const life = mountLife(root, rooms, { quality, daylight, renderer, requestRender });
 *   frame: life.tick(dt, t)    settings: life.setDaylight(d) / life.setQuality(q)    data: life.update(rooms)
 */
export type LifeQuality = "low" | "medium" | "high";
export type LifeHandle = {
  group: THREE.Group;
  readonly busy: boolean;
  tick: (dt: number, t: number) => void;
  update: (rooms: LiveRoom[]) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: LifeQuality) => void;
  dispose: () => void;
};

type Launch = { roomName?: string; title?: string; startsAt?: string; durationMinutes?: number };

const STATIC_T = 17.3; // a pleasing pose for the frozen low tier

export function mountLife(root: THREE.Object3D, rooms: LiveRoom[], o: { quality: LifeQuality; daylight: number; renderer: THREE.WebGLRenderer; requestRender: () => void }): LifeHandle {
  let quality = o.quality;
  let list = rooms;
  let disposed = false;
  const U: LifeUniforms = { uTime: { value: STATIC_T }, uNight: { value: 1 - o.daylight }, uViewH: { value: 900 } };
  const size = new THREE.Vector2();
  const group = new THREE.Group();
  group.name = "mall-life";
  root.add(group);

  let L = lifeLayout(rooms);
  const brands = (r: LiveRoom[]) => r.map((x) => x.profile?.brand?.primary).filter((c): c is string => !!c);
  let fx = build();

  function build() {
    const motes = buildMotes(L, U);
    const drones = buildDrones(L, U);
    const mobiles = buildMobiles(L, U);
    const tt = buildTurntables(L, U, brands(list));
    const ripples = buildRipples(L, U);
    const chase = buildChase(L, U);
    const board = buildBoard(L, U);
    const rain = buildRain(L, U);
    group.add(motes.obj, drones.obj, mobiles.obj, tt.plinths, tt.holo, ripples.obj, chase.obj, board.obj, rain.obj);
    return { motes, drones, mobiles, tt, ripples, chase, board, rain };
  }
  function applyQuality() {
    const low = quality === "low";
    fx.motes.obj.geometry.setDrawRange(0, low ? Math.round(fx.motes.count * 0.3) : quality === "medium" ? Math.round(fx.motes.count * 0.65) : fx.motes.count);
    fx.drones.obj.visible = !low;
    fx.chase.obj.visible = !low;
    fx.ripples.obj.visible = !low;
    if (low) U.uTime.value = STATIC_T;
  }
  applyQuality();

  /* ---------------- arrivals board data: newest stores + upcoming / live launches */
  let launches: Launch[] = [];
  let page = 0;
  let lastFlip = -1e9;
  const fmt = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const pages = (): { title: string; rows: BoardRow[] }[] => {
    const newest = [...list]
      .filter((r) => r.profile?.name)
      .sort((a, b) => (b.placedAt ?? "").localeCompare(a.placedAt ?? ""))
      .slice(0, 5)
      .map((r) => ({ name: r.profile.name, info: "OPEN" }));
    const now = Date.now();
    const lr = launches.slice(0, 5).map((x) => {
      const s = x.startsAt ? Date.parse(x.startsAt) : 0;
      const live = s <= now && now < s + (x.durationMinutes ?? 60) * 60000;
      return { name: x.roomName || x.title || "LAUNCH", info: live ? "LIVE" : fmt(x.startsAt) };
    });
    const out = [{ title: "ARRIVALS  ·  NEW IN THE TRIBE", rows: newest }];
    if (lr.length) out.push({ title: "LAUNCHES  ·  TONIGHT", rows: lr });
    return out;
  };
  const flip = (t: number) => {
    const p = pages();
    const pg = p[page % p.length];
    page++;
    fx.board.show(pg.title, pg.rows, t);
    lastFlip = t;
  };
  flip(U.uTime.value - 10); // first page already settled
  const loadLaunches = () =>
    fetch("/api/launches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { launches?: Launch[] } | null) => {
        if (disposed || !d?.launches) return;
        launches = d.launches;
      })
      .catch(() => undefined);
  void loadLaunches();
  const poll = setInterval(() => void loadLaunches(), 120000);

  return {
    group,
    get busy() {
      return quality !== "low" && !(typeof document !== "undefined" && document.hidden);
    },
    tick(_dt, t) {
      if (quality === "low") return;
      U.uTime.value = t;
      o.renderer.getDrawingBufferSize(size);
      U.uViewH.value = size.y;
      if (t - lastFlip > 9 || t < lastFlip) flip(t); // (the city clock may start below our static pose)
    },
    update(next) {
      list = next;
      const nl = lifeLayout(next);
      if (nl.levels !== L.levels) {
        // the mall grew a level: rebuild everything on the new layout
        L = nl;
        dispose();
        fx = build();
        applyQuality();
      } else fx.tt.setBrands(brands(next));
      o.requestRender();
    },
    setDaylight(d) {
      U.uNight.value = 1 - d;
    },
    setQuality(q) {
      quality = q;
      applyQuality();
      o.requestRender();
    },
    dispose() {
      disposed = true;
      clearInterval(poll);
      dispose();
      root.remove(group);
    },
  };

  function dispose() {
    for (const f of [fx.motes, fx.drones, fx.mobiles, fx.tt, fx.ripples, fx.chase, fx.board, fx.rain]) f.dispose();
    group.clear();
  }
}
