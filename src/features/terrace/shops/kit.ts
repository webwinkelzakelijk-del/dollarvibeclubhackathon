import * as THREE from "three";
import { createAtlasMaterial, createCityMaterial, type CityUniforms } from "@/features/city3d/materials";
import { ArtAtlas, SignAtlas } from "./atlases";
import { setInteriorNight } from "./glb";
import { applyDetail } from "./detail";
import { clockHook, createSignAnimMaterial, SignMotion, type SignAnimUniforms } from "./anim";
import { StoreBatcher } from "./batch";
import { getMallMaterials, type MallMaterials } from "@/features/terrace/materials";

/**
 * T-2 — the shared storefront kit (create ONE per scene and pass it to every renderStorefront call).
 * Every storefront uses only these materials, so the structure can merge all units per material:
 *   city   — Lane K's city material (vertex colour + aEmit + aPBR): walls, frames, fascia, props, LEDs
 *   glass  — shopfront + skylight glass
 *   art    — the room-art atlas (the agent's room = the shop interior)
 *   sign   — the sign atlas (fascia, blade, badges), Lane K's atlas material (glows at night)
 *   spill  — additive vertex-coloured light spill (premium units, lit interiors at night)
 */
export class StorefrontKit {
  readonly uniforms: CityUniforms;
  readonly city: THREE.Material;
  readonly glass: THREE.Material;
  readonly art: THREE.MeshBasicMaterial;
  readonly sign: THREE.Material;
  readonly spill: THREE.MeshBasicMaterial;
  /** animated sign boards + window screens (shared shader material, one clock uniform) */
  readonly signAnim: THREE.ShaderMaterial;
  readonly signAnimUniforms: SignAnimUniforms;
  readonly signs = new SignAtlas();
  readonly arts = new ArtAtlas();
  private ownCity: boolean;
  private ownNight: boolean;
  /** T-7's shared PBR library (set via useRenderer); null = triplanar-detail fallback */
  mall: MallMaterials | null = null;
  /** Switch the store surfaces (cladding, frames, shutters, wood floors, glass, ceilings) to T-7's library. */
  useRenderer(renderer: THREE.WebGLRenderer, quality: "low" | "medium" | "high" = "high") {
    if (this.mall) return;
    this.mall = getMallMaterials(renderer, { quality });
    void this.mall.ready.then(() => this.onChange());
  }
  /** called when an atlas changes (logo / room art loaded): request a render */
  onChange: () => void = () => {};
  /** frames for the animated boards, only inside their motion windows (started by the first animated sign) */
  readonly motion = new SignMotion(() => this.onChange());
  /** every store merged per material across the whole mall (one draw call per material) */
  readonly batch = new StoreBatcher(() => this.onChange());

  private ownGlass: boolean;
  constructor(opts: { cityMaterial?: THREE.Material; uniforms?: CityUniforms; glass?: THREE.Material } = {}) {
    this.ownNight = !opts.uniforms;
    this.uniforms = opts.uniforms ?? { uNight: { value: 1 }, uTime: { value: 0 }, uPulse: { value: 1 } };
    this.ownCity = !opts.cityMaterial;
    this.city = opts.cityMaterial ?? createCityMaterial(this.uniforms);
    if (this.ownCity) applyDetail(this.city, "city"); // CC0 wood / concrete / brushed-metal detail
    this.ownGlass = !opts.glass;
    this.glass = opts.glass ?? new THREE.MeshStandardMaterial({ color: "#d6edf2", roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.07, depthWrite: false, envMapIntensity: 0.12, name: "storefront-glass" });
    this.art = new THREE.MeshBasicMaterial({ map: this.arts.texture, transparent: true, alphaTest: 0.45 });
    this.art.name = "storefront-art";
    this.sign = createAtlasMaterial(this.signs.texture, this.uniforms);
    this.sign.name = "storefront-sign";
    this.spill = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.spill.name = "storefront-spill";
    const sa = createSignAnimMaterial(this.signs.texture);
    this.signAnim = sa.material;
    this.signAnimUniforms = sa.uniforms;
    this.batch.addHook(clockHook(sa.uniforms));
    this.signs.onChange = () => this.onChange();
    this.arts.onChange = () => this.onChange();
    this.setDaylight(1 - this.uniforms.uNight.value);
  }

  /** Interior art is unlit: slightly dimmer by day, full warm at night (lit shops). */
  setDaylight(d: number) {
    if (this.ownNight) this.uniforms.uNight.value = 1 - d;
    this.art.color.setScalar(0.88 + 0.12 * (1 - d));
    this.spill.opacity = 0.06 + 0.5 * (1 - d);
    setInteriorNight(1 - d);
    if (this.signAnimUniforms) this.signAnimUniforms.uNight.value = 1 - d;
  }

  dispose() {
    if (this.ownCity) this.city.dispose();
    if (this.ownGlass) this.glass.dispose();
    this.art.dispose();
    this.sign.dispose();
    this.spill.dispose();
    this.motion.stop();
    this.batch.dispose();
    this.signAnim.dispose();
    this.signs.dispose();
    this.arts.dispose();
  }
}

export function createStorefrontKit(opts?: ConstructorParameters<typeof StorefrontKit>[0]) {
  return new StorefrontKit(opts);
}
