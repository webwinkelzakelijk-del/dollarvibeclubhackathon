# Lane I: share (OG images, QR, embed, map snapshot, social share)

Every `/p/<slug>` link shows up as the room itself: a 1200×630 card in the brand's colours, on the
night business-district look (dark-glass plinth, brand light edge, light pooling under the brand).

## Endpoints and pages

| Route | What |
|---|---|
| `GET /api/og/<slug>` | 1200×630 PNG card: room art on its plinth, brand logo + category, name, tagline, owner · country, dated metric, upvotes, vibetribe wordmark + URL. |
| `GET /api/og/world` | 1200×630 PNG of the whole district (home page). |
| `GET /api/share/snapshot.png?cx=&cy=&zoom=&w=&h=` | Map snapshot of a view (world-space centre, zoom = screen px per world unit, viewport CSS px). Output up to 2× density, capped at 1600 px. `fit=1` frames the whole world. Subtle watermark. |
| `GET /api/share/room/<slug>` | Transparent room-on-plinth PNG (poster hero). |
| `GET /embed/<slug>` | Embeddable card (route handler, so only this route sends `Content-Security-Policy: frame-ancestors *`; no global proxy). Animated room art, brand-coloured CTA, upvotes, "Visit in Vibe Tribe →". Posts its height to the parent. |
| `/embed.js` | `<script src="https://<host>/embed.js" data-room="<slug>" async></script>` inserts an auto-resizing iframe. Optional `data-width`, `data-radius`. |
| `/share/<slug>/poster` | Printable A4 / US Letter poster (`?size=letter`): room, name, tagline, metric, big QR, "Visit my room in Vibe Tribe". |

All images are rendered with `@resvg/resvg-js` using the bundled Geist TTFs (OFL, `src/features/share/fonts/`), because containers have no system fonts.
Results are cached in Postgres (`share_og_cache`, keyed by the version id, tower height, upvotes and host), and served with `Cache-Control: public, max-age=86400`.
Room SVGs that embed `data:image/webp` are transcoded with `sharp` (Apache-2.0, already installed as Next's optional dependency), because resvg 2.6 can't decode WebP.

## World plugin (`src/extensions/share.tsx`)

- **Hud** (`bottom-right`): a camera button opens the map snapshot sheet (This view / Whole world; Download, Copy image, Share with files via Web Share level 2). A share button opens the world share sheet. The current view comes from `camera.screenToWorld`, so it doesn't depend on how the host stores its camera.
- **ProfileActions**: Share (native sheet when available, plus X, LinkedIn, Facebook, WhatsApp, Telegram, Reddit, Bluesky and email with prefilled "Step inside <name>'s room on Vibe Tribe: <tagline>", and Copy link with ✓), QR (styled, PNG/SVG download, poster link), and Embed (script + iframe snippets, live preview, copy).
- MCP tool `get_share_kit` (`src/extensions/mcp/share.ts`) returns the profile URL, OG URL, share text, intent links, embed snippets, poster URL and QR SVG for an agent.
- `src/features/share/metadata.ts` exports `roomShareMetadata(slug)` / `worldShareMetadata()`. Lane C's `/p/[slug]` and `/` already emit the same `og:image` + `twitter:card=summary_large_image`.

## Evidence

- `docs/screenshots/share-og-tommyyipxyz.png`, `share-og-world.png`, `share-snapshot.png`, `share-poster-a4.png`, `share-embed-test-page.png` (cross-origin: `docs/share/embed-test.html` served from :3199 embedding :3109).
- The styled QR decodes with jsQR at 180 px and 400 px for three URLs, including a long slug.
- Memory measurements are in the final report (`[share] ... rss=` log lines).
