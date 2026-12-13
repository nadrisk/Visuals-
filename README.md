# nadrisk studio

Music visuals in the browser, for iPhone and Mac. Arrange sculptures, light them, and (next phases) drop cues on your song so the camera and lights move from cue to cue.

Live: https://nadrisk.github.io/Visuals-/

## What works now (Phase A)

- **Scene:** ＋ Add shapes, 3D text, PNG/SVG extrusion and models (OBJ+MTL+textures, GLB, STL, or a ZIP). Layer list, hide, rename, duplicate, delete.
- **Safe placement:** Ground, Plinth or Float. Move objects on the top-down floor pad; they never go below the floor or inside each other (unless you tick Allow overlap). Size slider, turn dial with 15° snap.
- **Surface:** Matte, Gloss, Ceramic, Chrome, Iridescent, Velvet, Wax, Glass (or the model's original textures). Background gradient / solid, floor None / Gloss / Matte / Mirror / Cyc.
- **Light:** moods (Studio Rim, Candy, Dusk, Void, Monochrome, Club), key light direction and height, brightness, rim, softness.
- **Timeline:** load a song, tempo + first beat detection, bar grid over the waveform.
- **Export:** ⚡ Fast or ✨ Hyperreal, 360p–1080p, 24/30/60 fps, 16:9 / 9:16 / 1:1 / 4:5, with the song. "Peek Hyperreal" renders the current frame.

Keys: Space play · ⌘Z / ⇧⌘Z undo/redo · ⌘D duplicate · Delete remove.

## Coming next

B cues and camera · C light rhythm and light events · D surfaces and color · E scene tools · F finish.

## Develop

```
npm install
npm run dev
```
Pushing to `main` deploys to GitHub Pages.
