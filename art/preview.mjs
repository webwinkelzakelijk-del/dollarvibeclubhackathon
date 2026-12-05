// Dev helper: flatten renders onto the #10151D world canvas for quick viewing.
// Usage: node art/preview.mjs <slug> [outfile]
import sharp from "sharp";
const [slug, out = `art/renders/_preview_${slug}.png`] = process.argv.slice(2);
const img = sharp(`art/renders/${slug}.png`);
const { width } = await img.metadata();
await sharp({ create: { width, height: width, channels: 4, background: "#10151D" } })
  .composite([{ input: `art/renders/${slug}.png` }]).png().toFile(out);
console.log(out);
