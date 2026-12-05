import fs from "node:fs";
import path from "node:path";
import { FLOOR_POLYGON, PALETTE } from "@/lib/room-template";
import { MainframeSchema, type Mainframe } from "@/lib/profile";

/**
 * Seed room art (Lane E). Each demo brand has a Blender-rendered toon room with
 * animated SVG layers, composed by `node art/compose.mjs` into
 * src/db/seed-art/<slug>.svg (+ <slug>.json holding the mainframe hotspot box).
 * See art/README.md for the pipeline.
 */
export type SeedArt = { svg: string; mainframe: Mainframe };

const SLUG_RE = /^[a-z0-9-]{1,64}$/;

/** Composed seed art for a demo brand, or null when none exists (fall back to placeholderArt). */
export function seedArtFor(slug: string): SeedArt | null {
  if (!SLUG_RE.test(slug)) return null;
  try {
    const dir = path.join(process.cwd(), "src/db/seed-art");
    const svg = fs.readFileSync(path.join(dir, `${slug}.svg`), "utf8");
    const meta = JSON.parse(fs.readFileSync(path.join(dir, `${slug}.json`), "utf8")) as { mainframe?: unknown };
    if (!svg.startsWith("<svg")) return null;
    return { svg, mainframe: MainframeSchema.parse(meta.mainframe) };
  } catch {
    return null;
  }
}

/** Placeholder room art, used when a brand has no composed seed art. */
export function placeholderArt(label: string): string {
  const { canvas, outline, signs, screens } = PALETTE;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <style>@keyframes blink{0%,100%{opacity:1}50%{opacity:.35}} .scr{animation:blink 2.4s ease-in-out infinite}</style>
  <polygon points="${FLOOR_POLYGON}" fill="${canvas}" stroke="${outline}" stroke-width="3" stroke-linejoin="round"/>
  <g transform="translate(330 300)">
    <rect x="0" y="0" width="80" height="58" rx="6" fill="${canvas}" stroke="${outline}" stroke-width="3"/>
    <rect class="scr" x="8" y="8" width="64" height="42" rx="3" fill="${screens}"/>
    <path d="M30 58 L26 78 L54 78 L50 58" fill="none" stroke="${outline}" stroke-width="3"/>
  </g>
  <text x="200" y="250" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="30" fill="${signs}">${label
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")}</text>
</svg>`;
}
