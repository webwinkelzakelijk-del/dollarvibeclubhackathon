import * as THREE from "three";
import { KIT } from "@/lib/city3d";
import type { Space } from "@/lib/profile";
import { codeAsset } from "../library";
import { buildAsset, disposeTree, placeholder, tickTree } from "./objects";
import { buildScreen } from "./screens";
import { placementTransform, type PlotDims } from "./transform";

/**
 * Lane N -> Lane K: draw a brand's space (placements + screens) on its plot in the 3D city.
 *
 *   import { buildSpaceGroup } from "@/features/space/three/world";
 *   const g = buildSpaceGroup(room.profile.space, { top: built.topY, plot: 1 }, { primary, accent }, quality);
 *   g.position.set(room.x, buildingBaseY - 0.025, room.y); // cell corner; placements sit 0.025 up (sidewalk)
 *   cityScene.add(g);  // each frame: g.userData.tick(t, dt);  on teardown: g.userData.dispose()
 *
 * Local frame = the editor's: origin at the cell corner (gx, 0, gy), building centred at
 * (plot/2, plot/2), `top` = roof slab height above the sidewalk (Lane K's BuiltBuilding.topY).
 * Kit props / custom .glb are left to the caller (they need loaders); they get a placeholder here
 * only if `placeholders` is true.
 */
export function buildSpaceGroup(
  space: Space | null | undefined,
  b: { top: number; plot?: number },
  brand: { primary: string; accent?: string },
  quality: "low" | "medium" | "high" = "medium",
  opts: { placeholders?: boolean; screens?: boolean } = {},
): THREE.Group {
  const g = new THREE.Group();
  g.name = "space";
  if (!space) return g;
  const plot = b.plot ?? 1;
  const dims: PlotDims = { H: KIT.blockSize / 2, top: b.top, floors: 0, cx: plot / 2, cz: plot / 2, plot };
  const accent = brand.accent && !/^#(f{6}|f4f1e9)$/i.test(brand.accent) ? brand.accent : "#F2C06B";
  for (const p of space.placements) {
    const def = codeAsset(p.asset);
    const obj = buildAsset(p.asset, { tint: p.tint ?? brand.primary, accent, label: p.label ?? def?.defaultText ?? "", quality }) ?? (opts.placeholders ? placeholder([0.1, 0.1, 0.1]) : null);
    if (!obj) continue;
    const t = placementTransform(p, dims);
    obj.position.copy(t.pos);
    obj.rotation.y = t.rotY;
    obj.scale.setScalar(p.scale ?? 1);
    obj.userData.placementId = p.id;
    if (p.link) obj.userData.link = p.link;
    g.add(obj);
  }
  if (opts.screens !== false) {
    const seen = new Set<string>();
    for (const s of space.screens) {
      if (seen.has(s.slot)) continue;
      seen.add(s.slot);
      const sg = buildScreen(s, dims, brand.primary);
      if (s.link) sg.userData.link = s.link;
      g.add(sg);
    }
  }
  g.userData.tick = (t: number, dt: number) => quality !== "low" && tickTree(g, t, dt);
  g.userData.dispose = () => disposeTree(g);
  return g;
}
