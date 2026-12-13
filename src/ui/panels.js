// The five tabs: Scene, Surface, Light, Timeline, Export.
import { el, row, hint, section, button, slider, seg, tiles, color, toggle, select, textInput, dial, fileButton } from './dom.js';
import { floorPad } from './floorpad.js';
import { state, commit, selected, selectedCue, selectedEvent, newObject, uid, duration } from '../core/state.js';
import { RHYTHMS, RHYTHM_HINT, TRIGGERS, EVENT_TYPES, POSITIONS } from '../scene/rhythm.js';
import { SETUPS, PLACES, PATHS, PATH_HINT, GLOWS as EMIT_GLOWS, MAX_EMITTERS, newEmitter } from '../scene/emitters.js';
import { sortedCues, snapTime, TRANSITIONS, HEIGHTS, LENS_LIST, SHOTS, MOVES, MOVE_HINT, STUTTERS, ELEV_MIN, ELEV_MAX } from '../scene/camera.js';
import { audio, detectTempo } from '../core/audio.js';
import { assetSet } from '../core/store.js';
import { separate, MIN_FLOAT } from '../scene/objects.js';
import { SURFACES, GLOWS, DETAILS } from '../scene/materials.js';
import { PALETTES, paletteFromImage, applyPalette, swatchCSS } from '../scene/palette.js';
import { GRADES } from '../scene/stage.js';
import { MOODS } from '../scene/lights.js';
import { FONTS } from '../scene/extrude.js';
import { RESOLUTIONS, FPS, exportRange } from '../export/exporter.js';
import { ASPECTS } from '../scene/world.js';
import { ARRAYS, MAX_COPIES, REACTIONS, REACTION_HINT, keyState } from '../scene/motion.js';
import { ARRANGE, arrange } from '../scene/arrange.js';
import { SHAPES, RATES, MAX_LFOS, newLfo, wave, lfoTargets } from '../scene/lfo.js';

const KIND_ICON = { shape: '◆', model: '▲', text: 'T', extrude: '▣' };
const SHAPE_TILES = [['sphere', '●'], ['box', '■'], ['torus', '◎'], ['knot', '∞'], ['cylinder', '▮'], ['cone', '▲'], ['capsule', '⬮'], ['gem', '◆']];
export const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const fmtDur = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

// ---------- Scene ----------
export function scenePanel(ctx) {
  const p = state.project, o = selected(), objs = ctx.world.objects;
  const out = [];
  out.push(el('div', { class: 'bar' },
    button('＋ Add', () => addSheet(ctx), 'primary big'),
    el('span', { class: 'grow' }),
    el('label', { class: 'mini' }, el('input', { type: 'checkbox', checked: p.allowOverlap, onchange: (e) => commit((q) => { q.allowOverlap = e.target.checked; separate(q, objs); }) }), ' Allow overlap')));

  out.push(el('div', { class: 'layers' }, ...p.objects.map((x) =>
    el('div', { class: 'layer' + (x.id === state.sel ? ' on' : '') + (x.hidden ? ' off' : ''), onclick: () => ctx.select(x.id) },
      el('i', {}, KIND_ICON[x.kind] || '◆'), el('span', {}, x.name),
      el('button', { class: 'eye', title: x.hidden ? 'Show' : 'Hide', onclick: (e) => { e.stopPropagation(); commit(() => { x.hidden = !x.hidden; }); } }, x.hidden ? '◌' : '●'))),
  p.objects.length ? null : hint('Empty scene. Press ＋ Add to start.')));

  if (p.objects.length > 1) out.push(section('Arrange',
    el('div', { class: 'chips' }, ...ARRANGE.map(([k, label]) => el('button', { class: 'chip2', onclick: () => commit((q) => arrange(q, objs, k)) }, label)))));

  if (!o) { out.push(hint('Tap an object in the viewer or in the list to edit it.')); return out; }
  const sep = () => separate(state.project, objs, o.id);
  // objects this one may sit on: not itself, and nothing that already sits on it
  const sitsOn = (x, id, d = 0) => d < 8 && x.place === 'on' && (x.on === id || sitsOn(p.objects.find((y) => y.id === x.on) || {}, id, d + 1));
  const bases = p.objects.filter((x) => x.id !== o.id && !sitsOn(x, o.id));
  out.push(section('Placement',
    seg(null, [['ground', 'Ground'], ['float', 'Float'], ...(bases.length ? [['on', 'On top']] : [])], () => o.place, (v) => {
      if (v === 'on' && !bases.some((x) => x.id === o.on)) o.on = bases[0].id;
      o.place = v; sep(); }),
    o.place === 'on' ? select('On', bases.map((x) => [x.id, x.name]), () => o.on, (v) => { o.on = v; sep(); }) : null,
    o.place === 'on' ? null : floorPad(ctx),
    o.place === 'float' ? slider('Height', () => o.height, (v) => { o.height = v; sep(); }, { min: MIN_FLOAT, max: 3, step: 0.01 }) : null,
    slider('Size', () => o.size, (v) => { o.size = v; sep(); }, { min: 0.2, max: 4, step: 0.01 }),
    dial('Turn', () => o.turn, (v) => { o.turn = v; }, { snap: () => !ctx.ui.freeTurn }),
    row('', el('label', { class: 'mini' }, el('input', { type: 'checkbox', checked: !!ctx.ui.freeTurn, onchange: (e) => { ctx.ui.freeTurn = e.target.checked; } }), ' Free turn (no 15° snap)'))));

  if (o.kind === 'text') out.push(section('Text',
    textInput('Text', () => o.text, (v) => { o.text = v || ' '; }, { multiline: true }),
    select('Font', Object.entries(FONTS).map(([k, f]) => [k, f.label]), () => o.font, (v) => { o.font = v; }),
    seg('Depth', [[0.08, 'Thin'], [0.25, 'Medium'], [0.6, 'Deep']], () => o.depth, (v) => { o.depth = v; })));
  if (o.kind === 'extrude') out.push(section('Extrusion',
    seg('Depth', [[0.05, 'Thin'], [0.2, 'Medium'], [0.5, 'Deep']], () => o.depth, (v) => { o.depth = v; })));

  out.push(...motionSections(ctx, o, sep));

  out.push(section('Object',
    textInput('Name', () => o.name, (v) => { o.name = v || o.name; }),
    el('div', { class: 'btns' },
      button('Duplicate', () => ctx.duplicate()),
      button('Delete', () => ctx.remove(), 'danger'))));
  return out;
}

// Copies, beat motion and cue keys for one object.
function motionSections(ctx, o, sep) {
  const p = state.project, A = o.array, M = o.motion, out = [];
  out.push(section('Copies',
    el('div', { class: 'chips' }, ...ARRAYS.map(([k, label]) =>
      el('button', { class: 'chip2' + (A.kind === k ? ' on' : ''), onclick: () => commit(() => { if (k === 'stack' && A.kind !== 'stack') A.spacing = 0; else if (A.kind === 'stack' && k !== 'stack') A.spacing = 0.3; A.kind = k; if (k !== 'none') A.count = Math.min(A.count, MAX_COPIES[k]); sep(); }) }, label))),
    A.kind === 'none' ? hint('Repeat this object in a line, ring, grid, scatter or stack. Copies share its surface and motion.') : null,
    A.kind === 'none' ? null : slider('Count', () => A.count, (v) => { A.count = Math.round(v); sep(); }, { min: 2, max: MAX_COPIES[A.kind], step: 1 }),
    A.kind === 'none' ? null : slider('Spacing', () => A.spacing, (v) => { A.spacing = v; sep(); }, { min: 0, max: 3, step: 0.01 }),
    A.kind === 'none' ? null : slider('Twist', () => A.twist, (v) => { A.twist = v; }, { min: -90, max: 90, step: 1, unit: '°' }),
    A.kind === 'ring' ? seg('Facing', [['around', 'Around'], ['same', 'Same way']], () => A.face, (v) => { A.face = v; }) : null,
    A.kind === 'scatter' ? el('div', { class: 'btns' }, button('🎲 Shuffle', () => commit(() => { A.seed = (A.seed % 9973) + 1; sep(); }))) : null));

  out.push(section('Motion',
    slider('Spin', () => M.spin, (v) => { M.spin = v; }, { min: -180, max: 180, step: 1, unit: '°/bar' }),
    el('div', { class: 'chips' }, ...REACTIONS.map(([k, label]) =>
      el('button', { class: 'chip2' + (M.mode === k ? ' on' : ''), onclick: () => commit(() => { M.mode = k; }) }, label))),
    hint(REACTION_HINT[M.mode]),
    M.mode === 'none' ? null : seg('On', TRIGGERS, () => M.trigger, (v) => { M.trigger = v; }),
    M.mode === 'none' || M.mode === 'swap' ? null : slider('Amount', () => M.amount, (v) => { M.amount = v; }, { min: 0, max: 1.5, step: 0.01 }),
    M.mode === 'none' || M.mode === 'swap' || A.kind === 'none' ? null : slider('Ripple', () => M.ripple, (v) => { M.ripple = v; }, { min: 0, max: 0.25, step: 0.005, unit: ' s' }),
    p.song ? null : hint('Without a song, reactions follow a 120 BPM beat.')));

  const cues = sortedCues(p), c = cues.filter((q) => q.t <= state.t + 1e-3).pop();
  if (!c) { out.push(section('At cue', hint('Add cues on the Timeline, then set this object’s size, turn, lift and visibility per cue: it moves smoothly from cue to cue.'))); return out; }
  const cur = () => (c.objs && c.objs[o.id]) || keyState(p, o.id, c.t);
  const setK = (k) => (v) => { if (Math.abs(state.t - c.t) > 1e-3) ctx.setTime(c.t); c.objs = c.objs || {}; c.objs[o.id] = { ...cur(), [k]: v }; };
  const keyed = !!(c.objs && c.objs[o.id]);
  out.push(section(`At cue ${c.name} (${fmtTime(c.t)})${keyed ? ' ◆' : ''}`,
    slider('Size ×', () => cur().size, setK('size'), { min: 0.2, max: 3, step: 0.01 }),
    slider('Turn +', () => cur().turn, setK('turn'), { min: -360, max: 360, step: 1, unit: '°' }),
    slider('Lift', () => cur().lift, setK('lift'), { min: 0, max: 3, step: 0.01 }),
    toggle('Visible', () => cur().show > 0.5, (v) => setK('show')(v ? 1 : 0)),
    keyed ? el('div', { class: 'btns' }, button('Clear this cue', () => commit(() => { delete c.objs[o.id]; }))) : null,
    hint('Changes arrive at this cue the same way the camera does (Glide, Cut or Push). Move the playhead to another cue to set its look.')));
  return out;
}

function addSheet(ctx) {
  const add = (o) => { ctx.closeOverlay(); ctx.add(o); };
  const sheet = el('div', { class: 'sheet' },
    el('h3', {}, 'Add to scene'),
    el('h4', {}, 'Shapes'),
    el('div', { class: 'tiles icons' }, ...SHAPE_TILES.map(([s, ic]) =>
      el('button', { class: 'tile', onclick: () => add(newObject('shape', { shape: s })) }, el('b', {}, ic), el('span', {}, newObject('shape', { shape: s }).name)))),
    el('h4', {}, 'Text & images'),
    el('div', { class: 'tiles icons' },
      el('button', { class: 'tile', onclick: () => add(newObject('text', { text: 'TEXT' })) }, el('b', {}, 'T'), el('span', {}, '3D text')),
      fileTile('▣', 'Extrude PNG / SVG', 'image/png,image/svg+xml,.png,.svg', false, async (files) => {
        const id = await storeAsset(files); add(newObject('extrude', { asset: id, name: files[0].name.replace(/\.[^.]+$/, '') }));
      }),
      fileTile('▲', 'Import model', '.obj,.mtl,.glb,.gltf,.stl,.bin,.png,.jpg,.jpeg,.zip', true, async (files) => {
        const id = await storeAsset(files);
        const main = files.find((f) => /\.(glb|gltf|obj|stl)$/i.test(f.name));
        add(newObject('model', { asset: id, name: main ? main.name.replace(/\.[^.]+$/, '') : 'Model' }));
      })),
    hint('Models: pick the .obj with its .mtl and textures together, or a .glb, or one .zip.'),
    el('div', { class: 'btns' }, button('Close', ctx.closeOverlay)));
  ctx.openOverlay(sheet, true);
}
function fileTile(icon, label, accept, multiple, onfiles) {
  const inp = el('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  inp.addEventListener('change', () => { if (inp.files.length) onfiles([...inp.files]); inp.value = ''; });
  return el('label', { class: 'tile' }, el('b', {}, icon), el('span', {}, label), inp);
}
async function storeAsset(files) {
  let list = files.map((f) => ({ name: f.name, blob: f }));
  const zip = files.find((f) => /\.zip$/i.test(f.name));
  if (zip) {
    const { unzipSync } = await import('fflate');
    const un = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    list = Object.entries(un).filter(([n, d]) => d.length && !n.startsWith('__MACOSX')).map(([n, d]) => ({ name: n.split('/').pop(), blob: new Blob([d]) }));
  }
  const id = 'a' + uid();
  await assetSet(id, { name: files[0].name, files: list });
  return id;
}

// ---------- Surface ----------
export function surfacePanel() {
  const p = state.project, o = selected(), w = p.world, G = p.grade, out = [];
  if (o) {
    const M = o.material, D = M.detail;
    const opts = Object.entries(SURFACES).filter(([k, s]) => !s.models || o.kind === 'model' || o.kind === 'extrude');
    const orig = M.preset === 'original';
    out.push(section(`Surface · ${o.name}`,
      tiles(opts, () => M.preset, (v) => { M.preset = v; }),
      orig ? null : color('Color', () => M.color, (v) => { M.color = v; }),
      orig ? null : slider(GLOWS.has(M.preset) ? 'Glow' : 'Gloss', () => M.gloss, (v) => { M.gloss = v; }, { min: 0, max: 1, step: 0.01 })));
    if (!orig) out.push(section('Detail',
      el('div', { class: 'chips' }, ...DETAILS.map(([k, label]) =>
        el('button', { class: 'chip2' + (D.kind === k ? ' on' : ''), onclick: () => commit(() => { D.kind = k; }) }, label))),
      D.kind === 'none' ? hint('Adds fine relief to the surface: grain, ribs, dents, tiles…') : null,
      D.kind === 'none' ? null : slider('Scale', () => D.scale, (v) => { D.scale = v; }, { min: 0.5, max: 16, step: 0.1 }),
      D.kind === 'none' ? null : slider('Strength', () => D.strength, (v) => { D.strength = v; }, { min: 0, max: 1.5, step: 0.01 })));
  } else out.push(hint('Select an object to change its surface.'));

  out.push(section('Palette',
    tiles(Object.entries(PALETTES).map(([k, v]) => [k, { label: v.label, swatch: swatchCSS(v.colors) }]),
      () => (p.look.palette ? Object.keys(PALETTES).find((k) => PALETTES[k].colors.join() === p.look.palette.join()) : null),
      (k) => applyPalette(p, PALETTES[k].colors)),
    fileButton('🖼 Palette from image…', 'image/*', false, async ([f]) => {
      try { const cols = await paletteFromImage(f); commit(() => applyPalette(p, cols)); } catch (e) { alert('Could not read that image: ' + e.message); }
    }, 'big'),
    p.look.palette ? el('div', { class: 'palrow' }, ...p.look.palette.map((c) => el('i', { style: { background: c }, title: c }))) : null,
    hint('Colors the objects, background, floor and lights in one go. Undo if you don’t like it; picking a mood resets the light colors.')));

  out.push(section('Background',
    seg(null, [['gradient', 'Gradient'], ['radial', 'Radial'], ['solid', 'Solid'], ['image', 'Image']], () => w.bg, (v) => { w.bg = v; }),
    w.bg === 'gradient' || w.bg === 'radial' ? color(w.bg === 'radial' ? 'Center' : 'Top', () => w.bgTop, (v) => { w.bgTop = v; }) : null,
    w.bg === 'image' ? null : color(w.bg === 'solid' ? 'Color' : w.bg === 'radial' ? 'Edge' : 'Bottom', () => w.bgBottom, (v) => { w.bgBottom = v; }),
    w.bg === 'image' ? fileButton(w.bgImage ? 'Replace image…' : 'Choose image…', 'image/*', false, async (files) => {
      const id = await storeAsset(files); commit(() => { w.bgImage = id; });
    }, 'big') : null,
    w.bg === 'image' && w.bgImage ? slider('Brightness', () => w.bgDim, (v) => { w.bgDim = v; }, { min: 0, max: 1.5, step: 0.01 }) : null,
    w.bg === 'image' ? hint('The image fills the frame behind everything (cropped to fit). The floor still fades into it.') : null));
  out.push(section('Floor',
    seg(null, [['none', 'None'], ['gloss', 'Gloss'], ['matte', 'Matte'], ['mirror', 'Mirror'], ['cyc', 'Cyc']], () => w.floor, (v) => { w.floor = v; }),
    w.floor === 'none' ? null : color('Floor color', () => w.floorColor, (v) => { w.floorColor = v; })));

  const setG = (k) => (v) => { G[k] = v; G.look = 'custom'; };
  out.push(section('Grade',
    el('div', { class: 'chips' }, ...Object.entries(GRADES).map(([k, g]) =>
      el('button', { class: 'chip2' + (G.look === k ? ' on' : ''), onclick: () => commit(() => { Object.assign(G, g.v, { look: k }); }) }, g.label))),
    slider('Exposure', () => G.exposure, setG('exposure'), { min: -1, max: 1, step: 0.01 }),
    slider('Contrast', () => G.contrast, setG('contrast'), { min: 0.6, max: 1.6, step: 0.01 }),
    slider('Saturation', () => G.saturation, setG('saturation'), { min: -100, max: 60, step: 1 }),
    slider('Warmth', () => G.warmth, setG('warmth'), { min: -1, max: 1, step: 0.01 }),
    slider('Vignette', () => G.vignette, setG('vignette'), { min: 0, max: 1, step: 0.01 }),
    slider('Grain', () => G.grain, setG('grain'), { min: 0, max: 1, step: 0.01 })));
  return out;
}

// ---------- Light ----------
export function lightPanel(ctx) {
  const p = state.project, L = p.look, rig = p.rig;
  const out = [
    section('Mood',
      tiles(Object.entries(MOODS), () => L.mood, (v) => {
        L.mood = v; Object.assign(p.world, MOODS[v].world);
        const c = MOODS[v].rig; p.emitters.forEach((e, i) => { if (e.place !== 'front') e.color = c[i % c.length]; });
      }),
      hint('Picking a mood also sets matching background, floor and light colors.')),
    section('Key light',
      dial('Direction', () => L.keyAngle, (v) => { L.keyAngle = v; }, { snap: () => false }),
      slider('Height', () => L.keyHeight, (v) => { L.keyHeight = v; }, { min: 10, max: 85, step: 1, unit: '°' }),
      slider('Brightness', () => L.brightness, (v) => { L.brightness = v; }, { min: 0, max: 2, step: 0.01 }),
      slider('Rim light', () => L.rim, (v) => { L.rim = v; }, { min: 0, max: 2, step: 0.01 }),
      slider('Ambient', () => L.ambient ?? 1, (v) => { L.ambient = v; }, { min: 0, max: 1.6, step: 0.01 }),
      slider('Softness', () => L.softness, (v) => { L.softness = v; }, { min: 0, max: 1, step: 0.01 }),
      toggle('Shadows', () => L.shadows !== false, (v) => { L.shadows = v; }),
      L.shadows === false ? null : slider('Shadow strength', () => L.shadow ?? 1, (v) => { L.shadow = v; }, { min: 0, max: 1, step: 0.01 })),
    section('Light setups',
      tiles(Object.entries(SETUPS), () => null, (v) => {
        const mc = (MOODS[L.mood] || MOODS.studio).rig;
        p.emitters = SETUPS[v].make(mc.length > 1 ? mc : [...mc, '#7aa8ff']);
        Object.assign(L, { brightness: 1, rim: 1, ambient: 1 }, SETUPS[v].look);
      }),
      hint('Emitters are light without a shape: a glow behind the subject for drama, a flash into the lens, light from below, or light that travels to slide gradients and shine across surfaces. A setup also sets the key light and ambient (above), then tune each emitter below.')),
    ...emitterSections(p),
    section('Air',
      slider('Haze', () => rig.haze, (v) => { rig.haze = v; }, { min: 0, max: 1, step: 0.01 }),
      slider('Snap ↔ Glow', () => rig.glow, (v) => { rig.glow = v; }, { min: 0, max: 1, step: 0.01 }),
      toggle('Flash-safe', () => rig.flashSafe, (v) => { rig.flashSafe = v; }),
      hint('Flash-safe keeps strobes and bursts to 3 flashes per second or slower.')),
  ];
  // rhythm: belongs to the cue playing now (or the whole song without cues)
  const cue = sortedCues(p).filter((c) => c.t <= state.t + 1e-3).pop() || sortedCues(p)[0];
  const R = cue ? (cue.rhythm || rig.base) : rig.base;
  const setR = (fn) => (v) => { if (cue && !cue.rhythm) cue.rhythm = { ...rig.base }; fn(cue ? cue.rhythm : rig.base, v); };
  out.push(section(cue ? `Rhythm · cue ${cue.name} (${fmtTime(cue.t)})` : 'Rhythm · whole song',
    el('div', { class: 'chips' }, ...RHYTHMS.map(([k, label]) =>
      el('button', { class: 'chip2' + (R.mode === k ? ' on' : ''), onclick: () => commit(() => setR((r, v) => { r.mode = v; })(k)) }, label))),
    hint(RHYTHM_HINT[R.mode]),
    ['hold', 'off', 'build'].includes(R.mode) ? null : seg('On', TRIGGERS, () => R.trigger, setR((r, v) => { r.trigger = v; })),
    R.mode === 'off' ? null : slider('Level', () => R.level, setR((r, v) => { r.level = v; }), { min: 0, max: 1.5, step: 0.01 }),
    cue ? hint('Each cue has its own rhythm. Move the playhead to another cue to set its rhythm.') : hint('Add cues on the Timeline to change the rhythm per section.')));
  if (p.song) out.push(section('Hit detection',
    slider('Kick', () => rig.sens.kick, (v) => { rig.sens.kick = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Snare', () => rig.sens.snare, (v) => { rig.sens.snare = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Hats', () => rig.sens.hats, (v) => { rig.sens.hats = v; }, { min: 0, max: 1, step: 0.01 }),
    hint('Higher = catches quieter hits. The ticks under the light lane show what the lights will react to.')));
  out.push(...eventSections(ctx));
  return out;
}

function emitterSections(p) {
  const out = p.emitters.map((e, i) => section(`Emitter ${i + 1}`,
    seg('Where', PLACES, () => e.place, (v) => { e.place = v; }),
    el('div', { class: 'chips' }, ...PATHS.map(([k, label]) =>
      el('button', { class: 'chip2' + (e.path === k ? ' on' : ''), onclick: () => commit(() => { e.path = k; }) }, label))),
    hint(PATH_HINT[e.path]),
    seg('Glow', EMIT_GLOWS, () => e.glow || 'soft', (v) => { e.glow = v; }),
    color('Color', () => e.color, (v) => { e.color = v; }),
    slider('Brightness', () => e.power, (v) => { e.power = v; }, { min: 0, max: 3, step: 0.01 }),
    slider('Size', () => e.size, (v) => { e.size = v; }, { min: 0.3, max: 3, step: 0.01 }),
    e.path === 'still' ? null : slider('Speed', () => e.speed, (v) => { e.speed = v; }, { min: -3, max: 3, step: 0.05 }),
    dial('Angle', () => e.angle, (v) => { e.angle = v; }, { snap: () => false }),
    el('div', { class: 'btns' },
      p.emitters.length < MAX_EMITTERS ? button('Duplicate', () => commit(() => { p.emitters.splice(i + 1, 0, { ...e, id: uid(), angle: (e.angle + 90) % 360 }); })) : null,
      button('Remove', () => commit(() => { p.emitters.splice(i, 1); }), 'danger'))));
  if (p.emitters.length < MAX_EMITTERS) out.push(el('div', { class: 'btns' }, button('＋ Add emitter', () => commit(() => {
    const c = (MOODS[p.look.mood] || MOODS.studio).rig; p.emitters.push(newEmitter({ color: c[p.emitters.length % c.length], path: 'orbit', place: 'side' }));
  }))));
  return out;
}

function eventSections(ctx) {
  const p = state.project, e = selectedEvent(), out = [];
  out.push(section('Light events',
    hint('Your own hits, flashes and fades, placed at the playhead. Drag them on the timeline; drag the right edge to lengthen.'),
    el('div', { class: 'chips' }, ...EVENT_TYPES.map(([k, label]) => el('button', { class: 'chip2', onclick: () => ctx.addEvent(k) }, '＋ ' + label))),
    p.lightEvents.length ? el('div', { class: 'layers' }, ...[...p.lightEvents].sort((a, b) => a.t - b.t).map((x) =>
      el('div', { class: 'layer' + (x.id === state.ev ? ' on' : ''), onclick: () => { ctx.selectEvent(x.id); ctx.setTime(x.t); } },
        el('i', { style: { color: x.type === 'blackout' ? '#666' : x.color } }, '■'),
        el('span', {}, `${fmtTime(x.t)}  ${EVENT_LABEL[x.type]}`), el('small', {}, POS_LABEL[x.pos])))) : null));
  if (!e) return out;
  const bpm = p.song ? p.song.bpm : 120, beat = 60 / bpm;
  out.push(section(`Event · ${EVENT_LABEL[e.type]}`,
    select('Type', EVENT_TYPES, () => e.type, (v) => { e.type = v; }),
    e.type === 'blackout' ? null : seg('Where', POSITIONS, () => e.pos, (v) => { e.pos = v; }),
    slider('Start', () => e.t, (v) => { e.t = v; }, { min: 0, max: duration(p), step: 0.01, unit: ' s' }),
    slider('Length', () => e.dur / beat, (v) => { e.dur = Math.max(0.05, v * beat); }, { min: 0.25, max: 32, step: 0.25, unit: ' beats' }),
    e.type === 'blackout' ? null : color('Color', () => e.color, (v) => { e.color = v; }),
    slider(e.type === 'blackout' ? 'Darkness' : 'Intensity', () => e.intensity, (v) => { e.intensity = v; }, { min: 0, max: e.type === 'blackout' ? 1 : 2, step: 0.01 }),
    slider('Softness', () => e.soft, (v) => { e.soft = v; }, { min: 0, max: 1, step: 0.01 }),
    e.type === 'burst' ? seg('Rate', [[1, '1/4'], [2, '1/8'], [4, '1/16']], () => e.rate, (v) => { e.rate = v; }) : null,
    e.type === 'hits' ? seg('On', TRIGGERS.slice(0, 4), () => e.trigger, (v) => { e.trigger = v; }) : null,
    el('div', { class: 'btns' }, button('Duplicate', () => ctx.duplicateEvent()), button('Delete', () => ctx.deleteEvent(), 'danger'))));
  return out;
}
const EVENT_LABEL = Object.fromEntries(EVENT_TYPES);
const POS_LABEL = { front: 'front', back: 'behind', rig: 'all' };

// ---------- Timeline ----------
export function timelinePanel(ctx) {
  return [...cueSections(ctx), ...songSections(ctx)];
}

function cueSections(ctx) {
  const p = state.project, c = selectedCue(), out = [];
  const cues = sortedCues(p);
  out.push(section('Cues',
    el('div', { class: 'btns' },
      button('◆ Add cue here', () => ctx.addCue(), 'primary'),
      button('Auto cues', () => ctx.autoCues()),
      cues.length ? button('Clear all', () => { if (confirm('Remove all cues?')) commit((q) => { q.cues = []; }); }, 'danger') : null),
    cues.length ? el('div', { class: 'layers' }, ...cues.map((q) =>
      el('div', { class: 'layer' + (q.id === state.cue ? ' on' : ''), onclick: () => { ctx.selectCue(q.id); ctx.setTime(q.t); } },
        el('i', {}, '◆'), el('span', {}, `${fmtTime(q.t)}  ${q.name}`), el('small', {}, TRANS_LABEL[q.trans])))) :
      hint('Cues are points on the song. Each one says where the camera should be; the camera glides from cue to cue. Press ◆ Add cue here (or M on the Mac), or let Auto cues find the sections of your song.'),
    seg('Snap', [['bar', 'Bar'], ['beat', 'Beat'], ['off', 'Off']], () => p.cam.snap, (v) => { p.cam.snap = v; }),
    slider('Drift', () => p.cam.drift, (v) => { p.cam.drift = v; }, { min: 0, max: 8, step: 0.1, unit: '°/s' }),
    toggle('Loop', () => p.cam.loop, (v) => { p.cam.loop = v; })));
  if (!c) return out;
  out.push(section(`Cue · ${c.name}`,
    textInput('Name', () => c.name, (v) => { c.name = v || c.name; }),
    slider('Time', () => c.t, (v) => { c.t = snapTime(p, v); }, { min: 0, max: duration(p), step: 0.01, unit: ' s' }),
    seg('Arrive by', TRANSITIONS, () => c.trans, (v) => { c.trans = v; }),
    hint({ glide: 'Glide: the camera travels smoothly from the previous cue and arrives exactly here.', cut: 'Cut: the camera holds the previous view and cuts here on the beat.', push: 'Push through: the camera dives into the previous subject and comes out in this view.' }[c.trans]),
    el('div', { class: 'btns' },
      button('🎥 Camera for this cue', () => ctx.showTab('camera'), 'primary'),
      button('◀ Prev', () => ctx.stepCue(-1)), button('Next ▶', () => ctx.stepCue(1)),
      button('Duplicate', () => ctx.duplicateCue()), button('Delete cue', () => ctx.deleteCue(), 'danger'))));
  return out;
}

// ---------- Camera ----------
// Edits the selected cue, or the cue playing at the playhead. Without cues, a shot starts one.
export function cameraPanel(ctx) {
  const p = state.project, cues = sortedCues(p), out = [];
  const c = selectedCue() || cues.filter((q) => q.t <= state.t + 1e-3).pop() || null;
  if (!c) {
    out.push(section('Camera',
      hint('The camera follows cues: points on the song that each hold a camera setup (shot, lens, move, beat FX). Pick a shot to start: it adds a cue at the playhead. Add more cues later in the song and the camera travels between them.'),
      el('div', { class: 'chips' }, ...SHOTS.map(([k, label, v]) =>
        el('button', { class: 'chip2', onclick: () => { ctx.addCue(); const q = selectedCue(); if (q) commit(() => Object.assign(q, v)); } }, label))),
      el('div', { class: 'btns' }, button('◆ Add camera cue here', () => ctx.addCue(), 'primary'))));
    return out;
  }
  const focusOpts = [['scene', 'Whole scene'], ...p.objects.filter((o) => !o.hidden).map((o) => [o.id, o.name])];
  out.push(section(null,
    el('div', { class: 'cuehead' }, el('b', {}, c.name), el('span', {}, fmtTime(c.t)), el('span', { class: 'grow' }),
      button('◀', () => ctx.stepCue(-1)), button('▶', () => ctx.stepCue(1)), button('◆+', () => ctx.addCue())),
    hint('Each cue has its own camera. ◀ ▶ step through cues, ◆+ adds a new cue at the playhead.')));
  out.push(section('Shot',
    el('div', { class: 'chips' }, ...SHOTS.map(([k, label, v]) =>
      el('button', { class: 'chip2', onclick: () => commit(() => Object.assign(c, v)) }, label))),
    hint('One tap sets up the camera for this cue. Fine-tune below.')));
  const F = c.fx;
  out.push(section('Camera',
    select('Look at', focusOpts, () => (focusOpts.some(([v]) => v === c.focus) ? c.focus : 'scene'), (v) => { c.focus = v; }),
    seg('Lens', LENS_LIST, () => c.lens, (v) => { c.lens = v; }),
    dial('Side', () => c.az, (v) => { c.az = v; }, { snap: () => !ctx.ui.freeTurn }),
    seg('Height', HEIGHTS.map(([k, label]) => [k, label]), () => nearestHeight(c.elev), (v) => { c.elev = HEIGHTS.find((h) => h[0] === v)[2]; }),
    slider('', () => c.elev, (v) => { c.elev = v; }, { min: ELEV_MIN, max: ELEV_MAX, step: 1, unit: '°' }),
    slider('Distance', () => c.dist, (v) => { c.dist = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Roll', () => c.roll, (v) => { c.roll = v; }, { min: -180, max: 180, step: 1, unit: '°' }),
    slider('Look up', () => c.tilt, (v) => { c.tilt = v; }, { min: -40, max: 40, step: 1, unit: '°' }),
    hint('Distance: 0 = macro close-up · 0.75 = subject fills the frame · 1 = more air. Roll tilts the horizon (Dutch angle). Tip: drag in the viewer to change Side and Height of this cue.')));
  out.push(section('Move',
    el('div', { class: 'chips' }, ...MOVES.map(([k, label]) =>
      el('button', { class: 'chip2' + (c.move === k ? ' on' : ''), onclick: () => commit(() => { c.move = k; }) }, label))),
    hint(MOVE_HINT[c.move] || ''),
    c.move === 'none' ? null : slider('Speed', () => c.speed, (v) => { c.speed = v; }, { min: -3, max: 3, step: 0.05 })));
  out.push(section('Beat FX',
    seg('On', TRIGGERS, () => F.on, (v) => { F.on = v; }),
    slider('Zoom punch', () => F.zoom, (v) => { F.zoom = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Roll kick', () => F.roll, (v) => { F.roll = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Shake', () => F.shake, (v) => { F.shake = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Beat cuts', () => F.cuts, (v) => { F.cuts = v; }, { min: 0, max: 1, step: 0.01 }),
    seg('Stutter', STUTTERS, () => c.stutter, (v) => { c.stutter = v; }),
    hint('Beat cuts jump to a new angle on every hit. Stutter plays this cue at a choppy frame rate, like a skate edit.')));
  return out;
}

const TRANS_LABEL = { glide: 'glide', cut: 'cut', push: 'push' };
const nearestHeight = (e) => HEIGHTS.reduce((a, b) => (Math.abs(b[2] - e) < Math.abs(a[2] - e) ? b : a))[0];

// A small drawing of one LFO's wave over two cycles.
function wavePreview(l) {
  const c = el('canvas', { class: 'wave', width: 240, height: 40 }), g = c.getContext('2d');
  g.strokeStyle = '#3d8bfd'; g.lineWidth = 2; g.beginPath();
  for (let x = 0; x <= 240; x++) {
    const y = 20 - 15 * wave({ ...l, sync: false, hz: 1 }, (x / 240) * 2, {}) * Math.min(1, Math.abs(l.depth) + 0.15) * Math.sign(l.depth || 1);
    if (x) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  return c;
}

export function lfoPanel() {
  const p = state.project, targets = lfoTargets(p), out = [];
  out.push(section('LFOs',
    hint('An LFO moves one setting up and down by itself, in time with the song: a slow camera roll, a pulsing size, a light that sweeps around, a breathing exposure.'),
    p.lfos.length < MAX_LFOS ? el('div', { class: 'btns' }, button('＋ Add LFO', () => commit(() => { p.lfos.push(newLfo()); }))) : null));
  p.lfos.forEach((l, i) => {
    const known = targets.some(([v]) => v === l.target);
    out.push(section(`LFO ${i + 1}`,
      select('Moves', known ? targets : [[l.target, '(removed)'], ...targets], () => l.target, (v) => { l.target = v; }),
      el('div', { class: 'chips' }, ...SHAPES.map(([k, label]) =>
        el('button', { class: 'chip2' + (l.shape === k ? ' on' : ''), onclick: () => commit(() => { l.shape = k; }) }, label))),
      wavePreview(l),
      seg('Timing', [[true, 'Beat sync'], [false, 'Free']], () => l.sync, (v) => { l.sync = v; }),
      l.sync ? seg('Cycle', RATES, () => l.beats, (v) => { l.beats = v; })
        : slider('Speed', () => l.hz, (v) => { l.hz = v; }, { min: 0.02, max: 8, step: 0.01, unit: ' Hz' }),
      slider('Depth', () => l.depth, (v) => { l.depth = v; }, { min: -1, max: 1, step: 0.01 }),
      slider('Phase', () => l.phase, (v) => { l.phase = v; }, { min: 0, max: 1, step: 0.01 }),
      el('div', { class: 'btns' }, button('Remove', () => commit(() => { p.lfos.splice(i, 1); }), 'danger'))));
  });
  return out;
}

function songSections(ctx) {
  const p = state.project, s = p.song, out = [];
  const songBtn = (label, cls) => fileButton(label, 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac', false, (f) => ctx.loadSong(f[0]), cls);
  if (!s) {
    out.push(section('Song', songBtn('Add song', 'primary'), hint('MP3, WAV or M4A. The video length follows the song.')));
    out.push(section('Length', slider('Length', () => p.length, (v) => { p.length = v; }, { min: 4, max: 180, step: 1, unit: ' s' })));
  } else {
    out.push(section('Song',
      row('File', el('span', { class: 'val' }, s.name)),
      row('Length', el('span', { class: 'val' }, fmtTime(s.duration))),
      audio.buffer ? null : hint('Song file is missing on this device. Add it again.'),
      el('div', { class: 'btns' }, songBtn('Replace'), button('Remove', () => ctx.removeSong(), 'danger'))));
    out.push(section('Tempo',
      slider('BPM', () => s.bpm, (v) => { s.bpm = v; }, { min: 60, max: 200, step: 0.1 }),
      slider('First beat', () => s.offset, (v) => { s.offset = v; }, { min: 0, max: Math.min(4, 240 / s.bpm), step: 0.001, unit: ' s' }),
      el('div', { class: 'btns' },
        button('Detect', () => { const r = detectTempo(); if (r) commit(() => Object.assign(s, r)); }),
        button('×2', () => commit(() => { s.bpm = Math.min(240, s.bpm * 2); })),
        button('÷2', () => commit(() => { s.bpm = Math.max(40, s.bpm / 2); }))),
      hint('The bar grid on the timeline should line up with the kicks. If it runs at half or double speed, use ×2 or ÷2.')));
  }
  return out;
}

// ---------- Export ----------
const EXPORT_PRESETS = {
  reel: { label: '📱 Reel / TikTok', v: { aspect: '9:16', res: 1080, fps: 30, mode: 'fast' } },
  youtube: { label: '▶ YouTube', v: { aspect: '16:9', res: 1080, fps: 30, mode: 'fast' } },
  post: { label: '◻ Square post', v: { aspect: '1:1', res: 1080, fps: 30, mode: 'fast' } },
  portrait: { label: '▯ 4:5 post', v: { aspect: '4:5', res: 1080, fps: 30, mode: 'fast' } },
  draft: { label: '⚡ Quick draft', v: { res: 360, fps: 24, mode: 'fast' } },
  final: { label: '✨ Final', v: { res: 1080, fps: 30, mode: 'hyper' } },
};

export function exportPanel(ctx) {
  const p = state.project, e = p.export;
  const rg = exportRange(p);
  const info = el('div', { class: 'hint' }, `${fmtTime(rg.from)}–${fmtTime(rg.to)} · ${e.res}p · ${e.fps} fps`);
  const cues = sortedCues(p);
  const rangeOpts = [['all', 'Whole song'], ...cues.map((c, i) => [c.id, `${c.name} → ${i + 1 < cues.length ? cues[i + 1].name : 'end'} (${fmtTime(c.t)})`])];
  const isP = (k) => Object.entries(EXPORT_PRESETS[k].v).every(([a, b]) => (a === 'aspect' ? p.aspect : e[a]) === b);
  return [
    section('Presets',
      el('div', { class: 'chips' }, ...Object.entries(EXPORT_PRESETS).map(([k, x]) =>
        el('button', { class: 'chip2' + (isP(k) ? ' on' : ''), onclick: () => commit(() => { for (const [a, b] of Object.entries(x.v)) { if (a === 'aspect') p.aspect = b; else e[a] = b; } }) }, x.label)))),
    section('Render mode',
      seg(null, [['fast', '⚡ Fast'], ['hyper', '✨ Hyperreal']], () => e.mode, (v) => { e.mode = v; }),
      hint(e.mode === 'fast'
        ? 'Fast renders in about real time. Same cues, lights and timing as Hyperreal.'
        : 'Hyperreal adds soft shadows, contact shading and supersampling. Takes much longer.'),
      e.mode === 'hyper' ? toggle('Motion blur', () => e.blur, (v) => { e.blur = v; }) : null,
      e.mode === 'hyper' && e.blur ? hint('Blends 4 moments inside each frame, like a film camera. About 4× longer.') : null,
      button('Peek Hyperreal (this frame)', () => ctx.peek())),
    section('Output',
      seg('Resolution', RESOLUTIONS.map((r) => [r, r + 'p']), () => e.res, (v) => { e.res = v; }),
      seg('Frame rate', FPS.map((f) => [f, String(f)]), () => e.fps, (v) => { e.fps = v; }),
      seg('Aspect', Object.keys(ASPECTS).map((a) => [a, a]), () => p.aspect, (v) => { p.aspect = v; }),
      cues.length ? select('Range', rangeOpts, () => (rangeOpts.some(([v]) => v === e.range) ? e.range : 'all'), (v) => { e.range = v; }) : null,
      p.song ? toggle('Include song', () => e.audio, (v) => { e.audio = v; }) : null),
    section(null, info,
      el('div', { class: 'btns' },
        button('Estimate time', async () => { info.textContent = 'Measuring…'; const r = await ctx.estimate(); info.textContent = `${r.w}×${r.h} · ${r.frames} frames · about ${fmtDur(r.seconds)}`; }),
        button('Save still', () => ctx.renderStill()),
        button('Render video', () => ctx.renderVideo(), 'primary'))),
  ];
}

export const PANELS = { scene: scenePanel, surface: surfacePanel, light: lightPanel, camera: cameraPanel, lfo: lfoPanel, timeline: timelinePanel, export: exportPanel };
