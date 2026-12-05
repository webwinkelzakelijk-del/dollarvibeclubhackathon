/**
 * H-5 stand-in for H-3's blocks layer (used only until "@/features/holo/blocks" lands): one InstancedMesh of
 * glowing boxes (one per room, taller with votes), a hub box for the Tribe Center, picking, fly-in focus.
 */
import * as THREE from "three";
import { towerTiles } from "@/lib/room-template";
import type { LiveRoom } from "@/lib/rooms";
import type { HostBlocks, HostBlocksOptions, P3 } from "./contract";

const FOOT = 0.56;
const BASE_H = 0.52;
const FLOOR_H = 0.26;
const SPONSORED = new Set<string>();

export function mountBlocks(root: THREE.Group, o: HostBlocksOptions): HostBlocks {
  const cs = o.cellSize;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x0e1830, emissive: 0x2f8bff, emissiveIntensity: 0.55, roughness: 0.6, metalness: 0.1 });
  let rooms: LiveRoom[] = [];
  let mesh: THREE.InstancedMesh | null = null;
  const index = new Map<string, number>();
  const heights = new Map<string, number>();
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  let hovered: string | null = null;
  let lit: Set<string> | null = null;
  let focused: string | null = null;
  let saved: unknown = null;

  const hub = new THREE.Mesh(new THREE.BoxGeometry(cs * 1.18, cs * 1.25, cs * 1.18), new THREE.MeshStandardMaterial({ color: 0x0e1830, emissive: 0x5fb6ff, emissiveIntensity: 1 }));
  const hc = o.cellToWorld(1, 1);
  hub.position.set(hc.x - cs / 2, cs * 0.625, hc.z - cs / 2);
  root.add(hub);

  const heightOf = (r: LiveRoom) => (BASE_H + (Math.max(1, towerTiles(r.netVotes ?? 0)) - 1) * FLOOR_H) * cs;
  const baseOf = (r: LiveRoom): P3 => {
    const c = o.cellToWorld(r.x, r.y);
    return { x: c.x + cs / 2, y: 0, z: c.z + cs / 2 };
  };
  const colour = (slug: string) => {
    const gold = SPONSORED.has(slug);
    col.setHex(gold ? 0xf2c06b : slug === hovered ? 0x9fd0ff : 0x2f8bff);
    if (lit && !lit.has(slug)) col.multiplyScalar(0.25);
    return col;
  };
  const rebuild = () => {
    if (mesh) {
      root.remove(mesh);
      mesh.dispose();
    }
    mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, rooms.length));
    mesh.count = rooms.length;
    index.clear();
    rooms.forEach((r, i) => {
      index.set(r.slug, i);
      heights.set(r.slug, heightOf(r));
      write(r.slug);
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
    o.requestRender();
  };
  const write = (slug: string) => {
    const i = index.get(slug);
    const r = rooms[i ?? -1];
    if (!mesh || i == null || !r) return;
    const b = baseOf(r);
    const lift = slug === hovered ? cs * 0.08 : 0;
    m4.makeScale(cs * FOOT, heights.get(slug) ?? cs * BASE_H, cs * FOOT).setPosition(b.x, lift, b.z);
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, colour(slug));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hits: THREE.Intersection[] = [];
  const pick = (x: number, y: number) => {
    if (!mesh) return null;
    ndc.set(x, y);
    ray.setFromCamera(ndc, o.camera());
    hits.length = 0;
    mesh.raycast(ray, hits);
    hub.raycast(ray, hits);
    hits.sort((a, b) => a.distance - b.distance);
    const h = hits[0];
    if (!h) return null;
    if (h.object === hub) return "__hub";
    return h.instanceId != null ? (rooms[h.instanceId]?.slug ?? null) : null;
  };
  const v = new THREE.Vector3();
  const project = (p: P3) => {
    v.set(p.x, p.y, p.z).project(o.camera());
    if (v.z > 1) return null;
    const vp = o.viewport();
    return { x: ((v.x + 1) / 2) * vp.width, y: ((1 - v.y) / 2) * vp.height };
  };

  rooms = o.rooms;
  rebuild();

  return {
    update: (next) => {
      rooms = next;
      rebuild();
    },
    hover: (slug) => {
      const prev = hovered;
      hovered = slug;
      if (prev) write(prev);
      if (slug) write(slug);
      o.requestRender();
    },
    pick,
    construct: () => {
      return 1600;
    },
    grow: (slug) => {
      const r = rooms.find((x) => x.slug === slug);
      if (r) heights.set(slug, heightOf(r));
      write(slug);
      o.requestRender();
    },
    focus: async (slug) => {
      if (slug === focused) return;
      if (slug) {
        const r = rooms.find((x) => x.slug === slug);
        if (!r) return;
        if (!focused) saved = o.camera3.getState();
        focused = slug;
        o.onRoomView(slug);
        const b = baseOf(r);
        o.camera3.setInputLocked?.(true);
        await o.camera3.flyTo({ x: b.x, y: 0, z: b.z }, { distance: 34, ms: 900 });
      } else {
        focused = null;
        o.onRoomView(null);
        o.camera3.setInputLocked?.(false);
        if (saved) await o.camera3.setState(saved, { ms: 800 });
        saved = null;
      }
    },
    get focused() {
      return focused;
    },
    click: () => false,
    labelAnchor: (slug) => {
      const r = rooms.find((x) => x.slug === slug);
      if (!r) return null;
      const b = baseOf(r);
      return project({ x: b.x, y: (heights.get(slug) ?? 0) + cs * 0.15, z: b.z });
    },
    info: (slug) => {
      const r = rooms.find((x) => x.slug === slug);
      if (!r) return null;
      const b = baseOf(r);
      const h = heights.get(slug) ?? 0;
      return { slug, base: b, top: { x: b.x, y: h, z: b.z }, gold: SPONSORED.has(slug), floors: towerTiles(r.netVotes ?? 0) };
    },
    highlight: (slugs) => {
      lit = slugs ? new Set(slugs) : null;
      for (const r of rooms) write(r.slug);
      o.requestRender();
    },
    mainframeAnchor: () => null,
    dispose: () => {
      mesh?.dispose();
      geo.dispose();
      mat.dispose();
      hub.geometry.dispose();
      (hub.material as THREE.Material).dispose();
      root.clear();
    },
  };
}
