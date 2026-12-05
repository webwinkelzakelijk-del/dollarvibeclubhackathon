// Compose each Blender render + its animated overlay into ONE self-contained SVG.
//   node art/compose.mjs            -> all rooms + plaza
//   node art/compose.mjs vital      -> one slug
// Inputs : art/renders/<slug>.png + art/renders/<slug>.json (written by Blender)
//          art/overlays/<slug>.mjs (default export (meta) => { css, defs, body })
// Outputs: src/db/seed-art/<slug>.svg + src/db/seed-art/<slug>.json ({ mainframe })
//          public/world/plaza.svg (the 2x2 Tribe Center, 1024 canvas)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { XMLValidator } from "fast-xml-parser";
import { BASE_CSS } from "./overlays/_lib.mjs";

const ART = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(ART, "..");
export const ROOMS = [
  "vestige", "breezedeploy", "vital", "colateral", "novafront",
  "hey-quad", "dollarvibeclub", "tommyyipxyz", "b2g-pomodoro", "yiplabs",
];
const TITLES = {
  vestige: "Vestige", breezedeploy: "breezedeploy", vital: "VITAL", colateral: "CoLateral",
  novafront: "NovaFront", "hey-quad": "Hey Quad", dollarvibeclub: "DollarVibeClub",
  tommyyipxyz: "TOMMYYIPXYZ", "b2g-pomodoro": "B2G Pomodoro", yiplabs: "YipLabs.be", plaza: "Tribe Center",
};
const ROOM_PX = 1024; // embedded raster size for a 512 canvas room (2x for zoom / retina)
const PLAZA_PX = 1536; // embedded raster size for the 1024 canvas plaza
const QUALITY = Number(process.env.WEBP_Q ?? 85);

export async function encode(slug, { format = "webp" } = {}) {
  const png = path.join(ART, "renders", `${slug}.png`);
  const meta = JSON.parse(fs.readFileSync(path.join(ART, "renders", `${slug}.json`), "utf8"));
  const px = slug === "plaza" ? PLAZA_PX : ROOM_PX;
  let img = sharp(png).resize({ width: px, kernel: "lanczos3" });
  const buf = format === "webp"
    ? await img.webp({ quality: QUALITY, alphaQuality: 90, effort: 6, smartSubsample: true }).toBuffer()
    : await img.png({ compressionLevel: 9 }).toBuffer();
  const maskPng = path.join(ART, "renders", `${slug}_mask.png`);
  let maskUri = null;
  if (fs.existsSync(maskPng)) {
    const m = await sharp(maskPng).flatten({ background: "#000" }).greyscale().png({ compressionLevel: 9, palette: true, colours: 16 }).toBuffer();
    maskUri = `data:image/png;base64,${m.toString("base64")}`;
  }
  return { meta, maskUri, dataUri: `data:image/${format};base64,${buf.toString("base64")}` };
}

export async function buildSvg(slug, { format = "webp", variant } = {}) {
  const { meta, dataUri, maskUri } = await encode(slug, { format });
  const mod = await import(pathToFileURL(path.join(ART, "overlays", `${slug}.mjs`)).href);
  const fx = mod.default({ ...meta, variant });
  const S = meta.canvas;
  const H = meta.canvas_h ?? S;
  const css = `${BASE_CSS}\n${fx.css}`.replace(/\n\s*/g, "\n").trim();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${H}" viewBox="0 0 ${S} ${H}">
<title>${TITLES[slug] ?? slug} — Vibe Tribe</title>
<style>${css}</style>
<defs><mask id="vtMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${S}" height="${H}">${maskUri ? `<image href="${maskUri}" width="${S}" height="${H}" preserveAspectRatio="none"/>` : `<rect width="${S}" height="${H}" fill="#fff"/>`}</mask>${fx.defs ?? ""}</defs>
<image href="${dataUri}" x="0" y="0" width="${S}" height="${H}" preserveAspectRatio="none"/>
${fx.back ?? ""}
<g class="fx">
${fx.body}
</g>
</svg>
`;
  return { svg, meta };
}

async function main() {
  const only = process.argv.slice(2);
  const list = only.length ? only : [...ROOMS, "plaza"];
  const outDir = path.join(ROOT, "src", "db", "seed-art");
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(ROOT, "public", "world"), { recursive: true });
  for (const slug of list) {
    if (slug === "plaza") {
      // night (default) + day variants; plaza.svg = night for older clients
      for (const variant of ["night", "day"]) {
        const { svg } = await buildSvg(slug, { variant });
        const valid = XMLValidator.validate(svg);
        if (valid !== true) throw new Error(`plaza-${variant}: invalid XML: ${JSON.stringify(valid.err)}`);
        fs.writeFileSync(path.join(ROOT, "public", "world", `plaza-${variant}.svg`), svg);
        if (variant === "night") fs.writeFileSync(path.join(ROOT, "public", "world", "plaza.svg"), svg);
        console.log(`plaza-${variant}     ${(Buffer.byteLength(svg) / 1024).toFixed(1).padStart(7)} KB`);
      }
      continue;
    }
    const { svg, meta } = await buildSvg(slug);
    if (/<script|\son\w+=|href="(?!data:|#)/i.test(svg)) throw new Error(`${slug}: unsafe content in SVG`);
    const valid = XMLValidator.validate(svg);
    if (valid !== true) throw new Error(`${slug}: invalid XML: ${JSON.stringify(valid.err)}`);
    if (slug === "plaza") {
      fs.writeFileSync(path.join(ROOT, "public", "world", "plaza.svg"), svg);
    } else {
      fs.writeFileSync(path.join(outDir, `${slug}.svg`), svg);
      fs.writeFileSync(path.join(outDir, `${slug}.json`), JSON.stringify({ mainframe: meta.mainframe }, null, 2) + "\n");
    }
    const kb = (Buffer.byteLength(svg) / 1024).toFixed(1);
    console.log(`${slug.padEnd(15)} ${kb.padStart(7)} KB  mainframe=${JSON.stringify(meta.mainframe)}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
