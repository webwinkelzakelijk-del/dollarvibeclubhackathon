import * as THREE from "three";
import { MALL, unitFootprint, unitHeight, type RenderUnit, type UnitInput, type UnitOutput } from "@/lib/mall";
import { Builder } from "./builder";
import { TEXEL, type MallKit } from "./kit";

/**
 * Unit renderer registry. MALL-2 registers the real shop/office renderer
 * (src/features/mall/shops) with `registerUnitRenderer(renderUnit)`; until then (or if it throws)
 * the mall uses this simple, readable fallback: a cutaway box (back + side walls away from the
 * camera, floor, counter), a shop-front frame toward the atrium, and a camera-facing pixel sign.
 */
let registered: RenderUnit | null = null;
export function registerUnitRenderer(fn: RenderUnit | null) {
  registered = fn;
}
export function unitRenderer(): RenderUnit {
  return registered ?? fallbackUnit;
}

export const fallbackUnit: RenderUnit = (kitAny, input: UnitInput): UnitOutput => {
  const kit = kitAny as unknown as MallKit;
  const { slot, room, tier } = input;
  const fp = unitFootprint(slot);
  const y0 = slot.position.y;
  const h = unitHeight(tier);
  const b = new Builder();
  const { x0, z0, x1, z1 } = fp.box;
  const t = 0.03;
  const brand = room?.profile.brand?.primary ?? (slot.premium ? "#F2C06B" : "#566675");
  const wallMat = room ? kit.material("wall") : kit.material("wallDark");
  const hw = room ? 1 : 0.5; // empty units: half-height walls (read as an open lot, not a maze)

  // floor
  b.box(x0, y0, z0, x1, y0 + 0.012, z1, room ? kit.brandMaterial(mix(brand, "#F4F1E9", 0.72)) : kit.material("floorDark"));
  // walls on the far sides from the camera (-X and -Z), cutaway on +X/+Z, except the facing edge frame
  if (slot.facing !== "-x") b.box(x0, y0, z0, x0 + t, y0 + h * hw, z1, wallMat);
  if (slot.facing !== "-z") b.box(x0, y0, z0, x1, y0 + h * hw, z0 + t, wallMat);
  // shop-front frame on the facing edge (brand colour) + premium gold frame
  const frame = slot.premium ? kit.material("goldGlow") : kit.brandMaterial(brand);
  const fr = 0.035;
  const face = faceRect(slot.facing, fp.box);
  b.box(face.x0, y0 + h - fr, face.z0, face.x1, y0 + h, face.z1, frame);
  b.box(face.x0, y0, face.z0, face.sx0, y0 + h, face.sz0, frame);
  b.box(face.sx1, y0, face.sz1, face.x1, y0 + h, face.z1, frame);
  if (room) {
    // counter + display shelves (cheap props)
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    b.box(cx - 0.18, y0, cz - 0.07, cx + 0.18, y0 + 0.09, cz + 0.07, kit.brandMaterial(brand));
    b.box(x0 + t, y0, z0 + t, x0 + t + 0.08, y0 + h * 0.7, z0 + t + 0.35, kit.material("wood"));
    b.box(x0 + t, y0 + h * 0.75, z0 + t, x1 - 0.05, y0 + h * 0.78, z0 + t + 0.06, kit.brandMaterial(brand, { emissive: true }));
  } else {
    // available unit: hoarding on the facing edge
    b.box(face.x0, y0, face.z0, face.x1, y0 + h * 0.5, face.z1, slot.premium ? kit.material("navy") : kit.material("slate"));
  }
  if (tier >= 2) b.box(x0 + t, y0 + h * 0.55, z0 + t, x1 - 0.02, y0 + h * 0.55 + 0.02, (z0 + z1) / 2, kit.material("steel")); // mezzanine
  const group = b.build(`unit-${slot.cell.join(",")}`);

  // camera-facing pixel sign above the shop front
  const label = room ? (room.profile.building?.signText ?? room.profile.name) : slot.premium ? "PREMIUM SPOT" : "AVAILABLE";
  const fitTex = Math.floor((MALL.unitWidth * (slot.anchor ? 1.9 : 1)) / TEXEL.x) - 6; // sign never wider than the unit
  const big = ((slot.premium && !!room) || tier >= 3) && label.length * 12 + 8 <= fitTex;
  const txt = kit.pixelText(label, { fg: room ? "#FFFDF7" : slot.premium ? "#F2C06B" : "#8B949C", bg: room ? brand : "#10151D", px: big ? 12 : 7, maxWidth: fitTex });
  const sh = txt.height * TEXEL.y;
  const sw = txt.width * TEXEL.x;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: txt.texture as THREE.Texture, toneMapped: false }));
  const c = faceCentre(slot.facing, fp.box);
  sign.position.set(c.x, y0 + h + sh / 2 + 0.01, c.z);
  sign.rotation.y = Math.PI / 4;
  sign.renderOrder = 2;
  group.add(sign);
  if (slot.premium === "sponsored") {
    const badge = kit.pixelText("SPONSORED", { fg: "#10151D", bg: "#F2C06B", px: 7 });
    const bh = badge.height * TEXEL.y;
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(badge.width * TEXEL.x, bh), new THREE.MeshBasicMaterial({ map: badge.texture as THREE.Texture, toneMapped: false }));
    bm.position.set(c.x, y0 + h + sh + bh / 2 + 0.012, c.z);
    bm.rotation.y = Math.PI / 4;
    group.add(bm);
  }
  // pick box
  const pick = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h + sh, z1 - z0), new THREE.MeshBasicMaterial({ visible: false }));
  pick.position.set((x0 + x1) / 2, y0 + (h + sh) / 2, (z0 + z1) / 2);
  group.add(pick);
  return {
    object: group,
    topY: y0 + h + sh + (slot.premium === "sponsored" ? 0.07 : 0.01),
    pickables: [pick],
    dispose: () =>
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        if ((m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial) (m.material as THREE.Material).dispose();
      }),
  };
};

function faceRect(facing: string, b: { x0: number; z0: number; x1: number; z1: number }) {
  const t = 0.03;
  const p = 0.12; // pillar width on each side of the opening
  if (facing === "+x") return { x0: b.x1 - t, z0: b.z0, x1: b.x1, z1: b.z1, sx0: b.x1, sz0: b.z0 + p, sx1: b.x1 - t, sz1: b.z1 - p };
  if (facing === "-x") return { x0: b.x0, z0: b.z0, x1: b.x0 + t, z1: b.z1, sx0: b.x0 + t, sz0: b.z0 + p, sx1: b.x0, sz1: b.z1 - p };
  if (facing === "+z") return { x0: b.x0, z0: b.z1 - t, x1: b.x1, z1: b.z1, sx0: b.x0 + p, sz0: b.z1, sx1: b.x1 - p, sz1: b.z1 - t };
  return { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z0 + t, sx0: b.x0 + p, sz0: b.z0 + t, sx1: b.x1 - p, sz1: b.z0 };
}
function faceCentre(facing: string, b: { x0: number; z0: number; x1: number; z1: number }) {
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  if (facing === "+x") return { x: b.x1, z: cz };
  if (facing === "-x") return { x: b.x0, z: cz };
  if (facing === "+z") return { x: cx, z: b.z1 };
  return { x: cx, z: b.z0 };
}
function mix(a: string, b: string, t: number) {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}
