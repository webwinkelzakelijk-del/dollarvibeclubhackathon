import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LiveRoom } from "@/lib/rooms";
import { terraceDome } from "@/lib/terraces";
import { BILLBOARD_ROTATE_MS, type SponsorSlotDTO, type SponsorsPayload } from "@/features/launches/sponsor-types";
import { domeColumnAnchors, safeAnchors, TOTEM, totemBody, yawOf, type AdAnchor, type AdKind, type ColumnAnchor } from "./anchors";
import { paintCard, vibeMark, type AdCard } from "./content";

export type { AdAnchor, AdKind, AdCard };
export { domeColumnAnchors, safeAnchors } from "./anchors";

/**
 * T-6 — REAL-MALL ADVERTISING in the terrace mall.
 *
 *   const ads = mountAds(root, city.adAnchors(), { quality, daylight, requestRender, rooms, onOpenStore, onAdvertise });
 *   ads.update(sponsorsPayload)           // GET /api/launches/sponsors (or SponsorSlotDTO[])
 *   ads.pick(raycaster) -> { id, kind, slug | null } | null      ads.click(raycaster) -> handled?
 *   ads.setRooms(rooms); ads.setDaylight(d); ads.setQuality(q); ads.dispose();
 *
 * Every anchor is an emissive LED plane with a CanvasTexture: booked sponsors of that kind rotate every 8 s
 * on the wall clock (every viewer sees the same card; neighbouring screens are offset), plus one
 * "Advertise here" card; an empty kind shows only "Advertise here". DEMO bookings are tagged DEMO.
 * Click a sponsor -> onOpenStore(slug) (the host flies to the brand's store); click "Advertise here" ->
 * onAdvertise(). Static on low quality; the rotation timer stops while the tab is hidden.
 * Kevin's rule: no ad covers a storefront (safeAnchors + overlap-check.ts).
 */
export type AdsQuality = "low" | "medium" | "high";
export type MountAdsOptions = {
  quality?: AdsQuality;
  /** 0 night .. 1 day */
  daylight?: number;
  requestRender?: () => void;
  /** live rooms: brand logos for the sponsor cards + the dome size (atrium cables, dome columns) */
  rooms?: LiveRoom[];
  onOpenStore?: (slug: string) => void;
  onAdvertise?: () => void;
  /** add T-6's two wrapped dome support columns beside the mall when the anchors have no column_wrap (default true) */
  domeColumns?: boolean;
  /** wall clock (tests) */
  now?: () => number;
};
export type AdHit = { id: string; kind: AdKind; slug: string | null };
export type AdsHandle = {
  group: THREE.Group;
  update: (sponsors: SponsorsPayload | SponsorSlotDTO[] | null) => void;
  setRooms: (rooms: LiveRoom[]) => void;
  setDaylight: (d: number) => void;
  setQuality: (q: AdsQuality) => void;
  pick: (ray: THREE.Raycaster) => AdHit | null;
  /** pick + call onOpenStore / onAdvertise; true when an ad was hit */
  click: (ray: THREE.Raycaster) => boolean;
  /** the card a screen shows now (tests / overlays) */
  cardOf: (id: string) => AdCard | null;
  dispose: () => void;
};

const PPU: Record<AdsQuality, number> = { low: 150, medium: 280, high: 400 };
const FRAME = "#15191f";
/** fascia anchors sit 12 mm off the slab face; T-1's teal edge strip is 20 mm proud -> stand 16 mm further out */
const FASCIA_STANDOFF = 0.016;
const ADVERTISE: AdCard = { type: "advertise", key: "advertise" };

type Screen = { a: AdAnchor; mesh: THREE.Mesh; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; rank: number; peers: number; card: AdCard | null; repeat: number };

export function mountAds(scene: THREE.Object3D, slots: AdAnchor[], opts: MountAdsOptions = {}): AdsHandle {
  let quality: AdsQuality = opts.quality ?? "medium";
  let daylight = opts.daylight ?? 0;
  let rooms: LiveRoom[] = opts.rooms ?? [];
  const now = opts.now ?? (() => Date.now());
  const render = () => opts.requestRender?.();
  const group = new THREE.Group();
  group.name = "terrace-ads";
  scene.add(group);

  const frameMat = new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.45, metalness: 0.6 });
  const cableMat = new THREE.LineBasicMaterial({ color: "#8b949e", transparent: true, opacity: 0.55 });
  let screens: Screen[] = [];
  let statics: THREE.Object3D[] = [];
  let sponsors: SponsorSlotDTO[] = [];
  const logos = new Map<string, HTMLImageElement>();
  let disposed = false;

  function anchors(): AdAnchor[] {
    const list = safeAnchors(slots);
    if (opts.domeColumns !== false && !list.some((a) => a.kind === "column_wrap") && rooms.length) list.push(...domeColumnAnchors(rooms));
    return list;
  }
  /** Y of the dome glass above (x, z): where cables are fixed */
  function domeAbove(x: number, z: number, fallback: number): number {
    if (!rooms.length) return fallback;
    const d = terraceDome(rooms);
    const r = Math.hypot(x - d.cx, z - d.cz);
    return d.baseY + d.R * d.scaleY * Math.sqrt(Math.max(0, 1 - (r / d.R) ** 2)) - 0.05;
  }

  function build() {
    const list = anchors();
    const geos: THREE.BufferGeometry[] = [];
    const cable: number[] = [];
    const box = (w: number, h: number, d: number, a: AdAnchor, at: THREE.Vector3) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.applyMatrix4(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawOf(a)), new THREE.Vector3(1, 1, 1)));
      geos.push(g);
    };
    const kinds = new Map<AdKind, AdAnchor[]>();
    for (const a of list) kinds.set(a.kind, [...(kinds.get(a.kind) ?? []), a]);
    for (const a of list) {
      const n = new THREE.Vector3(a.normal.x, 0, a.normal.z).normalize();
      const c = new THREE.Vector3(a.center.x, a.center.y, a.center.z);
      const yaw = yawOf(a);
      const off = (k: number, dy = 0) => c.clone().addScaledVector(n, k).add(new THREE.Vector3(0, dy, 0));
      let screenAt = c.clone();
      let geo: THREE.BufferGeometry;
      let repeat = 1;
      let aspect = a.width / a.height;
      switch (a.kind) {
        case "fascia_led":
          // slim dark bezel standing off the slab face (clear of T-1's teal edge strip, 2 cm proud of the
          // face), the LED field 1.5 mm in front of it
          box(a.width + 0.03, a.height + 0.03, 0.014, a, off(FASCIA_STANDOFF - 0.0085));
          screenAt = off(FASCIA_STANDOFF);
          geo = new THREE.PlaneGeometry(a.width, a.height);
          break;
        case "stage_wall": {
          // hanging media wall: deep frame, top truss, two cables to the dome
          box(a.width + 0.09, a.height + 0.09, 0.06, a, off(-0.032));
          box(a.width + 0.2, 0.05, 0.08, a, off(-0.032, a.height / 2 + 0.07));
          const top = a.center.y + a.height / 2 + 0.095;
          for (const s of [-1, 1]) {
            const p = c.clone().add(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar((s * a.width) / 2.6)).addScaledVector(n, -0.032);
            cable.push(p.x, top, p.z, p.x, domeAbove(p.x, p.z, top + 3), p.z);
          }
          geo = new THREE.PlaneGeometry(a.width, a.height);
          break;
        }
        case "atrium_banner": {
          box(a.width + 0.035, a.height + 0.035, 0.016, a, off(-0.0095));
          box(a.width + 0.12, 0.028, 0.028, a, off(-0.0095, a.height / 2 + 0.03));
          box(a.width + 0.06, 0.022, 0.022, a, off(-0.0095, -a.height / 2 - 0.025));
          const top = a.center.y + a.height / 2 + 0.044;
          for (const s of [-1, 1]) {
            const p = c.clone().add(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar((s * (a.width + 0.08)) / 2)).addScaledVector(n, -0.0095);
            cable.push(p.x, top, p.z, p.x, domeAbove(p.x, p.z, top + 3), p.z);
          }
          geo = new THREE.PlaneGeometry(a.width, a.height);
          break;
        }
        case "totem": {
          // freestanding digital totem: slim dark body on a plinth, the screen on its camera face
          const b = totemBody(a);
          const axis = new THREE.Vector3(a.center.x, (b.floor + b.top) / 2, a.center.z);
          box(b.w, b.h, TOTEM.d, a, axis);
          box(b.w + 0.05, TOTEM.base * 0.6, TOTEM.d + 0.05, a, new THREE.Vector3(a.center.x, b.floor + TOTEM.base * 0.3, a.center.z));
          screenAt = c.clone().addScaledVector(n, TOTEM.d / 2 + 0.0015);
          geo = new THREE.PlaneGeometry(a.width, a.height);
          break;
        }
        case "column_wrap": {
          const col = a as ColumnAnchor;
          const r = a.radius ?? 0.2;
          const y0 = col.y0 ?? a.center.y - a.height / 2 - 0.3;
          const y1 = col.y1 ?? a.center.y + a.height / 2 + 0.3;
          const cg = new THREE.CylinderGeometry(r, r * 1.06, y1 - y0, 28, 1, true);
          cg.translate(a.center.x, (y0 + y1) / 2, a.center.z);
          geos.push(cg);
          // collars above and below the LED band
          for (const dy of [-1, 1]) {
            const k = new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.05, 28);
            k.translate(a.center.x, a.center.y + dy * (a.height / 2 + 0.025), a.center.z);
            geos.push(k);
          }
          geo = new THREE.CylinderGeometry(r + 0.014, r + 0.014, a.height, 48, 1, true);
          repeat = 2;
          aspect = (2 * Math.PI * (r + 0.014)) / a.height;
          break;
        }
      }
      // canvas at the screen's aspect (column: the whole wrap, painted twice around)
      const ppu = PPU[quality];
      let W = Math.round(aspect * a.height * ppu),
        H = Math.round(a.height * ppu);
      const k = Math.min(1, 2048 / W, 1024 / H);
      W = Math.max(64, Math.round(W * k));
      H = Math.max(32, Math.round(H * k));
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: a.kind === "column_wrap" ? THREE.FrontSide : THREE.FrontSide });
      const mesh = new THREE.Mesh(geo, mat);
      if (a.kind === "column_wrap") mesh.position.set(a.center.x, a.center.y, a.center.z);
      else {
        mesh.position.copy(screenAt);
        mesh.rotation.y = yaw;
      }
      mesh.name = `ad-${a.id}`;
      mesh.userData.adId = a.id;
      mesh.renderOrder = 2;
      group.add(mesh);
      const peers = kinds.get(a.kind)!;
      screens.push({ a, mesh, cv, tex, mat, rank: peers.indexOf(a), peers: peers.length, card: null, repeat });
    }
    if (geos.length) {
      const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      geos.forEach((g) => g.dispose());
      if (merged) {
        const m = new THREE.Mesh(merged, frameMat);
        m.name = "ad-frames";
        m.castShadow = false; // screens, frames, cables and dome columns never shade the mall
        m.receiveShadow = true;
        group.add(m);
        statics.push(m);
      }
    }
    if (cable.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(cable, 3));
      const l = new THREE.LineSegments(lg, cableMat);
      l.name = "ad-cables";
      group.add(l);
      statics.push(l);
    }
    applyDaylight();
    paint(true);
  }

  function teardown() {
    for (const s of screens) {
      group.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.tex.dispose();
      s.mat.dispose();
    }
    screens = [];
    for (const o of statics) {
      group.remove(o);
      (o as THREE.Mesh).geometry.dispose();
    }
    statics = [];
  }

  // ---------------------------------------------------------------- content + rotation
  function logoFor(slug: string): HTMLImageElement | null {
    const hit = logos.get(slug);
    if (hit) return hit;
    const src = rooms.find((r) => r.slug === slug)?.profile.brand?.logo;
    if (!src || typeof Image === "undefined") return null;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => !disposed && paint(true);
    img.src = src;
    logos.set(slug, img);
    return img;
  }
  function pool(kind: AdKind, t: number): AdCard[] {
    const match = (s: SponsorSlotDTO) => s.kind === kind || (kind === "stage_wall" && s.kind === "billboard");
    const seen = new Set<string>();
    const out: AdCard[] = [];
    for (const s of sponsors) {
      if (!match(s) || Date.parse(s.startsAt) > t || Date.parse(s.endsAt) <= t || seen.has(s.roomSlug)) continue;
      seen.add(s.roomSlug);
      out.push({ type: "sponsor", key: s.id, slug: s.roomSlug, name: s.roomName, line: s.headline || s.tagline || "", brand: s.brand || "#F2C06B", accent: s.accent, demo: s.isDemo, logo: null });
    }
    out.push(ADVERTISE);
    return out;
  }
  function paint(force = false) {
    if (disposed) return;
    const t = now();
    const tick = quality === "low" ? 0 : Math.floor(t / BILLBOARD_ROTATE_MS);
    const pools = new Map<AdKind, AdCard[]>();
    let changed = false;
    for (const s of screens) {
      let p = pools.get(s.a.kind);
      if (!p) pools.set(s.a.kind, (p = pool(s.a.kind, t)));
      // neighbours of a kind are spread over the rotation so they never show the same card at once
      const stride = Math.max(1, Math.floor(p.length / Math.max(1, s.peers)));
      const card = p[(tick + s.rank * stride) % p.length];
      if (card.type === "sponsor") card.logo = logoFor(card.slug);
      const key = card.key + (card.type === "sponsor" && card.logo?.complete ? "+logo" : "");
      if (!force && s.card && (s.card.key + (s.card.type === "sponsor" && s.card.logo?.complete ? "+logo" : "")) === key) continue;
      s.card = card;
      paintCard(s.cv, card, { led: quality !== "low", wrapRepeat: s.repeat });
      s.tex.needsUpdate = true;
      changed = true;
    }
    if (changed) render();
  }
  // the Vibe Tribe mark loads async: repaint the advertise cards when it lands
  vibeMark(() => !disposed && paint(true));

  let timer: ReturnType<typeof setTimeout> | null = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (disposed || quality === "low" || (typeof document !== "undefined" && document.hidden)) return;
    const t = now();
    timer = setTimeout(() => {
      paint();
      schedule();
    }, BILLBOARD_ROTATE_MS - (t % BILLBOARD_ROTATE_MS) + 40);
  }
  const onVis = () => {
    if (document.hidden) {
      if (timer) clearTimeout(timer);
      timer = null;
    } else {
      paint();
      schedule();
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);

  function applyDaylight() {
    // LED screens: full brightness at night, slightly held back by day (no bloom blow-out either way)
    const k = 0.9 + 0.1 * (1 - daylight);
    for (const s of screens) s.mat.color.setScalar(k);
    cableMat.color.set(daylight > 0.5 ? "#6b7480" : "#9aa6b2");
  }

  build();
  schedule();
  render();

  const handle: AdsHandle = {
    group,
    update(input) {
      const list = !input ? [] : Array.isArray(input) ? input : [...(input.ads ?? []), ...(input.billboard ?? [])];
      sponsors = [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
      paint(true);
    },
    setRooms(list) {
      const domeChanged = rooms.length !== list.length;
      rooms = list;
      logos.clear();
      if (domeChanged) {
        teardown();
        build();
      } else paint(true);
      render();
    },
    setDaylight(d) {
      daylight = Math.max(0, Math.min(1, d));
      applyDaylight();
      render();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      teardown();
      build();
      schedule();
      render();
    },
    pick(ray) {
      const hit = ray.intersectObjects(
        screens.map((s) => s.mesh),
        false,
      )[0];
      if (!hit) return null;
      const s = screens.find((x) => x.mesh === hit.object);
      if (!s) return null;
      return { id: s.a.id, kind: s.a.kind, slug: s.card?.type === "sponsor" ? s.card.slug : null };
    },
    click(ray) {
      const h = handle.pick(ray);
      if (!h) return false;
      if (h.slug) opts.onOpenStore?.(h.slug);
      else opts.onAdvertise?.();
      return true;
    },
    cardOf: (id) => screens.find((s) => s.a.id === id)?.card ?? null,
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
      teardown();
      frameMat.dispose();
      cableMat.dispose();
      scene.remove(group);
    },
  };
  return handle;
}
