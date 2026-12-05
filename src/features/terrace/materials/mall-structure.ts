import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Parts, type Emit, type PBR } from "@/features/city3d/parts";
import { getMallMaterials, type MallMaterials, type MallQuality } from "./library";
import { boxUV } from "./uv";

/**
 * T-7 — moves the terrace mall STRUCTURE (T-1's buildTerraces) off the vertex-coloured city material onto
 * the realistic material library, without touching the layout code:
 *
 *   const p = new MallParts();            // instead of new Parts()  (still a Parts: every helper works)
 *   ... unchanged p.box / p.geo calls ...
 *   group.add(p.surfaces(quality));       // one merged, world-UV mesh per material
 *   const mesh = new THREE.Mesh(p.build(), cityMat);   // what is left: emissive strips, props, accents
 *
 * Routing is by T-1's palette colour (+ PBR preset), so adding a new structure colour = one ROUTE entry.
 * Anything emissive (LED strips, downlights, lit lift shafts) or unlisted stays on the city material.
 */
export type MallSurface = "floorStone" | "floorGranite" | "floorWood" | "wallCladding" | "concreteColumn" | "steelPainted" | "stepGrooved" | "metalBrushed";

/** colour (lower-case hex) -> surface; a function picks by PBR when one colour has two roles */
export const ROUTE: Record<string, MallSurface | ((pbr: PBR) => MallSurface | null)> = {
  "#40464e": "floorStone", // WALK: walkway tops
  "#8d949c": "floorGranite", // plaza dais
  "#23272e": "wallCladding", // CHARCOAL: back walls, masses behind the store rows
  "#2c3138": "wallCladding", // BASE: the mall footing
  "#1c2027": "wallCladding", // round plinth under the dome
  // SLAB_EDGE: slab bands, bulkheads, roof cap (matte/satin) vs. the lift-core frame (metal)
  "#1a1d22": (pbr) => (pbr[1] >= 0.5 ? "concreteColumn" : "wallCladding"),
  "#d9d4c9": "concreteColumn", // lift car floor / plinth tops
  "#1b1e24": "steelPainted", // DARK: railing posts + rails, bench legs
  "#1d2026": "steelPainted", // stair stringers + handrails
  "#2a2e35": "stepGrooved", // stair treads
  "#3a4352": "metalBrushed", // lift car
  "#b48a63": "floorWood", // plaza bench seats
};

const tmp = new THREE.Color();
const isLit = (e?: Emit) => !!e && e[3] > 0;

export class MallParts extends Parts {
  private bins = new Map<MallSurface, THREE.BufferGeometry[]>();
  /** pieces routed away from the city material, per surface (for stats / tests) */
  readonly counts: Partial<Record<MallSurface, number>> = {};

  constructor(private route: typeof ROUTE = ROUTE) {
    super();
  }

  override add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pbr: PBR, emit?: Emit): this {
    const r = isLit(emit) ? undefined : this.route["#" + tmp.set(color).getHexString()];
    const surface = typeof r === "function" ? r(pbr) : r;
    if (!surface) return super.add(geo, color, pbr, emit);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    // treads: grooves run in the walking direction (the tread's short horizontal side)
    let rotateFloor = false;
    if (surface === "stepGrooved") {
      g.computeBoundingBox();
      const s = g.boundingBox!.getSize(new THREE.Vector3());
      rotateFloor = s.x < s.z;
    }
    boxUV(g, { rotateFloor });
    let list = this.bins.get(surface);
    if (!list) this.bins.set(surface, (list = []));
    list.push(g);
    this.counts[surface] = (this.counts[surface] ?? 0) + 1;
    return this;
  }

  /**
   * One merged mesh per surface on the shared library materials (cast + receive shadows).
   * Call before or after build(); the routed pieces are consumed.
   */
  surfaces(quality: MallQuality = "high", materials?: MallMaterials): THREE.Group {
    const M = materials ?? getMallMaterials(null, { quality });
    const group = new THREE.Group();
    group.name = "mall-surfaces";
    for (const [surface, list] of this.bins) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, M[surface]);
      mesh.name = `mall-${surface}`;
      mesh.castShadow = surface !== "floorStone" && surface !== "floorGranite";
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    this.bins.clear();
    return group;
  }
}

/** the library glass for the structure (railings, lift panes) */
export function mallGlass(quality: MallQuality = "high"): THREE.Material {
  return getMallMaterials(null, { quality }).glass;
}
