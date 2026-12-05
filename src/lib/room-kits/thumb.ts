import "server-only";
import fs from "node:fs";
import path from "node:path";
import { renderAsync } from "@resvg/resvg-js";
import { renderKit, type KitBrand, type KitProfile } from "./index";

const GEIST = path.join(/*turbopackIgnore: true*/ process.cwd(), "node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf");
const fontFiles = (() => {
  try {
    return fs.existsSync(/*turbopackIgnore: true*/ GEIST) ? [GEIST] : [];
  } catch {
    return [];
  }
})();

// Kit art only uses sans-serif text, so the bundled Geist is enough: skipping the system font
// scan makes a render ~10x faster on hosts with many fonts.
const font = fontFiles.length
  ? { loadSystemFonts: false, fontFiles, defaultFontFamily: "Geist", sansSerifFamily: "Geist" }
  : { loadSystemFonts: true };

/** Small LRU so the kit grid / list_room_kits don't re-render identical thumbnails. */
const cache = new Map<string, Buffer>();
const CACHE_MAX = 64;

/** PNG thumbnail of a kit room (transparent, or on the navy world background). */
export async function kitThumbnail(kitId: string, brand: KitBrand | null, profile: KitProfile, size = 256, background?: string): Promise<Buffer> {
  const px = Math.max(64, Math.min(512, Math.round(size)));
  const key = JSON.stringify([kitId, brand?.primary, brand?.accent, brand?.logo?.length, profile.name, profile.category, px, background]);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const { svg } = renderKit(kitId, brand, profile);
  const img = await renderAsync(svg, { fitTo: { mode: "width", value: px }, background, font, logLevel: "off" });
  const png = Buffer.from(img.asPng());
  cache.set(key, png);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return png;
}
