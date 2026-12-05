import { FLOOR_POLYGON, PALETTE } from "@/lib/room-template";

/**
 * Placeholder room art for seeded brands.
 * OWNER: Lane E (room art) replaces this with hand-made, animated SVG rooms —
 * export `seedArtFor(slug)` returning { svg, mainframe } with the same signature.
 */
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
