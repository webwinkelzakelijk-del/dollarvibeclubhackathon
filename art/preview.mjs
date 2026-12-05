// Dev helper: flatten a render onto the #10151D world canvas for quick viewing.
// Usage: node art/preview.mjs <slug> [maxWidth]
import sharp from "sharp";
const [slug, maxW = "1024"] = process.argv.slice(2);
const src = `art/renders/${slug}.png`;
const { width, height } = await sharp(src).metadata();
const flat = await sharp({ create: { width, height, channels: 4, background: "#10151D" } }).composite([{ input: src }]).png().toBuffer();
const out = `art/renders/_preview_${slug}.png`;
await sharp(flat).resize(Math.min(width, Number(maxW))).png().toFile(out);
console.log(out, width, height);
