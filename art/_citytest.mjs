import sharp from "sharp";
import { building } from "./city-lib.mjs";
const night = process.argv[2] === "night";
const specs = [["glass-tower", 4, "antenna", "#38A3F1"], ["office", 3, "flat", "#2563EB"], ["brick-loft", 3, "terrace", "#72C6BD"],
  ["storefront", 2, "garden", "#22C55E"], ["studio", 3, "billboard", "#E5322D"], ["landmark", 2, "dome", "#8C6A43"]];
const bs = await Promise.all(specs.map(([style, floors, roof, color]) => building({ style, floors, roof, color, night })));
const H = Math.max(...bs.map((b) => b.height));
const out = await sharp({ create: { width: 512 * 6, height: H, channels: 4, background: night ? "#10151D" : "#E9E4DA" } })
  .composite(bs.map((b, i) => ({ input: b.buf, left: i * 512, top: H - b.height }))).png().toBuffer();
await sharp(out).resize(1800).toFile(`art/renders/_city_${night ? "n" : "d"}.png`);
