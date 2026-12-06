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

## Adapted code (C-8 clouds)

`src/features/holo/clouds/shaders.ts`, volumetric path (tiers 3-4, `CLOUD_HQ`): the cloud density shaping (coverage remap
against a semi-circle height factor), detail erosion ("fluffy top, whippy bottom"), dual-lobe Henyey-Greenstein phase,
3-octave multiple-scattering approximation, powder term and energy-conserving step integration are adapted (GLSL, rewritten
for a flat slab, our palette and a single on-demand draw call) from the `threejs-volumetric-clouds` skill, example
`weather-volume-clouds`, of https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills (no files, textures or
LUTs copied; the noise texture is baked in code by `clouds/noise.ts`).

```
MIT License

Copyright (c) 2026 Scott Sun
(weather-volume-clouds example source and assets: Copyright (c) 2025 Su, MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Tiers 0-2 cloud path, the noise bake and the ground cloud shadows (`clouds/glsl.ts`) are own code.
