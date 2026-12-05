/**
 * MALL-2 public API (shop units + branding + growth). See unit.ts for the design.
 *
 *   import { renderUnit, triggerConstruction, onMovedIn } from "@/features/mall/shops";
 *   const out = renderUnit(kit, { slot, room, tier, quality, daylight });   // RenderUnit contract (src/lib/mall.ts)
 *   scene.add(out.object as THREE.Object3D);  out.update?.(dt, t);  out.dispose();
 *   // on SSE room.placed: triggerConstruction(slug) -> hoarding, scaffold, assemble, sign lights up
 *   // then onMovedIn(cb) fires with the slug ("New neighbor moved in" moment, MALL-3).
 * Units set `object.userData.animating` while they need frames (render on demand otherwise).
 */
import type { RenderUnit } from "@/lib/mall";
import { renderUnit as impl } from "./unit";

export const renderUnit: RenderUnit = impl;
export { triggerConstruction, onMovedIn, SIGN_TEXEL } from "./unit";
export { themeFor, kindFor, type UnitKind, type ShopTheme } from "./theme";
export { createDefaultKit } from "./kit";
