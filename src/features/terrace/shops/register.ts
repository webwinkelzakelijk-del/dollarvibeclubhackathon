/**
 * T-2 -> T-1: importing this module registers the brand storefronts with the city's terrace mall
 * (`import "@/features/terrace/shops/register"` once from the mall layout). T-1's fallback units stay
 * in use if this module is not loaded or a storefront throws.
 *
 * Adapter: T-1's StorefrontKit (cityMat, glass, signTexture, image, requestRender) -> one cached T-2
 * kit per T-1 kit (shared city material + glass, plus T-2's sign atlas, room-art atlas and light spill).
 */
import { registerStorefrontRenderer, type StorefrontKit as CityStorefrontKit } from "@/features/city3d/storefronts";
import { StorefrontKit } from "./kit";
import { renderStorefront } from "./storefront";

const kits = new WeakMap<CityStorefrontKit, StorefrontKit>();

export function kitFor(k: CityStorefrontKit): StorefrontKit {
  let kit = kits.get(k);
  if (!kit) {
    // own city-material instance (with CC0 triplanar detail) + own near-clear glass; night follows input.daylight
    kit = new StorefrontKit();
    kit.onChange = () => k.requestRender();
    // T-7 materials need the renderer: used as soon as T-1's kit exposes it (StorefrontKit.renderer)
    const r = (k as unknown as { renderer?: import("three").WebGLRenderer }).renderer;
    if (r) kit.useRenderer(r);
    kits.set(k, kit);
  }
  return kit;
}

registerStorefrontRenderer((k, input) => {
  const kit = kitFor(k);
  kit.setDaylight(input.daylight);
  const out = renderStorefront(kit, input);
  return out;
});
