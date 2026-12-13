# nadrisk studio

Music visuals in the browser, for iPhone and Mac. Arrange sculptures, light them, and (next phases) drop cues on your song so the camera and lights move from cue to cue.

Live: https://nadrisk.github.io/Visuals-/

## What works now (Phases A–F)

- **Scene:** ＋ Add shapes, 3D text, PNG/SVG extrusion and models (OBJ+MTL+textures, GLB, STL, or a ZIP). Layer list, hide, rename, duplicate, delete.
- **Safe placement:** Ground, Plinth or Float. Move objects on the top-down floor pad; they never go below the floor or inside each other (unless you tick Allow overlap). Size slider, turn dial with 15° snap.
- **Scene tools:** Arrange in one tap (Line up, Circle, Hero, Spread, Center). Put an object On top of another. Copies of any object as a Line, Ring, Grid, Scatter or Stack (count, spacing, twist), drawn as cheap instances.
- **Motion:** slow Spin (degrees per bar) and beat reactions: Pulse, Hop, Spin step or Swap (objects take turns), on kick, snare, hats, beat or bar, with Ripple across copies. Per cue, each object can change size, turn, lift and visibility; it arrives the same way the camera does (Glide, Cut, Push). Cues with object changes get an orange dot.
- **Surface:** Matte, Gloss, Lacquer, Ceramic, Rubber, Chrome, Brushed, Iridescent, Pearl, Velvet, Wax, Jelly, Glass, Neon (or the model's original textures). Detail relief: Grain, Ribbed, Hammered, Tiles, Flow, Speckle with scale and strength.
- **Color:** palettes (built-in or pulled from any image) color objects, background, floor and light rig in one tap. Background Gradient / Radial / Solid / Image; floor None / Gloss / Matte / Mirror / Cyc. Grade looks (Clean, Soft film, Crisp, Faded, Warm, Cold, Punchy) plus exposure, contrast, saturation, warmth, vignette and grain.
- **Light:** moods (Studio Rim, Candy, Dusk, Void, Monochrome, Club), key light direction and height, brightness, rim, softness.
- **Light rig:** Halo, Backline, Overhead or Halo + Backline fixtures with beams in the haze. Haze, Snap ↔ Glow and Flash-safe (never more than 3 flashes a second).
- **Rhythm:** each cue picks how the rig plays: Hold, Pulse, Strobe, Chase, Color step, Sweep, Blackout hit, Build or Off, on the kick, snare, hats, beat or bar. Kick / snare / hat hits are found in the song (adjustable sensitivity) and shown as ticks on the timeline.
- **Light events:** your own Hit, Flash, Fade in, Fade out, Swell, Burst, Hits on… and Blackout, placed at the playhead (L). Put them in Front (glare toward the camera), Back (ambiance behind the subject) or on the Rig. Drag them on the timeline; drag the right edge to lengthen.
- **Timeline:** load a song, tempo + first beat detection, bar grid over the waveform.
- **Cues:** drop cues on the song (◆+ or M), drag them on the timeline (snap to bar / beat). Each cue sets the camera: look at (whole scene or one object), side, height (worm's eye → bird's eye), distance (macro → wide) and lens. The camera glides between cues with no stops; arrive by Glide, Cut or Push through. Drag in the viewer to set the selected cue's angle. Auto cues finds the intro, builds, breaks and drops of your song. Drift keeps held shots alive; Loop makes the end glide back into the start.
- **Projects:** as many as you like on each device, with thumbnails (☰ or tap the project name). Rename, duplicate, delete. Save project file… packs the project with its song, models and images into one .nadrisk file to move between iPhone and Mac.
- **Export:** presets (Reel / TikTok, YouTube, Square, 4:5, Quick draft, Final), motion blur for ✨ Hyperreal, the screen stays on while rendering, files are named after the project. ✨ peek in the viewer renders this frame in Hyperreal.
- **Export details:** whole song or one section (cue → next cue), ⚡ Fast or ✨ Hyperreal, 360p–1080p, 24/30/60 fps, 16:9 / 9:16 / 1:1 / 4:5, with the song. "Peek Hyperreal" renders the current frame.

Keys: Space play · M add cue · L add light hit · J / K previous / next cue · ⌘Z / ⇧⌘Z undo/redo · ⌘D duplicate · Delete remove.

## Coming next

All planned phases are in. See docs/DEVICE-CHECKLIST.md for a quick test on iPhone and Mac.

## Develop

```
npm install
npm run dev
```
Pushing to `main` deploys to GitHub Pages.
