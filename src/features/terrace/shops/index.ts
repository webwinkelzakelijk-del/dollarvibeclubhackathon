/**
 * T-2 public API — one storefront per brand on the terrace mall.
 *
 *   import { createStorefrontKit, renderStorefront } from "@/features/terrace/shops";
 *   const kit = createStorefrontKit({ cityMaterial, uniforms });     // ONE per scene (shared materials + atlases)
 *   kit.onChange = requestRender;                                    // logos / room art arrive async
 *   const out = renderStorefront(kit, { slot, room, tier, quality, daylight });  // src/lib/terraces.ts contract
 *   scene.add(out.object as THREE.Object3D);  out.update?.(dt, t);  out.dispose();
 * Every mesh uses one of kit.city / kit.glass / kit.art / kit.sign / kit.spill => merge per material.
 * Live build: hand `out.object` to Lane K's Construction (src/features/city3d/fx.ts).
 */
export { renderStorefront, type StorefrontDoor } from "./storefront";
export { createStorefrontKit, StorefrontKit } from "./kit";
export { themeFor, kindFor, type UnitKind } from "./theme";
