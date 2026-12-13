// The six tabs. Each render function rebuilds its panel from project state.
import { el, slider, select, seg, color, toggle, button, card, h3, hint, row, fileButton } from './controls.js';
import { state, commit, newObject, newLight, newShot, uid, MATERIAL_PRESETS, SHAPES, LIGHT_SETUPS, ENV_PRESETS, presetValues } from '../core/state.js';
import { ARRAY_TYPES, ARRAY_PARAMS, SHAPE_PARAMS, OBJECT_PARAMS, MATERIAL_PARAMS, LIGHT_PARAMS, WORLD_PARAMS, SHOT_COMMON, SHOT_TYPES } from '../core/params.js';
import { IN_TYPES, OUT_TYPES, LOOP_TYPES, LOOP_PARAMS } from '../scene/motion.js';
import { STROBES, LIGHT_TYPES } from '../scene/lights.js';
import { EASE_OPTIONS } from '../core/ease.js';
import { audio, loadSong, clearSong, FEATURE_RATE, detectTempo, addStem, clearStems, setMidi } from '../core/audio.js';
import { parseMidi } from '../core/midi.js';
import { assetSet, assetDel } from '../core/store.js';
import { RESOLUTIONS, FPS, plan } from '../export/exporter.js';
import { QUALITY } from '../scene/stage.js';
import { unzipSync } from 'fflate';
import { FX_PARAMS, FX_PRESETS, MIRRORS } from '../scene/fx.js';
import { FONTS } from '../scene/extrude.js';
import { defaults } from '../core/params.js';

const P = () => state.project;
const selObj = () => P().objects.find((o) => o.id === state.sel) || null;
const MODEL_RE = /\.(glb|gltf|obj|stl)$/i, IMG_RE = /\.(png|jpe?g|webp)$/i;

function objectChips(ctx) {
  const box = el('div', { class: 'chips' });
  for (const o of P().objects) {
    box.append(el('button', { class: 'chip' + (o.id === state.sel ? ' on' : ''), onclick: () => ctx.select(o.id) }, o.name));
  }
  if (!P().objects.length) box.append(el('span', { class: 'hint' }, 'No objects yet.'));
  return box;
}

// ---------------- OBJECTS ----------------
async function importFiles(ctx, files) {
  let list = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const z = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const name in z) if (!name.endsWith('/') && !name.startsWith('__MACOSX')) list.push(new File([z[name]], name.split('/').pop()));
    } else list.push(f);
  }
  const model = list.find((f) => MODEL_RE.test(f.name));
  if (model) {
    const id = uid('a');
    await assetSet(id, { name: model.name, files: list.map((f) => ({ name: f.name, blob: f })) });
    const o = newObject('model', { asset: id, name: model.name.replace(/\.[^.]+$/, '') });
    P().objects.push(o); state.sel = o.id; commit(); ctx.reload();
    return;
  }
  for (const img of list.filter((f) => IMG_RE.test(f.name))) {
    const id = uid('a');
    await assetSet(id, { name: img.name, files: [{ name: img.name, blob: img }] });
    const o = newObject('primitive', { shape: 'plane', name: img.name.replace(/\.[^.]+$/, '') });
    o.material = { ...o.material, preset: 'matte', color: '#ffffff', tex: id };
    o.mode = 'floating'; o.tilt = 3; o.spin = 0; o.bob = 0.15;
    P().objects.push(o); state.sel = o.id;
  }
  commit(); ctx.reload();
}

function floorPad(ctx, o) {
  const c = el('canvas', { class: 'pad', width: 560, height: 560 });
  const g = c.getContext('2d');
  const S = 560, R = 5, toPx = (v) => S / 2 + (v / R) * (S / 2 - 30);
  const draw = () => {
    g.clearRect(0, 0, S, S);
    g.strokeStyle = '#2a2a38'; g.lineWidth = 2;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 30, 0, Math.PI * 2); g.stroke();
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(toPx(i), 30); g.lineTo(toPx(i), S - 30); g.moveTo(30, toPx(i)); g.lineTo(S - 30, toPx(i)); g.globalAlpha = 0.35; g.stroke(); g.globalAlpha = 1; }
    g.fillStyle = '#8d8ba3'; g.font = '22px sans-serif'; g.textAlign = 'center';
    g.fillText('back', S / 2, 22); g.fillText('front (camera side)', S / 2, S - 6);
    for (const p of P().objects) {
      const x = toPx(p.x), y = toPx(-p.z), me = p.id === o.id;
      g.fillStyle = me ? '#ff3d9a' : '#55546a';
      g.beginPath(); g.arc(x, y, me ? 18 : 12, 0, Math.PI * 2); g.fill();
    }
  };
  const setFrom = (ev) => {
    const r = c.getBoundingClientRect();
    let x = ((ev.clientX - r.left) / r.width - 0.5) * 2 * R * (S / (S - 60));
    let z = -((ev.clientY - r.top) / r.height - 0.5) * 2 * R * (S / (S - 60));
    const d = Math.hypot(x, z); if (d > R) { x *= R / d; z *= R / d; }
    o.x = Math.round(x * 100) / 100; o.z = Math.round(z * 100) / 100; draw();
  };
  let drag = false;
  c.addEventListener('pointerdown', (e) => { drag = true; c.setPointerCapture(e.pointerId); setFrom(e); });
  c.addEventListener('pointermove', (e) => { if (drag) setFrom(e); });
  c.addEventListener('pointerup', () => { if (drag) { drag = false; commit(); } });
  draw();
  return c;
}

export function objectsPanel(ctx) {
  const p = P(), o = selObj(), out = [];
  out.push(h3('Objects'), objectChips(ctx));
  let shape = 'sphere';
  out.push(card(
    select('Shape', shape, Object.entries(SHAPES), (v) => (shape = v)),
    el('div', { class: 'btns' },
      button('+ Add shape', () => { const n = newObject('primitive', { shape, name: SHAPES[shape] }); n.x = (Math.random() - 0.5) * 3; n.z = (Math.random() - 0.5) * 2; p.objects.push(n); state.sel = n.id; commit(); ctx.reload(); }, 'primary'),
      fileButton('Import model / image', '.obj,.mtl,.glb,.gltf,.stl,.zip,.png,.jpg,.jpeg,.webp,image/*,model/*', true, (f) => importFiles(ctx, f).catch((e) => ctx.toast(e.message)))),
    el('div', { class: 'btns' },
      button('+ 3D text', () => {
        const n = newObject('text', { name: 'Text', text: 'NADRISK', font: 'anton', depth: 0.25, spacing: 0.04, stagger: 0.06 });
        n.material = { ...n.material, preset: 'plastic', ...presetValues(MATERIAL_PRESETS.plastic), color: '#f4f4f8' };
        n.motion.in = { type: 'drop', dur: 0.9, ease: 'bounce' };
        p.objects.push(n); state.sel = n.id; commit(); ctx.reload();
      }),
      fileButton('Extrude PNG / SVG', 'image/png,image/svg+xml,.png,.svg', true, async (files) => {
        for (const f of files) {
          const id = uid('a'); await assetSet(id, { name: f.name, files: [{ name: f.name, blob: f }] });
          const n = newObject('extrude', { asset: id, name: f.name.replace(/\.[^.]+$/, ''), depth: 0.15 });
          n.material = { ...n.material, preset: 'plastic', color: '#ffffff', tex: id };
          n.mode = 'floating'; n.height = 0.4; n.spin = 25; n.tilt = 4;
          p.objects.push(n); state.sel = n.id;
        }
        commit(); ctx.reload();
      })),
    hint('Models: GLB is easiest. For OBJ, select the .obj, .mtl and texture files together (or a .zip). Plain images become standing cards; "Extrude" turns a transparent PNG or SVG (logo, artwork) into a 3D shape.'),
  ));
  if (!o) { out.push(el('div', { class: 'empty' }, 'Tap an object in the view or a chip above to edit it.')); return out; }
  const nameIn = el('input', { type: 'text', value: o.name });
  nameIn.addEventListener('change', () => { o.name = nameIn.value || 'Object'; commit(); ctx.refreshPanel(); });
  if (o.kind === 'text') {
    const ta = el('textarea', { rows: 2, style: 'width:100%;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px' });
    ta.value = o.text;
    ta.addEventListener('change', () => { o.text = ta.value.slice(0, 200) || ' '; commit(); ctx.sync(); });
    out.push(h3('Text'), card(ta, hint('New line = new line of text. Applies when you tap outside the box.'),
      select('Font', o.font, [...Object.entries(FONTS).map(([k, v]) => [k, v.label]), ...(o.fontAsset ? [['custom', 'My font']] : [])], (v) => { o.font = v; commit(); ctx.sync(); }),
      fileButton('Upload a font (TTF / OTF / WOFF)', '.ttf,.otf,.woff,font/*', false, async ([f]) => {
        const id = uid('a'); await assetSet(id, { name: f.name, files: [{ name: f.name, blob: f }] });
        o.fontAsset = id; o.font = 'custom'; commit(); ctx.sync(); ctx.refreshPanel();
      }),
      slider(o, 'depth', SHAPE_PARAMS, { onChange: () => ctx.sync() }), slider(o, 'spacing', SHAPE_PARAMS, { onChange: () => ctx.sync() }),
      slider(o, 'stagger', SHAPE_PARAMS), hint('Letter delay makes In / Loop / Out animations ripple through the letters one by one.')));
  }
  if (o.kind === 'extrude') out.push(h3('Extruded image'), card(slider(o, 'depth', SHAPE_PARAMS, { onChange: () => ctx.sync() }),
    hint('The front shows your image; the sides take the colors of its edges. Material color tints it.')));
  out.push(h3('Placement'), card(
    row('Name', nameIn),
    seg('Mode', o.mode, [['grounded', 'On the floor'], ['floating', 'Floating']], (v) => { o.mode = v; commit(); ctx.refreshPanel(); }),
    hint(o.mode === 'grounded' ? 'Nailed to the floor: it always sits exactly on it.' : 'Floats above the floor and can never dip below it.'),
    floorPad(ctx, o),
    slider(o, 'turn', OBJECT_PARAMS), slider(o, 'size', OBJECT_PARAMS),
    ...(o.mode === 'floating' ? ['height', 'bob', 'bobRate', 'tilt', 'spin'].map((k) => slider(o, k, OBJECT_PARAMS)) : []),
  ));
  o.array = o.array || { type: 'none', seed: 1, count: 12, spacing: 1.3, randTurn: 0, randSize: 0, delay: 0.05, mods: {} };
  const A = o.array;
  out.push(h3('Copies'), card(
    select('Arrange', A.type, ARRAY_TYPES, (v) => { A.type = v; commit(); ctx.refreshPanel(); }),
    ...(A.type !== 'none' ? [
      slider(A, 'count', ARRAY_PARAMS), slider(A, 'spacing', ARRAY_PARAMS), slider(A, 'randTurn', ARRAY_PARAMS), slider(A, 'randSize', ARRAY_PARAMS),
      slider(A, 'delay', ARRAY_PARAMS), hint('Delay makes the In / Loop / Out animations ripple through the copies.'),
      el('div', { class: 'btns' }, button('Shuffle randomness', () => { A.seed = (A.seed || 1) + 1; commit(); })),
      A.type === 'cloud' && o.mode !== 'floating' ? hint('Tip: switch the object to Floating for a 3D cloud.') : null,
    ] : [hint('Make many copies of this object at once: lines, grids, rings, spirals, scatters. Copies are cheap — hundreds run fine on iPhone.')]),
  ));
  out.push(el('div', { class: 'btns' },
    button('Duplicate', () => { const c = structuredClone(o); c.id = uid('o'); c.name = o.name + ' copy'; c.x = Math.min(5, o.x + 1); p.objects.push(c); state.sel = c.id; commit(); ctx.reload(); }),
    button('Delete', () => { p.objects = p.objects.filter((x) => x !== o); if (o.asset && !p.objects.some((x) => x.asset === o.asset)) assetDel(o.asset); state.sel = null; commit(); ctx.reload(); }, 'danger'),
  ));
  return out;
}

// ---------------- LOOK ----------------
export function lookPanel(ctx) {
  const p = P(), o = selObj(), w = p.world, out = [];
  out.push(h3('Object material'), objectChips(ctx));
  if (o) {
    const m = o.material;
    const presets = Object.entries(MATERIAL_PRESETS).filter(([k]) => k !== 'original' || o.kind === 'model').map(([k, v]) => [k, v.label]);
    out.push(card(
      select('Material', m.preset, presets, (v) => { Object.assign(m, { glow: 0 }, presetValues(MATERIAL_PRESETS[v])); m.preset = v; commit(); ctx.sync(); ctx.refreshPanel(); }),
      ...(m.preset === 'original' ? [hint('Uses the colors and textures from the file.')] : [
        color(m, 'color', 'Color', () => ctx.sync()), slider(m, 'rough', MATERIAL_PARAMS), slider(m, 'glow', MATERIAL_PARAMS),
        el('div', { class: 'btns' },
          fileButton(m.tex ? 'Replace texture' : 'Add texture image', 'image/*', false, async ([f]) => { const id = uid('a'); await assetSet(id, { name: f.name, files: [{ name: f.name, blob: f }] }); m.tex = id; commit(); ctx.sync(); ctx.refreshPanel(); }),
          m.tex ? button('Remove texture', () => { m.tex = null; commit(); ctx.sync(); ctx.refreshPanel(); }) : null),
      ]),
    ));
  }

  out.push(h3('Lights'));
  out.push(card(
    select('Light setup', '', [['', 'Choose a setup…'], ...Object.entries(LIGHT_SETUPS).map(([k, v]) => [k, v.label])], (v) => {
      if (!v) return; const s = LIGHT_SETUPS[v];
      p.lights = s.lights.map((l) => newLight(l)); w.env = s.env; commit(); ctx.sync(); ctx.refreshPanel();
    }),
    hint('Lights always aim at the scene and stay above the floor. Up to 2 can cast shadows.'),
  ));
  p.lights.forEach((l, i) => {
    out.push(card(
      el('div', { class: 'shot' }, el('b', { class: 'grow' }, `Light ${i + 1}`),
        button('Remove', () => { p.lights = p.lights.filter((x) => x !== l); commit(); ctx.sync(); ctx.refreshPanel(); }, 'small danger')),
      select('Type', l.type, LIGHT_TYPES, (v) => { l.type = v; commit(); ctx.sync(); }),
      slider(l, 'angle', LIGHT_PARAMS), slider(l, 'elev', LIGHT_PARAMS), slider(l, 'dist', LIGHT_PARAMS),
      slider(l, 'power', LIGHT_PARAMS), color(l, 'color', 'Color'), slider(l, 'soft', LIGHT_PARAMS),
      toggle('Shadows', l.shadows, (v) => { l.shadows = v; commit(); ctx.sync(); }),
      toggle('Show fixture', l.fixture, (v) => { l.fixture = v; commit(); ctx.sync(); }),
      select('Strobe', l.strobe, STROBES, (v) => { l.strobe = v; commit(); ctx.refreshPanel(); }),
      l.strobe !== 'off' && l.strobe !== 'kick' ? slider(l, 'strobeDuty', LIGHT_PARAMS) : null,
    ));
  });
  if (p.lights.length < 6) out.push(el('div', { class: 'btns' }, button('+ Add light', () => { p.lights.push(newLight({ angle: Math.round(Math.random() * 360), shadows: false })); commit(); ctx.sync(); ctx.refreshPanel(); })));
  if (p.lights.length > 4) out.push(hint('More than 4 lights can slow the preview on iPhone.'));

  out.push(h3('World'));
  out.push(card(
    select('Environment', w.env, Object.entries(ENV_PRESETS), (v) => { w.env = v; commit(); ctx.sync(); }),
    hint('The environment is what shiny materials reflect.'),
    select('Background', w.bg, [['gradient', 'Gradient'], ['solid', 'Solid color'], ['env', 'Show environment'], ['transparent', 'Transparent (stills)']], (v) => { w.bg = v; commit(); ctx.sync(); ctx.refreshPanel(); }),
    ...(w.bg === 'gradient' ? [color(w, 'bgTop', 'Top color', () => ctx.sync())] : []),
    ...(w.bg === 'gradient' || w.bg === 'solid' ? [color(w, 'bgBottom', w.bg === 'solid' ? 'Color' : 'Bottom color', () => ctx.sync())] : []),
    select('Floor', w.floor, [['glossy', 'Glossy'], ['matte', 'Matte'], ['mirror', 'Mirror'], ['cyc', 'Studio curve (no edges)'], ['shadow', 'Shadows only (for compositing)'], ['none', 'None (void)']], (v) => { w.floor = v; commit(); ctx.sync(); ctx.refreshPanel(); }),
    ...(['glossy', 'matte', 'mirror', 'cyc'].includes(w.floor) ? [color(w, 'floorColor', 'Floor color', () => ctx.sync())] : []),
    ...['fog', 'envStrength', 'exposure', 'contrast', 'bloom', 'glowFx', 'vignette'].map((k) => slider(w, k, WORLD_PARAMS)),
  ));
  return out;
}

// ---------------- MOTION ----------------
export function motionPanel(ctx) {
  const p = P(), o = selObj(), out = [];
  out.push(h3('Animate object'), objectChips(ctx));
  if (!o) { out.push(el('div', { class: 'empty' }, 'Pick an object to give it In / Loop / Out animations.')); return out; }
  const m = o.motion;
  const TIME = { start: { label: 'Appears at', min: 0, max: p.duration, step: 0.1, def: 0, unit: 's' }, end: { label: 'Leaves at (0 = end)', min: 0, max: p.duration, step: 0.1, def: 0, unit: 's' } };
  const DUR = { dur: { label: 'Length', min: 0.1, max: 4, step: 0.05, def: 0.8, unit: 's' } };
  out.push(card(slider(m, 'start', TIME), slider(m, 'end', TIME)));
  out.push(h3('In'), card(
    select('Animation', m.in.type, IN_TYPES, (v) => { m.in.type = v; commit(); ctx.refreshPanel(); }),
    ...(m.in.type !== 'none' ? [slider(m.in, 'dur', DUR), select('Easing', m.in.ease, EASE_OPTIONS, (v) => { m.in.ease = v; commit(); })] : []),
  ));
  out.push(h3('Loop'), card(
    select('Animation', m.loop.type, LOOP_TYPES, (v) => { m.loop.type = v; commit(); ctx.refreshPanel(); }),
    ...(m.loop.type !== 'none' ? [slider(m.loop, 'amount', LOOP_PARAMS),
      select('Speed', m.loop.rate, [[0.25, '1/16 note'], [0.5, '1/8 note'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']], (v) => { m.loop.rate = parseFloat(v); commit(); })] : []),
    hint('Speeds follow the song tempo (Audio tab).'),
  ));
  out.push(h3('Out'), card(
    select('Animation', m.out.type, OUT_TYPES, (v) => { m.out.type = v; commit(); ctx.refreshPanel(); }),
    ...(m.out.type !== 'none' ? [slider(m.out, 'dur', DUR), select('Easing', m.out.ease, EASE_OPTIONS, (v) => { m.out.ease = v; commit(); })] : []),
  ));
  out.push(el('div', { class: 'btns' }, button('▶ Preview from start', () => ctx.playFrom(m.start || 0))));
  return out;
}

// ---------------- CAMERA ----------------
export function cameraPanel(ctx) {
  const p = P(), out = [];
  out.push(h3('Switching'), card(
    seg('Mode', p.camMode, [['sequence', 'By shot length'], ['beat', 'Cut on the beat']], (v) => { p.camMode = v; commit(); ctx.refreshPanel(); }),
    ...(p.camMode === 'beat' ? [
      select('Cut every', p.cutEvery, [[1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']], (v) => { p.cutEvery = parseFloat(v); commit(); }),
      seg('Order', p.cutOrder, [['order', 'In order'], ['random', 'Shuffle']], (v) => { p.cutOrder = v; commit(); }),
      hint('Cuts follow the tempo from the Audio tab. Shot lengths are ignored in this mode.'),
    ] : []),
  ));
  out.push(h3('Shot list'), hint('Cameras are locked: they always frame the scene and stay above the floor.'));
  let acc = 0;
  p.shots.forEach((s, i) => {
    const T = SHOT_TYPES[s.type]; const start = acc; acc += s.dur;
    const kids = [
      el('div', { class: 'shot' }, el('b', { class: 'grow' }, `${i + 1}. ${T.label}`), el('span', { class: 'hint' }, `${start.toFixed(1)}s`),
        button('↑', () => { if (i > 0) { [p.shots[i - 1], p.shots[i]] = [p.shots[i], p.shots[i - 1]]; commit(); ctx.refreshPanel(); } }, 'small'),
        button('↓', () => { if (i < p.shots.length - 1) { [p.shots[i + 1], p.shots[i]] = [p.shots[i], p.shots[i + 1]]; commit(); ctx.refreshPanel(); } }, 'small'),
        button('▶', () => ctx.playFrom(start), 'small'),
        p.shots.length > 1 ? button('✕', () => { p.shots.splice(i, 1); commit(); ctx.refreshPanel(); }, 'small danger') : null),
      select('Move', s.type, Object.entries(SHOT_TYPES).map(([k, v]) => [k, v.label]), (v) => {
        Object.assign(s, Object.fromEntries(Object.entries(SHOT_TYPES[v].params).map(([k, d]) => [k, d.def]))); s.type = v; commit(); ctx.refreshPanel();
      }),
      hint(T.desc),
    ];
    if (s.type === 'focus') kids.push(select('Focus on', s.target || '', [['', 'Pick an object…'], ...p.objects.map((o) => [o.id, o.name])], (v) => { s.target = v || null; commit(); }));
    if (p.camMode !== 'beat') kids.push(slider(s, 'dur', SHOT_COMMON));
    kids.push(seg('Lens', s.lens, [['wide', 'Wide'], ['normal', 'Normal'], ['tele', 'Tele']], (v) => { s.lens = v; commit(); }));
    for (const k in T.params) {
      const d = T.params[k];
      if (d.type === 'select') kids.push(select(d.label, s[k], d.options, (v) => { s[k] = v; commit(); }));
      else kids.push(slider(s, k, T.params));
    }
    if (['orbit', 'worm', 'bird', 'slide'].includes(s.type)) kids.push(slider(s, 'frame', SHOT_COMMON));
    kids.push(slider(s, 'shake', SHOT_COMMON));
    kids.push(slider(s, 'punch', SHOT_COMMON));
    kids.push(select('Easing', s.ease, EASE_OPTIONS, (v) => { s.ease = v; commit(); }));
    out.push(card(...kids));
  });
  out.push(h3('Add a shot'));
  out.push(el('div', { class: 'btns' }, ...Object.entries(SHOT_TYPES).map(([k, v]) => button('+ ' + v.label, () => {
    const s = newShot(k); if (k === 'focus') s.target = state.sel || (p.objects[0] && p.objects[0].id) || null;
    p.shots.push(s); commit(); ctx.refreshPanel();
  }))));
  const total = p.shots.reduce((a, s) => a + s.dur, 0);
  out.push(hint(`Shots total ${total.toFixed(1)}s, project is ${p.duration.toFixed(1)}s. The last shot keeps running until the end.`));
  return out;
}

// ---------------- AUDIO ----------------
function featureView(ctx) {
  const c = el('canvas', { class: 'feat', width: 800, height: 140 });
  const f = audio.features;
  const g = c.getContext('2d');
  if (!f) { g.fillStyle = '#8d8ba3'; g.font = '24px sans-serif'; g.fillText('Load a song to see its kick and bass.', 20, 80); return c; }
  const n = f.bass.length, W = 800, H = 140;
  const drawCurve = (arr, col, alpha) => { g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x < W; x++) { const v = arr[Math.floor((x / W) * n)]; x ? g.lineTo(x, H - v * (H - 6)) : g.moveTo(x, H - v * (H - 6)); } g.stroke(); };
  drawCurve(f.bass, '#2de2e6', 0.7); drawCurve(f.kick, '#ff3d9a', 0.9);
  g.globalAlpha = 1;
  c.addEventListener('click', (e) => { const r = c.getBoundingClientRect(); ctx.setTime(((e.clientX - r.left) / r.width) * (n / FEATURE_RATE)); });
  return c;
}

export function audioPanel(ctx) {
  const p = P(), a = p.audio, out = [];
  out.push(h3('Song'));
  out.push(card(
    el('div', { class: 'row' }, el('b', {}, audio.name || 'No song loaded')),
    featureView(ctx),
    hint('Cyan = bass level, pink = kick hits. Tap to jump there.'),
    el('div', { class: 'btns' },
      fileButton(audio.buffer ? 'Replace song' : 'Load song', 'audio/*,.mp3,.wav,.m4a,.aac,.flac', false, async ([f]) => {
        ctx.toast('Analyzing song…');
        try {
          const dur = await loadSong(f, f.name);
          await assetSet('song', { name: f.name, files: [{ name: f.name, blob: f }] });
          a.songAsset = 'song'; a.songName = f.name; p.duration = Math.round(dur * 10) / 10; p.export.to = 0;
          const tm = detectTempo(); if (tm) { a.bpm = tm.bpm; a.offset = tm.offset; audio.bpm = tm.bpm; audio.offset = tm.offset; }
          commit(); ctx.toast(tm ? `Song ready · ${tm.bpm} BPM` : 'Song ready'); ctx.refreshPanel(); ctx.updateTransport();
        } catch (e) { ctx.toast('Could not read that audio file'); }
      }, 'primary'),
      audio.buffer ? button('Remove', async () => { clearSong(); a.songAsset = null; a.songName = ''; await assetDel('song'); commit(); ctx.refreshPanel(); }, 'danger') : null),
  ));
  const bpm = el('input', { type: 'number', min: 40, max: 240, step: 0.1, value: a.bpm });
  const setBpm = (v) => { a.bpm = Math.min(240, Math.max(40, Math.round(v * 10) / 10)); bpm.value = a.bpm; audio.bpm = a.bpm; commit(); };
  bpm.addEventListener('change', () => setBpm(parseFloat(bpm.value) || 120));
  let taps = [];
  const tap = button('Tap', () => {
    const now = performance.now(); taps = taps.filter((x) => now - x < 2500); taps.push(now);
    if (taps.length >= 3) setBpm(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
  });
  const DURS = { duration: { label: 'Project length', min: 1, max: 600, step: 0.5, def: 10, unit: 's' } };
  const OFF = { offset: { label: 'First beat at', min: 0, max: 2, step: 0.005, def: 0, unit: 's' } };
  out.push(h3('Tempo & length'), card(row('BPM', bpm, tap),
    el('div', { class: 'btns' },
      audio.features ? button('Detect from song', () => { const tm = detectTempo(); if (tm) { a.offset = tm.offset; audio.offset = tm.offset; setBpm(tm.bpm); ctx.refreshPanel(); ctx.toast(tm.bpm + ' BPM'); } }) : null,
      button('×2', () => { setBpm(a.bpm * 2); }, 'small'), button('÷2', () => { setBpm(a.bpm / 2); }, 'small')),
    hint('Detected automatically when you load a song. If it is half or double your real tempo, use ×2 / ÷2. Or tap along with the beat.'),
    slider(a, 'offset', OFF, { onInput: () => { audio.offset = a.offset; } }),
    hint('Shifts the beat grid so strobes, LFOs and camera cuts land exactly on the kick.'),
    slider(p, 'duration', DURS, { onChange: () => ctx.updateTransport() })));
  const RATES = [[0.25, '1/16'], [0.5, '1/8'], [1, '1 beat'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']];
  const SHAPES_L = [['sine', 'Smooth (sine)'], ['tri', 'Triangle'], ['saw', 'Ramp (saw)'], ['square', 'On / off'], ['random', 'Random steps']];
  for (const k of ['lfo1', 'lfo2']) {
    out.push(h3(k === 'lfo1' ? 'LFO 1' : 'LFO 2'), card(
      select('Cycle', a[k].rate, RATES, (v) => { a[k].rate = parseFloat(v); commit(); }),
      select('Shape', a[k].shape, SHAPES_L, (v) => { a[k].shape = v; commit(); }),
    ));
  }
  // Stems
  out.push(h3('Stems'), card(
    ...(a.stems || []).map((st, i) => el('div', { class: 'shot' }, el('span', { class: 'grow' }, `${i + 1}. ${st.name}`),
      button('✕', async () => { a.stems.splice(i, 1); await assetDel(st.asset); await ctx.reloadStems(); commit(); ctx.refreshPanel(); }, 'small danger'))),
    hint('Add separate drums / bass / synth files (same length as the song). Each one becomes its own "level" and "hits" source for the ∿ buttons. Playback still uses the full song.'),
    (a.stems || []).length < 6 ? fileButton('+ Add stem', 'audio/*,.mp3,.wav,.m4a,.aac,.flac', true, async (files) => {
      ctx.toast('Analyzing stem…');
      for (const f of files) {
        const id = uid('a'); await assetSet(id, { name: f.name, files: [{ name: f.name, blob: f }] });
        a.stems = a.stems || []; a.stems.push({ asset: id, name: f.name.replace(/\.[^.]+$/, '') });
      }
      try { await ctx.reloadStems(); ctx.toast('Stems ready'); } catch { ctx.toast('Could not read a stem file'); }
      commit(); ctx.refreshPanel();
    }) : null,
  ));
  // MIDI
  const MOFF = { midiOffset: { label: 'MIDI starts at', min: -10, max: 30, step: 0.01, def: 0, unit: 's' } };
  out.push(h3('MIDI'), card(
    el('div', { class: 'row' }, el('b', {}, a.midiName || 'No MIDI file')),
    hint('Export the MIDI of your drop / drums from your DAW. Each note becomes a hit you can connect to anything.'),
    el('div', { class: 'btns' },
      fileButton(a.midiAsset ? 'Replace MIDI' : 'Load MIDI file', '.mid,.midi,audio/midi', false, async ([f]) => {
        try {
          const m = parseMidi(await f.arrayBuffer());
          await assetSet('midi', { name: f.name, files: [{ name: f.name, blob: f }] });
          a.midiAsset = 'midi'; a.midiName = `${f.name} (${m.notes.length} notes)`; setMidi(m); commit(); ctx.refreshPanel();
        } catch (e) { ctx.toast(e.message || 'Could not read MIDI'); }
      }),
      a.midiAsset ? button('Remove', async () => { a.midiAsset = null; a.midiName = ''; setMidi(null); await assetDel('midi'); commit(); ctx.refreshPanel(); }, 'danger') : null),
    a.midiAsset ? slider(a, 'midiOffset', MOFF, { onInput: () => { audio.midiOffset = a.midiOffset; } }) : null,
  ));
  // Connections list
  const conns = [];
  const scan = (holder, where) => { for (const key in holder.mods || {}) conns.push({ holder, key, where, m: holder.mods[key] }); };
  scan(p.world, 'World');
  p.objects.forEach((o) => { scan(o, o.name); scan(o.material, o.name + ' material'); scan(o.motion.loop, o.name + ' loop'); });
  p.lights.forEach((l, i) => scan(l, 'Light ' + (i + 1)));
  p.shots.forEach((s, i) => scan(s, 'Shot ' + (i + 1)));
  out.push(h3('Audio connections'));
  out.push(card(...(conns.length ? conns.map((c) => el('div', { class: 'shot' },
    el('span', { class: 'grow' }, `${c.where} · ${c.key} ← ${c.m.src} (${Math.round(c.m.amt * 100)}%)`),
    button('✕', () => { delete c.holder.mods[c.key]; commit(); ctx.refreshPanel(); }, 'small danger'))) : [hint('Tap the ∿ button next to any slider to connect it to the kick, bass, highs or an LFO.')])));
  return out;
}

// ---------------- EXPORT ----------------
export function exportPanel(ctx) {
  const p = P(), e = p.export, out = [];
  const pl = plan(p);
  const RANGE = { from: { label: 'From', min: 0, max: p.duration, step: 0.1, def: 0, unit: 's' }, to: { label: 'To (0 = end)', min: 0, max: p.duration, step: 0.1, def: 0, unit: 's' } };
  out.push(h3('Format'), card(
    seg('Shape', p.aspect, [['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5']], (v) => { p.aspect = v; commit(); ctx.layout(); ctx.refreshPanel(); }),
    seg('Size', e.res, RESOLUTIONS.map((r) => [r, r + 'p']), (v) => { e.res = v; commit(); ctx.refreshPanel(); }),
    seg('Frame rate', e.fps, FPS.map((f) => [f, String(f)]), (v) => { e.fps = v; commit(); ctx.refreshPanel(); }),
    seg('Quality', e.quality, Object.entries(QUALITY).map(([k, q]) => [k, q.label]), (v) => { e.quality = v; commit(); ctx.refreshPanel(); }),
    hint({ draft: 'Draft: half size, max 15 fps, simple shadows. For checking timing — motion is identical to the final.', standard: 'Standard: full size, smooth edges, normal shadows.', high: 'High: rendered at double size then shrunk (extra smooth), sharp soft shadows. Slower.' }[e.quality]),
  ));
  out.push(h3('Range'), card(slider(e, 'from', RANGE, { onChange: () => ctx.refreshPanel() }), slider(e, 'to', RANGE, { onChange: () => ctx.refreshPanel() }),
    toggle('Include song', e.audio, (v) => { e.audio = v; commit(); }),
    toggle('Flash-safe', e.flashSafe, (v) => { e.flashSafe = v; commit(); ctx.sync(); }),
    hint('Flash-safe limits strobes to 3 flashes per second (recommended for posting publicly).')));
  const est = el('div', { class: 'hint' }, `Output: ${pl.w}×${pl.h}, ${pl.fps} fps, ${pl.frames} frames (${(pl.to - pl.from).toFixed(1)}s).`);
  out.push(card(est, el('div', { class: 'btns' },
    button('Estimate time', async () => { est.textContent = 'Measuring…'; const r = await ctx.estimate(); est.textContent = `Output: ${r.w}×${r.h}, ${r.fps} fps, ${r.frames} frames — about ${fmtDur(r.seconds)} on this device.`; }),
    button('Render video', () => ctx.renderVideo(), 'primary'),
    button('Save still (PNG)', () => ctx.renderStill()),
  )));
  return out;
}

export function fmtDur(s) { if (s < 60) return Math.ceil(s) + ' s'; const m = Math.floor(s / 60); return `${m} min ${Math.round(s - m * 60)} s`; }

// ---------------- FX ----------------
export function fxPanel(ctx) {
  const p = P(), f = p.fx, out = [];
  const S = (k) => slider(f, k, FX_PARAMS);
  out.push(h3('Effect presets'), card(
    select('Preset', f.preset, Object.entries(FX_PRESETS).map(([k, v]) => [k, v.label]), (v) => {
      const pr = FX_PRESETS[v];
      Object.assign(f, defaults(FX_PARAMS), { mirror: '0' }, structuredClone(pr.v));
      f.mods = structuredClone(pr.mods || {}); f.preset = v; commit(); ctx.refreshPanel();
    }),
    hint('Presets are a starting point: every slider below can be changed, and the ∿ button connects it to the music.'),
  ));
  out.push(h3('Feedback'), card(S('trails'), hint('Trails leave an echo of bright things as they move (like AE Echo).')));
  out.push(h3('Distort'), card(
    S('kaleido'), f.kaleido >= 2 ? S('kSpin') : null,
    select('Mirror', f.mirror || '0', MIRRORS, (v) => { f.mirror = v; commit(); }),
    S('warp'), f.warp > 0 ? S('warpFreq') : null, S('zoomBlur'), S('pixelate'),
  ));
  out.push(h3('Glitch'), card(S('rgbSplit'), S('glitch'), S('scanlines'), S('grain')));
  out.push(h3('Color'), card(S('hue'), S('gradMap'),
    ...(f.gradMap > 0 || (f.mods && f.mods.gradMap) ? [color(f, 'g0', 'Shadows'), color(f, 'g1', 'Mids'), color(f, 'g2', 'Highlights')] : []),
    S('posterize'), S('invert'),
    hint('Bloom, glow, exposure and vignette are in the Look tab.')));
  return out;
}
