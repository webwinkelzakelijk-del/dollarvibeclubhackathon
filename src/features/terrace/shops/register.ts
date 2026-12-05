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
    // own near-clear glass: the interior must read through the shopfront from the high camera
    kit = new StorefrontKit({ cityMaterial: k.cityMat });
    kit.onChange = () => k.requestRender();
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
