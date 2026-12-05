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
- Synthesized UI sounds + fallback ambient pad (`src/features/holo/ui/sound.ts`): generated at runtime with WebAudio (own code); they play whenever a sample below is not loaded yet or cannot be decoded.
- HOLO HUD look (`src/styles/holo.css`, `src/features/holo/**`): own code; no code, shader, asset, font, logo or text was taken from any reference site.

## Audio (`public/audio/**`, C-7)

Per-file details (source URL, creator, licence URL, Openverse id) are in `public/audio/sfx/manifest.json`
and `public/audio/ambient/manifest.json`. Only CC0 recordings were used (found through the Openverse API with
`license=cc0`, hosted by Freesound) plus one generated layer. All files were trimmed, loudness-normalised and
re-encoded (Opus/WebM + AAC) for Vibe Tribe.

### Ambient score (`public/audio/ambient/`, seamless loops, -20 LUFS)

| File | Scene | Built from | Licence |
|---|---|---|---|
| `home` | boot + home screen | [PAD_LightWaves - pretty](https://freesound.org/people/Karma-Ron/sounds/240624) by Karma-Ron | CC0 1.0 |
| `city` | city map | [image31_s ambient pad](https://freesound.org/people/Karma-Ron/sounds/240622) by Karma-Ron + a city-hum texture generated with WaveSpeed (model `elevenlabs/sound-effects-v2`, ElevenLabs Sound Effects v2) for Vibe Tribe, owned by the project | CC0 1.0 + own |
| `room` | inside rooms | [VHS warm pad](https://freesound.org/people/SamplingSamTheMarylandMan/sounds/468033) by SamplingSamTheMarylandMan | CC0 1.0 |

### Sound effects (`public/audio/sfx/`, about -17 LUFS)

| File | Cue | Source | Creator | Licence |
|---|---|---|---|---|
| `hover` | UI hover tick | [hover over a button.wav](https://freesound.org/people/zepurple/sounds/540269) | zepurple | CC0 1.0 |
| `click` | UI click | [SFX UI Button Click](https://freesound.org/people/suntemple/sounds/253168) | suntemple | CC0 1.0 |
| `confirm` | confirm | [UI Confirm](https://freesound.org/people/unfa/sounds/584184) | unfa | CC0 1.0 |
| `back` | back / close | [Minimalist Sci-Fi UI Cancel](https://freesound.org/people/plasterbrain/sounds/423167) | plasterbrain | CC0 1.0 |
| `whoosh` | fly-to | [hi speed electronic whoosh 1.wav](https://freesound.org/people/martian/sounds/19307) | martian | CC0 1.0 |
| `riser` | room dive | [Energy Riser](https://freesound.org/people/magnuswaker/sounds/522095) | magnuswaker | CC0 1.0 |
| `crt-on` | CRT power on | [turning on a tv.wav](https://freesound.org/people/squidge316/sounds/404930) | squidge316 | CC0 1.0 |
| `crt-off` | CRT power off | [TV Off (short)](https://freesound.org/people/snakebarney/sounds/138115) | snakebarney | CC0 1.0 |
| `crt-hum` | CRT hum loop (boot) | [electric hum less buzz.wav](https://freesound.org/people/soundofsong/sounds/641336) | soundofsong | CC0 1.0 |
| `scan` | scan / panel open | [DoorScan.wav](https://freesound.org/people/theshuggie/sounds/371009) | theshuggie | CC0 1.0 |
| `door` | room opens | [Sci-fi door open](https://freesound.org/people/H2x/sounds/415544) | H2x | CC0 1.0 |
| `glitch` | kinetic pulse | [Glitch 01](https://freesound.org/people/JacksonMiller0/sounds/237607) | JacksonMiller0 | CC0 1.0 |
| `chime` | notifications ("New neighbour moved in") | [Chime Notification](https://freesound.org/people/Jofae/sounds/380482) | Jofae | CC0 1.0 |
| `blip-1..3` | data blips near the cursor | [Blip_C_04](https://freesound.org/people/cabled_mess/sounds/350862), [Blip_C_02](https://freesound.org/people/cabled_mess/sounds/350864), [Blip_C_09](https://freesound.org/people/cabled_mess/sounds/350859) | cabled_mess | CC0 1.0 |
