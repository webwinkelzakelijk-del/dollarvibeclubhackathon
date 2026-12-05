# Third-party licences

Everything not listed here is original work written for Vibe Tribe and handed over with the code.
3D/city assets have their own list in `public/city3d/LICENSES.md`.

## Runtime libraries (npm)

| Package | Use | Licence |
|---|---|---|
| `three` | WebGL renderer (world map, CRT boot screen) | MIT |
| `gsap` (incl. ScrollTrigger, SplitText) | UI motion | GreenSock "Standard No-Charge License" (free for commercial use, https://gsap.com/standard-license) |
| `lenis` | Smooth scroll on content pages | MIT |
| `next`, `react`, `react-dom` | App framework | MIT |

## Fonts (self-hosted by `next/font`, all SIL Open Font License 1.1)

| Font | Use |
|---|---|
| Inter Tight | HOLO headings + body |
| JetBrains Mono | HOLO HUD labels + numbers |
| VT323 | CRT boot screen text |
| Playfair Display | CRT boot screen wordmark (Black 900, slanted + rasterised at low resolution in canvas) |
| Geist, Geist Mono | Legacy pages |

## Original artwork / sound (no third-party source)

- VIBE TRIBE pixel logotype and arch mark (`src/features/holo/ui/logo.tsx`): drawn on a square grid in code for this project.
- UI sounds (`src/features/holo/ui/sound.ts`): synthesized at runtime with WebAudio; no samples.
- HOLO HUD look (`src/styles/holo.css`, `src/features/holo/**`): own code; no code, shader, asset, font, logo or text was taken from any reference site.
