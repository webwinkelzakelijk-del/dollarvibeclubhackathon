/**
 * R-1 — the walk-in space from R-2's customisation library: `buildBrandSpace(effectiveSpec(slug, profile))` is the
 * look (everything the owner edits in /dashboard/space/room or through MCP / the API), and this adapter derives what
 * walking needs from the same spec: the navmesh (item footprints on the 1-unit grid), seats (seating items, chairs
 * around tables), zones (spec.zones), screen slots for live video (wall screens / projectors / screens on stands) and
 * interaction spots (media items, seats, the reception = the owner's mainframe, the exit). 1 unit = 1 m.
 */
import * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";
import { buildBrandSpace, effectiveSpec, footprint, itemMatrix, type BrandSpace } from "@/features/holo/custom";
import { NavGrid } from "./nav";
import { createScreens } from "./screens";
import type { SpaceUniforms } from "./materials";
import type { BuiltSpace } from "./build";
import type { SpaceSeat, SpaceSize, SpaceSlot, SpaceSpot, SpaceZone, ZoneKind } from "./types";

/** items you can walk through (flat, overhead or small seats you sit on) */
const WALK_THROUGH = new Set(["rug", "pendant", "chair", "stool", "pouf", "beanbag", "armchair"]);
/** seats per kind, item-local [x, z, heading offset] (heading 0 = the item's facing) */
const SEATS: Record<string, Array<[number, number, number]>> = {
  chair: [[0, 0, 0]],
  stool: [[0, 0, 0]],
  armchair: [[0, 0, 0]],
  beanbag: [[0, 0, 0]],
  pouf: [[0, 0, 0]],
  bench: [
    [-0.5, 0, 0],
    [0.5, 0, 0],
  ],
  sofa: [
    [-0.9, 0.05, 0],
    [0, 0.05, 0],
    [0.9, 0.05, 0],
  ],
  steps: [
    [-1, 0.3, 0],
    [0, 0.3, 0],
    [1, 0.3, 0],
  ],
};
/** chairs around tables, item-local [x, z] (they face the table centre) */
const TABLE_SEATS: Record<string, (v: number, fw: number, fd: number) => Array<[number, number]>> = {
  "meeting-table": (_v, fw, fd) => {
    const w = fw - 0.9;
    const z = fd / 2 - 0.22;
    return [-w / 3, 0, w / 3].flatMap((x) => [
      [x, -z],
      [x, z],
    ]) as Array<[number, number]>;
  },
  table: (v) =>
    v === 1
      ? [0, 1, 2, 3].map((i) => [Math.cos(i * Math.PI * 0.5 + Math.PI / 4) * 0.78, Math.sin(i * Math.PI * 0.5 + Math.PI / 4) * 0.78] as [number, number])
      : v === 2
        ? [
            [-0.5, -0.7],
            [0.5, -0.7],
            [-0.5, 0.7],
            [0.5, 0.7],
          ]
        : [
            [0, -0.78],
            [0, 0.78],
            [-0.78, 0],
            [0.78, 0],
          ],
  "cafe-set": () => [0, 1, 2, 3].map((i) => [Math.cos(i * Math.PI * 0.5) * 0.62, Math.sin(i * Math.PI * 0.5) * 0.62] as [number, number]),
};
const SCREEN_KINDS = new Set(["screen", "projector", "tv-stand"]);
const ZONE_MAP: Record<string, ZoneKind> = { lobby: "lobby", lounge: "lounge", stage: "stage", meeting: "meeting", work: "meeting", shop: "showcase", gallery: "showcase", play: "lounge", bar: "lounge", downloads: "showcase" };
const LABEL: Record<string, string> = { screen: "View screen", projector: "View screen", "tv-stand": "View screen", monitor: "View screen", whiteboard: "View board", kiosk: "Info", "link-portal": "Open link", downloads: "Downloads", "brochure-stand": "Brochure", plinth: "Product", "display-case": "Product", poster: "Poster", frame: "Artwork" };

export function buildFromCustom(room: LiveRoom, u: SpaceUniforms, tier: number, onDirty: () => void): BuiltSpace & { custom: BrandSpace } {
  const p = room.profile;
  const spec = effectiveSpec(room.slug, p as Parameters<typeof effectiveSpec>[1]);
  const cs = buildBrandSpace(spec, {
    name: p.name,
    brand: p.brand?.primary,
    brandAccent: p.brand?.accent,
    logo: p.brand?.logo,
    tier: tier as 0 | 1 | 2 | 3 | 4,
    onDirty,
    ceiling: false,
    // F-4: the room's approved files on its Downloads shelves (a click on the shelf opens F-4's Downloads panel)
    downloads: (p.downloads ?? []).map((d) => ({ title: d.title, url: `/api/downloads/${d.id}` })),
  });
  const { w: W, d: D } = cs.dims;
  const group = new THREE.Group();
  group.name = "holo-space";
  group.add(cs.group);
  const nav = new NavGrid(-W / 2, -D / 2, W / 2, D / 2, 0.5);
  // walls
  nav.block(-W / 2 - 1, -D / 2 - 1, -W / 2 + 0.1, D / 2 + 1, 0.3);
  nav.block(W / 2 - 0.1, -D / 2 - 1, W / 2 + 1, D / 2 + 1, 0.3);
  nav.block(-W / 2 - 1, -D / 2 - 1, W / 2 + 1, -D / 2 + 0.1, 0.3);
  nav.block(-W / 2 - 1, D / 2 - 0.1, W / 2 + 1, D / 2 + 1, 0.3);

  const seats: SpaceSeat[] = [];
  const slots: SpaceSlot[] = [];
  const spots: SpaceSpot[] = [];
  const zones: SpaceZone[] = spec.zones.map((z) => ({
    id: z.id,
    kind: ZONE_MAP[z.kind] ?? "lounge",
    label: (z.label ?? z.kind).toUpperCase(),
    x0: -W / 2 + z.x,
    z0: -D / 2 + z.z,
    x1: -W / 2 + z.x + z.w,
    z1: -D / 2 + z.z + z.d,
  }));
  const zoneAt = (x: number, z: number) => zones.find((zn) => x >= zn.x0 && x < zn.x1 && z >= zn.z0 && z < zn.z1)?.id ?? "space";
  const M = new THREE.Matrix4();
  const P = new THREE.Vector3();
  const Q = new THREE.Quaternion();
  const S = new THREE.Vector3();
  const mediaById = new Map(cs.mediaSlots().map((m) => [m.id, m]));

  for (const it of spec.items) {
    const [fw, fd] = footprint(it.kind, it.r);
    const x0 = -W / 2 + it.x;
    const z0 = -D / 2 + it.z;
    if (!WALK_THROUGH.has(it.kind)) nav.block(x0 + 0.05, z0 + 0.05, x0 + fw - 0.05, z0 + fd - 0.05, 0.2);
    itemMatrix(it, cs.dims, M);
    M.decompose(P, Q, S);
    const heading = ((it.r % 4) * Math.PI) / 2;
    const toWorld = (lx: number, lz: number) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
    // seats
    const own = SEATS[it.kind];
    const v = it.variant ?? 0;
    if (own) {
      const list = it.kind === "sofa" && v === 1 ? own.slice(0, 2).map(([x, z, h]) => [x * 0.55 + (x < 0 ? -0.05 : 0.05), z, h] as [number, number, number]) : own;
      list.forEach(([lx, lz, hh], k) => {
        const w = toWorld(lx, lz);
        seats.push({ id: `${it.id}:${k}`, zone: zoneAt(w.x, w.z), x: w.x, z: w.z, heading: heading + hh, y: it.kind === "steps" ? 0.75 : 0.45 });
      });
    }
    const ts = TABLE_SEATS[it.kind];
    if (ts) {
      const base = footprint(it.kind, 0);
      ts(v, base[0], base[1]).forEach(([lx, lz], k) => {
        const w = toWorld(lx, lz);
        seats.push({ id: `${it.id}:${k}`, zone: zoneAt(w.x, w.z), x: w.x, z: w.z, heading: Math.atan2(P.x - w.x, P.z - w.z), y: 0.45 });
      });
    }
    // live video slots on screens (the owner's media stays R-2's; the plane only shows while a feed is set)
    const md = mediaById.get(it.id);
    if (SCREEN_KINDS.has(it.kind) && md) {
      const c = md.center;
      // R-2's exact media plane (w, h, normal); a footprint estimate for older builds
      const exact = md as { w?: number; h?: number; normal?: THREE.Vector3 };
      const along = Math.max(fw, fd);
      const sw = exact.w ?? (it.kind === "projector" ? along * 0.82 : along * 0.86);
      const sh = exact.h ?? Math.min(sw * 0.5625, 2.2);
      const sh2 = exact.normal ? Math.atan2(exact.normal.x, exact.normal.z) : heading;
      const zid = zoneAt(c.x, c.z);
      const zk = zones.find((z) => z.id === zid)?.kind ?? "lobby";
      slots.push({ id: it.id, zone: zid, kind: zk, label: `${(zones.find((z) => z.id === zid)?.label ?? "Space").toLowerCase()} screen`, w: sw, h: sh, x: c.x + Math.sin(sh2) * 0.012, y: c.y, z: c.z + Math.cos(sh2) * 0.012, heading: sh2 });
    }
    // spots
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const isDl = it.kind === "downloads" || it.kind === "brochure-stand" || it.media?.kind === "download";
    if (md || it.kind === "reception" || isDl) {
      const c = md?.center ?? P.clone().setY(1.2);
      const kind = it.kind === "reception" ? "mainframe" : isDl ? "downloads" : SCREEN_KINDS.has(it.kind) || it.kind === "monitor" || it.kind === "whiteboard" ? "screen" : "plinth";
      const media = it.media;
      spots.push({
        id: kind === "screen" ? `screen:${it.id}` : `${kind}:${it.id}`,
        kind,
        label: kind === "mainframe" ? "Meet the owner" : media?.title?.slice(0, 22) || LABEL[it.kind] || "Look",
        zone: zoneAt(c.x, c.z),
        at: { x: c.x, y: c.y + (kind === "screen" ? 0.9 : 0.7), z: c.z },
        stand: { x: P.x + fx * (fd / 2 + 1.1), z: P.z + fz * (fd / 2 + 1.1) },
        slot: SCREEN_KINDS.has(it.kind) && md ? it.id : undefined,
        product: kind === "plinth" ? { title: media?.title ?? LABEL[it.kind] ?? it.kind, price: media?.price, link: media?.url && /^(https?:\/\/|\/)/.test(media.url) ? media.url : undefined } : undefined,
      });
    }
  }
  // a mainframe even without a reception desk: the lobby / back wall centre
  if (!spots.some((s) => s.kind === "mainframe")) {
    const lobby = zones.find((z) => z.kind === "lobby");
    const x = lobby ? (lobby.x0 + lobby.x1) / 2 : 0;
    const z = lobby ? lobby.z0 + 1 : -D / 2 + 1;
    spots.push({ id: "mainframe", kind: "mainframe", label: "Meet the owner", zone: lobby?.id ?? "space", at: { x, y: 2.2, z }, stand: { x, z: z + 1.4 } });
  }
  // a "join the meeting" spot per meeting zone with seats
  for (const z of zones) {
    if (z.kind !== "meeting" && z.kind !== "lounge" && z.kind !== "stage") continue;
    const zs = seats.filter((s) => s.zone === z.id);
    if (!zs.length) continue;
    const cx = zs.reduce((a, s) => a + s.x, 0) / zs.length;
    const cz = zs.reduce((a, s) => a + s.z, 0) / zs.length;
    spots.push({ id: `seat:${z.id}`, kind: "seat", label: z.kind === "meeting" ? "Join the meeting" : z.kind === "stage" ? "Watch the stage" : "Take a seat", zone: z.id, at: { x: cx, y: 1.5, z: cz }, stand: { x: cx, z: cz + 1.6 } });
  }
  const door = cs.door;
  spots.push({ id: "exit", kind: "exit", label: "Back to the room", zone: zoneAt(door.x, door.z - 1), at: { x: door.x, y: door.h + 0.3, z: door.z }, stand: { x: door.x, z: door.z - 0.9 } });
  // the doorway itself is walkable (the wall block above closed it)
  nav.open(door.x - door.w / 2 + 0.4, door.z - 1, door.x + door.w / 2 - 0.4, door.z - 0.1);
  for (const sp of spots) if (!nav.ok(sp.stand.x, sp.stand.z)) nav.nearest(sp.stand.x, sp.stand.z, sp.stand);

  const screens = createScreens(group, slots, u, () => null);
  const spawn = { x: cs.spawn.position.x, z: cs.spawn.position.z, heading: Math.PI };
  if (!nav.ok(spawn.x, spawn.z)) nav.nearest(spawn.x, spawn.z, spawn);
  const size: SpaceSize = spec.size === "l" ? "L" : spec.size === "s" ? "S" : "M";
  return {
    custom: cs,
    group,
    size,
    width: W,
    depth: D,
    nav,
    zones,
    seats,
    slots,
    spots,
    spawn,
    door: new THREE.Vector3(door.x, 1.5, door.z),
    setScreenSource: screens.set,
    liveVideo: screens.liveVideo,
    setTier: () => {},
    dispose: () => {
      screens.dispose();
      cs.dispose();
    },
  };
}
