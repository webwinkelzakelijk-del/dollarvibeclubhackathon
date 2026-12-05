import sharp from "sharp";
const slugs = process.argv.slice(2);
const S = 400, cols = Math.min(5, slugs.length), rows = Math.ceil(slugs.length / cols);
const tiles = await Promise.all(slugs.map(async (s, i) => ({ input: await sharp(`art/renders/${s}.png`).resize(S, S).toBuffer(), left: (i % cols) * S, top: Math.floor(i / cols) * S })));
await sharp({ create: { width: cols * S, height: rows * S, channels: 4, background: "#10151D" } }).composite(tiles).png().toFile("art/renders/_montage.png");
