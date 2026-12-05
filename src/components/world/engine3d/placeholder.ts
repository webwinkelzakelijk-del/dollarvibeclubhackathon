/**
 * Placeholder city (until Lane K's scene lands): a ground plane with a street grid, the plaza
 * slab + arch, and one instanced box building per room in its brand colour with an LED crown.
 * 4 draw calls regardless of room count. Implements the CityModule contract.
 */
import type { LiveRoom } from "@/lib/rooms";
import { KIT } from "@/lib/city3d";
import type * as THREE from "three";
import type { CityHandle, Scene3D } from "./types";

const VOTES_PER_TILE = 10;
const towerTiles = (net: number) => 1 + Math.max(0, Math.floor(net / VOTES_PER_TILE));

type B = { floors?: number };
export function heightOf(r: LiveRoom): number {
  const floors = ((r.profile as { building?: B }).building?.floors ?? 2) + towerTiles(r.netVotes) - 1;
  return KIT.groundFloorHeight + Math.max(0, floors - 1) * KIT.floorHeight + 0.06;
}

export function mountCity(ctx: Scene3D, initial: LiveRoom[]): CityHandle {
  const { THREE, scene } = ctx;
  const root = new THREE.Group();
  root.name = "placeholder-city";
  scene.add(root);

  // ground: dark promenade with a faint cell grid (one draw call)
  const gridTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1b232e";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#566675";
    g.lineWidth = 3;
    g.strokeRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(40, 40);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  })();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(1, -0.001, 1);
  ground.receiveShadow = true;
  root.add(ground);

  // plaza slab + golden arch (Tribe Center)
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 1.8), new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.7 }));
  plaza.position.set(1, 0.03, 1);
  plaza.receiveShadow = true;
  root.add(plaza);
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.05, 12, 40, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xf2c06b, emissive: 0xf2c06b, emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.3 }),
  );
  arch.position.set(1, 0.06, 1);
  arch.rotation.y = Math.PI / 4;
  arch.castShadow = true;
  root.add(arch);

  // instanced buildings + LED crowns
  const max = 512;
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 });
  const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bodyMat, max);
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  const ledMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ledMat, max);
  root.add(bodies, leds);

  let rooms: LiveRoom[] = [];
  let focused: string | null = null;
  let hovered: string | null = null;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();

  const layout = () => {
    const n = Math.min(rooms.length, max);
    for (let i = 0; i < n; i++) {
      const r = rooms[i];
      const h = heightOf(r);
      const hidden = r.slug === focused;
      const lift = r.slug === hovered ? 0.04 : 0;
      const s = hidden ? 0.0001 : KIT.blockSize;
      m.compose(new THREE.Vector3(r.x + 0.5, h / 2 + lift, r.y + 0.5), q, new THREE.Vector3(s, hidden ? 0.0001 : h, s));
      bodies.setMatrixAt(i, m);
      const brand = r.profile.brand?.primary ?? "#F2C06B";
      col.set(brand).lerp(new THREE.Color(0xf4f1e9), 0.35);
      bodies.setColorAt(i, col);
      m.compose(new THREE.Vector3(r.x + 0.5, h + lift + 0.006, r.y + 0.5), q, new THREE.Vector3(hidden ? 0.0001 : KIT.blockSize + 0.02, hidden ? 0.0001 : 0.012, hidden ? 0.0001 : KIT.blockSize + 0.02));
      leds.setMatrixAt(i, m);
      leds.setColorAt(i, col.set(brand));
    }
    bodies.count = leds.count = n;
    bodies.instanceMatrix.needsUpdate = leds.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
    bodies.computeBoundingSphere();
    ctx.requestRender();
  };

  const offSettings = ctx.onSettings(({ daylight }) => {
    (arch.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + (1 - daylight) * 0.6;
    gridTex.image && (ground.material as THREE.MeshStandardMaterial).color.set(daylight > 0.5 ? 0xd9d3c7 : 0xffffff);
    ctx.requestRender();
  });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  rooms = initial;
  layout();

  return {
    update(next) {
      rooms = next;
      layout();
    },
    pick(x, y) {
      ndc.set(x, y);
      raycaster.setFromCamera(ndc, ctx.camera);
      const hit = raycaster.intersectObject(bodies, false)[0];
      return hit?.instanceId != null ? (rooms[hit.instanceId]?.slug ?? null) : null;
    },
    buildingTopY(slug) {
      const r = rooms.find((x) => x.slug === slug);
      return r ? heightOf(r) : 0.3;
    },
    focus(slug) {
      focused = slug;
      layout();
    },
    hover(slug) {
      if (slug === hovered) return;
      hovered = slug;
      layout();
    },
    dispose() {
      offSettings();
      scene.remove(root);
      bodies.dispose();
      leds.dispose();
      gridTex.dispose();
    },
  };
}
