import type * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { levelCount, terraceDome } from "@/lib/terraces";
import { mountAds, type AdHit, type AdsHandle } from "@/features/terrace/ads";
import { mountEntrance, type EntranceHandle } from "@/features/terrace/dome";
import { getMallMaterials } from "@/features/terrace/materials/library";
import { mountPlaza, type PlazaHandle } from "@/features/terrace/plaza";
import { mountLife } from "@/features/terrace/life";
import { PLAZA } from "@/lib/terraces";
import { mountWorld } from "@/features/terrace/world";
import { adAnchors } from "./terrace-props";
import type { Quality } from "./life";

/**
 * Terrace-mall extras mounted next to T-1's structure by mountCity (mall layout only; integration T-6):
 *   - T-6 ads (mountAds) on adAnchors(), fed by Lane G's sponsor store (fetch + launch.sponsors_changed)
 *   - T-5's dome entrance (mountEntrance) on terraceDome(rooms); the arrival flow stays with T-1
 * mountCity forwards pick (ads first), click ("Advertise here"), rooms, daylight, quality, frames, dispose.
 */
export type MallExtras = {
  ads: AdsHandle;
  entrance: EntranceHandle;
  /** T-5 Tribe Center (the plaza, dais included; replaces T-1's plaza props) */
  plaza: PlazaHandle;
  /** true while the entrance needs frames (trailer / doors) */
  readonly busy: boolean;
  /** current entrance reveal (1 = arrival / outside, 0 = inside): drives the arrival blur */
  readonly reveal: number;
  /** ad under the ray: { slug } for a sponsor (the host then opens that store), slug null for "Advertise here" */
  pickAd: (ray: THREE.Raycaster) => AdHit | null;
  /** click: "Advertise here" -> /pricing (admins: /admin/sponsors); true when handled */
  click: (ray: THREE.Raycaster) => boolean;
  update: (rooms: LiveRoom[]) => void;
  tick: (dt: number, t: number) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: Quality) => void;
  /** entrance reveal (1 = arrival, portal shown; 0 = inside view), kept across remounts */
  setReveal: (r: number) => void;
  dispose: () => void;
};

type Opts = { quality: Quality; daylight: number; camera: THREE.Camera; renderer: THREE.WebGLRenderer; requestRender: () => void; wake: () => void };

/** the display-window wing at the entrance: the mall's live brands (first ten) */
function posters(rooms: LiveRoom[]) {
  return rooms.slice(0, 10).map((r) => ({ name: r.profile.name, color: r.profile.brand?.primary ?? "#F2C06B", accent: r.profile.brand?.accent ?? null }));
}

/** entrance parts cast shadows only at full reveal (a fading portal must not shade the mall) */
function shadows(e: EntranceHandle, reveal: number) {
  e.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.castShadow0 === undefined) m.userData.castShadow0 = m.castShadow;
    m.castShadow = reveal >= 0.999 && (m.userData.castShadow0 as boolean);
  });
}

async function advertise() {
  let href = "/pricing";
  try {
    const me = (await (await fetch("/api/auth/me", { cache: "no-store" })).json()) as { user?: { role?: string } | null };
    if (me.user?.role === "admin") href = "/admin/sponsors";
  } catch {
    /* signed out / offline: pricing */
  }
  window.location.assign(href);
}

export function mountMallExtras(root: THREE.Object3D, rooms: LiveRoom[], o: Opts): MallExtras {
  let quality = o.quality;
  let daylight = o.daylight;
  let list = rooms;
  let levels = levelCount(list);
  let busy = false;
  let disposed = false;
  let sponsors: Parameters<AdsHandle["update"]>[0] = null;
  // inside view by default: the tall portal is faded out (at full reveal it hides the whole mall from the
  // default camera); T-1's arrival flow raises it with entrance.setReveal(1) and fades it after the fly-in
  let reveal = 0;

  const makeAds = () => {
    const a = mountAds(root, adAnchors(list, levels), { quality, daylight, requestRender: o.requestRender, rooms: list, onAdvertise: () => void advertise() });
    a.update(sponsors);
    return a;
  };
  const makeEntrance = () => {
    const e = mountEntrance(root, terraceDome(list), { renderer: o.renderer, quality, daylight, reveal, requestRender: o.requestRender });
    // reveal 0 = inside view: the WHOLE entrance (portal, forecourt, bridge, trees) is hidden from the default
    // camera and casts no shadow; the arrival flow shows it with setReveal(r > 0)
    e.group.visible = reveal > 0.001;
    shadows(e, reveal);
    e.setPosters(posters(list));
    return e;
  };
  // on-demand rendering: T-7's textures stream in after the first frames; draw once more when they land
  const redrawWhenTexturesLoad = (q: Quality) => void getMallMaterials(null, { quality: q }).ready.then(() => !disposed && o.requestRender());
  redrawWhenTexturesLoad(quality);
  let ads = makeAds();
  let entrance = makeEntrance();
  const plaza = mountPlaza(root, PLAZA, { renderer: o.renderer, quality, daylight, requestRender: o.requestRender });
  // T-7 mall life (motes, drones, mobiles, turntables, ripples, LED chase, arrivals board, LED rain)
  const life = mountLife(root, rooms, { quality, daylight, renderer: o.renderer, requestRender: o.requestRender });
  const makeWorld = () => {
    const w = mountWorld(root, { renderer: o.renderer, dome: terraceDome(list), quality, daylight, requestRender: o.requestRender, rooms: list });
    w.setSkin(reveal);
    return w;
  };
  let world = makeWorld();

  // Lane G's sponsor store: first fetch + refreshes on launch.sponsors_changed (its world plugins listen)
  let offSponsors: (() => void) | null = null;
  void import("@/features/launches/client/store").then(({ subscribeSponsors }) => {
    if (disposed) return;
    offSponsors = subscribeSponsors((d) => {
      sponsors = d;
      ads.update(d);
    });
  });

  // the entrance only animates while on screen: when the loop stopped, look again every 0.7 s
  const poll = setInterval(() => {
    if (busy || quality === "low" || (typeof document !== "undefined" && document.hidden)) return;
    const now = performance.now() / 1000;
    if (entrance.update(0, now, o.camera) || plaza.update(0, now) || life.busy || world.animated) {
      busy = true;
      o.wake();
    }
  }, 700);

  return {
    get ads() {
      return ads;
    },
    get entrance() {
      return entrance;
    },
    plaza,
    get busy() {
      return busy;
    },
    get reveal() {
      return reveal;
    },
    pickAd: (ray) => {
      const ad = ads.pick(ray);
      if (ad) return ad;
      // T-9 blimps carry ads too: a sponsor blimp opens that store, an empty one is "Advertise here"
      const b = world.pick(ray);
      return b ? { id: "blimp", kind: "stage_wall", slug: b.slug } : null;
    },
    click(ray) {
      const h = ads.pick(ray);
      const b = h ? null : world.pick(ray);
      if (b && !b.slug) {
        void advertise();
        return true;
      }
      if (!h || h.slug) return false; // sponsor: the host's normal store flow (pick returned its slug)
      void advertise();
      return true;
    },
    update(next) {
      list = next;
      const n = levelCount(next);
      if (n !== levels) {
        // the mall grew a level: new anchors + a bigger dome
        levels = n;
        ads.dispose();
        ads = makeAds();
        entrance.dispose();
        entrance = makeEntrance();
        // the world chains scene.fog / onBeforeRender: dispose first, then mount it on the bigger dome
        world.dispose();
        world = makeWorld();
      } else {
        ads.setRooms(next);
        entrance.setPosters(posters(next));
      }
      life.update(next);
    },
    tick(dt, t) {
      const e = entrance.update(dt, t, o.camera);
      life.tick(dt, t);
      world.update(dt, t, o.camera);
      busy = plaza.update(dt, t) || e || life.busy || world.animated;
    },
    setDaylight(d) {
      daylight = d;
      ads.setDaylight(d);
      entrance.setDaylight(d);
      plaza.setDaylight(d);
      life.setDaylight(d);
      world.setDaylight(d);
    },
    setQuality(q) {
      quality = q;
      ads.setQuality(q);
      entrance.setQuality(q);
      plaza.setQuality(q);
      life.setQuality(q);
      world.setQuality(q);
      redrawWhenTexturesLoad(q);
    },
    setReveal(r) {
      reveal = r;
      entrance.group.visible = r > 0.001;
      shadows(entrance, r);
      entrance.setReveal(r);
      world.setSkin(r);
      o.requestRender();
    },
    dispose() {
      disposed = true;
      clearInterval(poll);
      offSponsors?.();
      ads.dispose();
      entrance.dispose();
      plaza.dispose();
      life.dispose();
      world.dispose();
    },
  };
}
