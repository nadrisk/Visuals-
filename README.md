# nadrisk visuals

A simple 3D motion tool for music visuals. It runs in the browser on iPhone and Mac, is built on [Babylon.js](https://www.babylonjs.com/), and needs nothing installed. In Safari, tap **Share → Add to Home Screen** to use it like an app.

## What it does (Phase 1)
- **Objects:** built-in shapes; import models (GLB, OBJ + MTL + textures, STL, or a .zip of them); images become standing cards.
  - **On the floor:** the object always sits exactly on the floor.
  - **Floating:** it can never dip below the floor. You set its height, bob, sway and spin.
  - You position objects by dragging a dot on a top-down floor map, never with 3D handles.
- **Look:**
  - 14 material presets: chrome, gold, glass, iridescent, neon, jelly, stone and more.
  - Light setups, plus lights placed by angle and height so they always aim at the scene and stay above the floor.
  - Strobes on the actual lights, synced to tempo or the kick.
  - Environment reflections, gradient or solid backgrounds, and floors: glossy, matte, mirror, studio curve, shadow-only for compositing, or none.
  - Fog, bloom, glow and vignette.
- **Motion:** CapCut-style In / Loop / Out presets with easing: back, elastic, bounce and more. Loops follow the song tempo.
- **Camera:** 6 locked moves (Orbit, Focus, Worm's-eye, Bird's-eye, Push/pull, Side slide) in a shot list. Every camera frames the scene automatically and can't go below the floor.
- **Audio:**
  - Load a song and it's analyzed once into kick, bass, level and highs, with 2 tempo-synced LFOs.
  - The **∿** button next to any slider connects it to one of those sources.
  - Tap tempo.
- **Export:**
  - Frame-by-frame MP4 (H.264 + AAC) with the song, or a PNG still.
  - 16:9, 9:16, 1:1 and 4:5, from 360p to 1080p, at 15, 24, 30 or 60 fps.
  - Draft, Standard or High quality.
  - A time estimate before rendering, and a flash-safe strobe limit.

## Phase 2
- **Tempo:**
  - Automatic BPM and first-beat detection when you load a song, with ×2 / ÷2 and a beat-grid offset.
  - **Stems:** each stem file becomes its own level and hits sources.
  - **MIDI files:** any note, velocity, low notes or high notes become sources.
- **Camera:** cuts on the beat (every 1 beat to 4 bars, in order or shuffled), and a kick zoom punch.
- **FX tab:**
  - **Effects:** trails (echo), RGB split, glitch blocks, kaleidoscope, mirror, warp, zoom blur, pixelate, hue shift, gradient map, posterize, invert, scanlines and grain. Every effect can be driven by audio.
  - **Presets:** Dreamy, Dubstep glitch, Kaleido trip, VHS, Duotone, Acid melt and 8-bit.
- **3D text:**
  - 5 bundled fonts, or upload your own (TTF / OTF / WOFF).
  - Thickness and letter-spacing controls.
  - Letter-by-letter In / Loop / Out.
- **Extrude PNG / SVG:** a transparent logo or artwork becomes a 3D shape, with the image on the front.
- **Copies (instancing):** line, grid, ring, spiral, scatter or floating cloud, up to 300 copies.
  - Random turn and size.
  - A delay per copy, so animations ripple through.
  - Floor guardrails still apply to every copy.

Projects and imported files save automatically on the device (IndexedDB).

## Develop
```
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
```
Pushing to `main` deploys to GitHub Pages through `.github/workflows/pages.yml`. In the repository settings, set **Pages → Source** to **GitHub Actions**.
