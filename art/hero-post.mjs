// Crop the night hero shot to the 1200x630 Open Graph image.
//   node art/hero-post.mjs  ->  public/world/og-world.png
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(ROOT, "docs/art/hero-octane-night.png");
const { width, height } = await sharp(src).metadata();
// 1200:630 = 1.905; the hero is 16:9 -> crop the height around the district centre
const cw = width, ch = Math.round(width / (1200 / 630));
const top = Math.max(0, Math.min(height - ch, Math.round(height * 0.5 - ch / 2)));
await sharp(src).extract({ left: 0, top, width: cw, height: ch }).resize(1200, 630).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10, dither: 0.6 }).toFile(path.join(ROOT, "public/world/og-world.png"));
console.log("public/world/og-world.png");
