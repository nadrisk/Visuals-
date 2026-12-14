// The five tabs: Scene, Style, Light, Motion, Song. Export opens as a sheet from the top bar.
// Main controls stay open; settings used less often fold away (and the app remembers what you open).
import { el, row, hint, section, button, slider, seg, tiles, color, toggle, select, textInput, dial, fileButton, fold, more, choice, fxCard, keyButton, setFold, foldOpen } from './dom.js';
import { icon } from './icons.js';
import { floorPad } from './floorpad.js';
import { state, commit, live, settle, quiet, selected, selectedCue, selectedEvent, newObject, uid, duration } from '../core/state.js';
import { RHYTHMS, RHYTHM_HINT, TRIGGERS, EVENT_TYPES, POSITIONS } from '../scene/rhythm.js';
import { SETUPS, PLACES, PATHS, PATH_HINT, GLOWS as EMIT_GLOWS, MAX_EMITTERS, newEmitter } from '../scene/emitters.js';
import { BUILDS, BUILD_HINT } from '../scene/backdrop.js';
import { sortedCues, snapTime, TRANSITIONS, HEIGHTS, LENS_LIST, SHOTS, MOVES, MOVE_HINT, STUTTERS, ELEV_MIN, ELEV_MAX, GLITCHES, GLITCH_HINT, LAYERS, LAYER_HINT, MOSH_DIRS, MOSH_BLOCKS, MOSH_RESETS, KSPINS, SYNCED, CYCLES, CYCLE_HINT, DIRS, VSTYLES, AUTO_STYLES, AUTO_HINT } from '../scene/camera.js';
import { audio, detectTempo } from '../core/audio.js';
import { assetSet } from '../core/store.js';
import { separate, MIN_FLOAT, sliceValues } from '../scene/objects.js';
import { SLICE_DIRS, SLICE_COLORS, SLICE_STYLES, MAX_PIECES, PIECE_BUDGET, focusWeight, pieceColors, slicePalette } from '../scene/slice.js';
import { SURFACES, SURFACE_GROUPS, GLOWS, DETAILS, DETAIL_HINT, DETAIL_KIND } from '../scene/materials.js';
import { PALETTE_GROUPS, myPalettes, addMyPalette, removeMyPalette, findPalette, paletteFromImage, applyPalette, swatchCSS } from '../scene/palette.js';
import { CM_MODES, CM_BARS, CM_PARTS, isLookKeyed, lookValue } from '../scene/colormotion.js';
import { GRADES, PAINTED } from '../scene/stage.js';
import { MOODS } from '../scene/lights.js';
import { FONTS } from '../scene/extrude.js';
import { RESOLUTIONS, FPS, exportRange } from '../export/exporter.js';
import { ASPECTS } from '../scene/world.js';
import { ARRAYS, MAX_COPIES, REACTIONS, REACTION_HINT, keyValue, keyChoice, isKeyed } from '../scene/motion.js';
import { EFFECTS, RECIPES, applyRecipe, addFx, removeFx, fxOn } from '../scene/effects.js';
import { DEFORMS, DEFORM_HINT, deformRange } from '../scene/deform.js';
import { ARRANGE, arrange } from '../scene/arrange.js';
import { newCluster, packCluster, layoutCluster, membersOf, clusterOf, tidyClusters, ungroup, MAX_MEMBERS, CL_SPINS } from '../scene/cluster.js';
import { SHAPES, RATES, MAX_LFOS, newLfo, wave, lfoTargets, lfoTab, TAB_DEFAULT } from '../scene/lfo.js';
import { zonesOf, newZone, defaultSplit, defaultPattern, SPLITS, SPLIT_HINT, PATTERNS, GRADS, ZONE_NAMES, MAX_ZONES, MAX_SPOTS, compileFormula } from '../scene/paint.js';

const KIND_ICON = { shape: '◆', model: '▲', text: 'T', extrude: '▣' };
const FX_TAG = { copies: 'Copies', slice: 'Slice', deform: 'Deform', echo: 'Echo', motion: 'Beat', bloom: 'Bloom' };
const SHAPE_TILES = [['sphere', '●'], ['box', '■'], ['torus', '◎'], ['knot', '∞'], ['cylinder', '▮'], ['cone', '▲'], ['capsule', '⬮'], ['gem', '◆'], ['bloom', '✿']];
export const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
export const fmtDur = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const label = (list, v) => (list.find(([k]) => k === v) || [, ''])[1];
const btns = (...b) => el('div', { class: 'btns' }, ...b);
const tipBtn = (kid, title, fn, cls = '') => { const b = button(kid, fn, cls); b.title = title; return b; };
// Mark a section that is doing something: its icon and note turn candy.
const lit = (sec, on) => { if (on && sec) sec.classList.add('live'); return sec; };

// ---------- Objects ----------
// The object list: on phone at the top of the Scene tab, on Mac in the column on the left.
export function objectList(ctx) {
  const p = state.project, objs = ctx.world.objects, out = [];
  if (pick) {
    for (const id of [...pick]) if (!p.objects.some((o) => o.id === id) && !(p.clusters || []).some((c) => c.id === id)) pick.delete(id);
    const objsIn = pickedObjects(p), allHidden = objsIn.length && objsIn.every((o) => o.hidden), done = () => { pick = null; ctx.refresh(); };
    out.push(el('div', { class: 'bar pickbar' },
      el('b', {}, pick.size ? `${pick.size} picked` : 'Pick objects'),
      el('span', { class: 'grow' }),
      el('button', { class: 'btn primary', disabled: objsIn.length < 2, onclick: () => { const ids = [...pick]; pick = null; makeCluster(ctx, [], ids); } }, icon('cluster', 15), ' Make cluster'),
      tipBtn(icon(allHidden ? 'eye' : 'eyeoff', 16), allHidden ? 'Show' : 'Hide', () => { if (objsIn.length) commit(() => { for (const o of objsIn) o.hidden = !allHidden; }); }, 'icon'),
      tipBtn(icon('trash', 16), 'Delete', () => {
        if (!objsIn.length) return;
        const gone = new Set(objsIn.map((o) => o.id));
        commit((q) => {
          q.objects = q.objects.filter((x) => !gone.has(x.id));
          for (const x of q.objects) if (x.place === 'on' && gone.has(x.on)) x.place = 'ground';
          for (const c of q.cues) if (c.objs) for (const id of [...gone, ...pick]) delete c.objs[id];
          tidyClusters(q); for (const c of q.clusters) layoutCluster(q, objs, c); separate(q, objs);
        });
        pick = null; ctx.select(null);
      }, 'icon danger'),
      button('Done', done)));
    if (!pick.size) out.push(hint('Tap objects to pick them. Pick 2 or more to glue them into a cluster.'));
  } else out.push(el('div', { class: 'bar' },
    button(['＋ Add'], () => addSheet(ctx), 'primary big'),
    el('span', { class: 'grow' }),
    p.objects.length > 1 ? tipBtn([icon('check', 15), ' Select'], 'Pick several objects (or ⇧-click)', () => startPick(ctx)) : null));
  // a row click: select it, or pick it in pick mode (⇧ / ⌘ click starts picking)
  const tap = (id, e) => {
    if (!pick && (e.shiftKey || e.metaKey || e.ctrlKey)) pick = new Set(state.sel && state.sel !== id ? [state.sel] : []);
    if (!pick) return ctx.select(id);
    if (pick.has(id)) pick.delete(id); else pick.add(id);
    ctx.refresh();
  };
  const tick = (id) => (pick ? el('i', { class: 'pk' + (pick.has(id) ? ' on' : '') }, pick.has(id) ? icon('check', 13) : null) : null);
  const eye = (hidden, flip) => el('button', { class: 'eye', title: hidden ? 'Show' : 'Hide', onclick: (e) => { e.stopPropagation(); commit(flip); } }, icon(hidden ? 'eyeoff' : 'eye', 15));
  const layer = (x, sub) => {
    const col = x.material && x.material.preset !== 'original' ? x.material.color : '#9a9aa6';
    const glyph = x.kind === 'shape' ? (SHAPE_TILES.find(([k]) => k === x.shape) || [, '◆'])[1] : KIND_ICON[x.kind] || '◆';
    const fx = (x.fx || []).filter((f) => f.on).map((f) => FX_TAG[f.type]).filter(Boolean);
    const pickable = pick && !sub;
    return el('div', { class: 'layer' + (sub ? ' sub' : '') + (x.id === state.sel && !pick ? ' on' : '') + (x.hidden ? ' off' : '') + (pick && sub ? ' nopick' : ''), onclick: (e) => (pick && sub ? null : tap(x.id, e)), title: x.name },
      pickable ? tick(x.id) : null,
      el('b', { class: 'ob', style: { background: `linear-gradient(135deg, ${col}, color-mix(in srgb, ${col} 55%, #000))` } }, el('small', { style: { color: '#fffd', fontSize: '11px', textShadow: '0 1px 2px #0008' } }, glyph)),
      el('span', {}, x.name),
      fx.length ? el('span', { class: 'tags' }, ...fx.slice(0, 2).map((t) => el('em', {}, t)), fx.length > 2 ? el('em', {}, '+' + (fx.length - 2)) : null) : null,
      eye(x.hidden, () => { x.hidden = !x.hidden; }));
  };
  const rows = [], listed = new Set();
  for (const x of p.objects) {
    if (listed.has(x.id)) continue;
    const C = x.cluster && (p.clusters || []).find((q) => q.id === x.cluster);
    if (!C) { rows.push(layer(x)); continue; }
    const ms = membersOf(p, C), open = foldOpen('clrow-' + C.id, true), allHidden = ms.every((m) => m.hidden);
    rows.push(el('div', { class: 'layer' + (C.id === state.sel && !pick ? ' on' : '') + (open ? ' open' : '') + (allHidden ? ' off' : ''), onclick: (e) => tap(C.id, e) },
      tick(C.id),
      el('button', { class: 'fold-btn', title: open ? 'Fold' : 'Unfold', onclick: (e) => { e.stopPropagation(); setFold('clrow-' + C.id, !open); ctx.refresh(); } }, icon('chev', 14)),
      el('b', { class: 'ob', style: { background: 'var(--candy)', color: '#fff' } }, icon('cluster', 13)),
      el('span', {}, C.name), el('small', {}, `${ms.length} pieces`),
      eye(allHidden, () => { for (const m of ms) m.hidden = !allHidden; })));
    for (const m of ms) { listed.add(m.id); if (open) rows.push(layer(m, true)); }
  }
  out.push(el('div', { class: 'layers' }, ...rows, p.objects.length ? null : hint('Empty scene. Press ＋ Add to start.')));
  if (p.objects.length > 1 && !pick) out.push(el('label', { class: 'mini overlap', title: 'Let objects pass through each other' }, 'Allow overlap', el('input', { type: 'checkbox', checked: p.allowOverlap, onchange: (e) => commit((q) => { q.allowOverlap = e.target.checked; separate(q, objs); }) })));
  return out;
}

export function objectsPanel(ctx) {
  const p = state.project, o = selected(), objs = ctx.world.objects, out = ctx.desk() ? [] : objectList(ctx);
  const arrangeAll = p.objects.filter((x) => !x.cluster).length > 1 ? fold('arrange', 'Arrange all', false, null,
    el('div', { class: 'chips' }, ...ARRANGE.map(([k, l]) => el('button', { class: 'chip2', onclick: () => commit((q) => arrange(q, objs, k)) }, l)))) : null;
  const CL = (p.clusters || []).find((q) => q.id === state.sel);
  if (CL) { out.push(...clusterPanel(ctx, CL)); return out; }
  if (!o) { out.push(hint(ctx.desk() ? 'Click an object in the viewer or the Scene list to edit it.' : 'Tap an object in the viewer or the list to edit it.'), arrangeAll); return out; }

  // name + duplicate / delete in one line, then what is keyed at the current cue
  const name = el('input', { value: o.name });
  name.addEventListener('change', () => commit(() => { o.name = name.value || o.name; }));
  out.push(el('div', { class: 'objhead' }, name,
    tipBtn(icon('copy', 16), 'Duplicate (⌘D)', () => ctx.duplicate(), 'icon'), tipBtn(icon('trash', 16), 'Delete', () => ctx.remove(), 'icon danger')));
  const c = activeCue(), kHere = c && c.objs && c.objs[o.id] ? Object.keys(c.objs[o.id]).length : 0;
  if (kHere) out.push(el('div', { class: 'keyed' }, `◆ ${kHere} keyed at cue ${c.name}`,
    button('Clear', () => commit(() => { delete c.objs[o.id]; }))));

  const sep = () => separate(state.project, objs, o.id);
  const sitsOn = (x, id, d = 0) => d < 8 && x.place === 'on' && (x.on === id || sitsOn(p.objects.find((y) => y.id === x.on) || {}, id, d + 1));
  const bases = p.objects.filter((x) => x.id !== o.id && !sitsOn(x, o.id));
  const K = (key, build) => keyCtl(ctx, o, key, PKEYS[key], build);
  const myC = clusterOf(p, o);
  if (myC) out.push(section(null, el('div', { class: 'keyed' }, `✳ Part of ${myC.name}`,
    button('Edit cluster', () => ctx.select(myC.id)),
    button('Take out', () => takeOut(ctx, o)))));
  else out.push(fold('place', 'Placement', true, null,
    seg(null, [['ground', 'Ground'], ['float', 'Float'], ...(bases.length ? [['on', 'On top']] : [])], () => o.place, (v) => {
      if (v === 'on' && !bases.some((x) => x.id === o.on)) o.on = bases[0].id;
      o.place = v; sep(); }),
    o.place === 'on' ? select('On', bases.map((x) => [x.id, x.name]), () => o.on, (v) => { o.on = v; sep(); }) : null,
    o.place === 'on' ? null : floorPad(ctx),
    o.place === 'float' ? slider('Height', () => o.height, (v) => { o.height = v; sep(); }, { min: MIN_FLOAT, max: 3, step: 0.01 }) : null,
    K('size', (get, set) => slider('Size', get, (v) => { set(v); sep(); }, { min: 0.2, max: 4, step: 0.01, def: 1 })),
    K('turn', (get, set) => dial('Turn', get, set, { snap: () => !ctx.ui.freeTurn })),
    more('place',
      K('lift', (get, set) => slider('Lift', get, set, { min: 0, max: 3, step: 0.01, def: 0 })),
      K('show', (get, set) => toggle('Visible', () => get() > 0.5, (v) => set(v ? 1 : 0))),
      row('', el('label', { class: 'mini' }, el('input', { type: 'checkbox', checked: !!ctx.ui.freeTurn, onchange: (e) => { ctx.ui.freeTurn = e.target.checked; } }), ' Free turn (no 15° snap)')),
      c ? hint('◆ keys a value at the current cue; the object travels to it the way the camera arrives.') : null)));

  if (o.kind === 'text') out.push(fold('text', 'Text', true, null,
    textInput('Text', () => o.text, (v) => { o.text = v || ' '; }, { multiline: true }),
    select('Font', Object.entries(FONTS).map(([k, f]) => [k, f.label]), () => o.font, (v) => { o.font = v; }),
    seg('Depth', [[0.08, 'Thin'], [0.25, 'Medium'], [0.6, 'Deep']], () => o.depth, (v) => { o.depth = v; })));
  if (o.kind === 'extrude') out.push(fold('extrude', 'Extrusion', true, null,
    seg('Depth', [[0.05, 'Thin'], [0.2, 'Medium'], [0.5, 'Deep']], () => o.depth, (v) => { o.depth = v; })));

  if (o.kind === 'shape' && o.shape === 'bloom') out.push(fold('bloom', 'Bloom', true, `${o.bloom.petals} petals`, ...bloomCtls(o)));
  out.push(...surfaceSections(ctx, o));

  out.push(el('div', { class: 'fxlabel' }, 'Effects'));
  for (const f of o.fx) out.push(effectCard(ctx, o, f, sep));
  out.push(btns(button('＋ Effect', () => effectSheet(ctx, o, sep))));
  out.push(lfoSection('obj', o.id), arrangeAll);
  return out;
}

let surfGroup = null;

// ---- Surface: zones (A = the object's own material), each with a surface, colors and pattern;
// the split that divides them; spots tapped onto the object; detail and where it grows ----
let zoneSel = 0, zoneObj = null;
const zoneSwatch = (z) => (z.preset === 'original' ? 'linear-gradient(135deg,#888,#ccc)' : z.color);
function surfaceTiles(ctx, o, get, set, group, setGroup) {
  const opts = Object.entries(SURFACES).filter(([, s]) => !s.models || o.kind === 'model' || o.kind === 'extrude');
  return el('div', {},
    el('div', { class: 'chips' }, ...SURFACE_GROUPS.map(([k, l]) => el('button', { class: 'chip2' + (group === k ? ' on' : ''), onclick: () => { setGroup(k); ctx.refresh(); } }, l))),
    el('div', { class: 'tiles small' }, ...opts.filter(([, s]) => s.group === group).map(([key, s]) =>
      el('button', { class: 'tile' + (get() === key ? ' on' : ''), onclick: () => commit(() => set(key)) }, el('i', { style: { background: s.swatch } }), el('span', {}, s.label)))));
}
function nextColor(p, used) {
  const pal = p.look.palette && p.look.palette.length ? p.look.palette : ['#ff3d8b', '#ffd23a', '#2d5bff', '#1affc8'];
  return pal.find((c) => !used.includes(c)) || pal[used.length % pal.length];
}
function removeZone(o, i) {
  o.zones.splice(i - 1, 1);
  for (const sp of o.spots || []) if (sp.zone === i) sp.zone = -1; else if (sp.zone > i) sp.zone -= 1;
  if (!o.zones.length && o.split) o.split.kind = 'none';
}
function surfaceSections(ctx, o) {
  const p = state.project, M = o.material, D = M.detail, out = [];
  if (zoneObj !== o.id) { zoneObj = o.id; zoneSel = 0; }
  const zs = zonesOf(o); if (zoneSel >= zs.length) zoneSel = 0;
  const z = zs[zoneSel], isA = zoneSel === 0, orig = z.preset === 'original', many = zs.length > 1;
  // zone chips: A B C D +
  const chips = el('div', { class: 'zones' },
    ...zs.map((zz, i) => el('button', { class: 'zchip' + (i === zoneSel ? ' on' : ''), title: `Zone ${ZONE_NAMES[i]}`, onclick: () => { zoneSel = i; ctx.refresh(); } },
      el('i', { style: { background: zoneSwatch(zz) } }), ZONE_NAMES[i])),
    zs.length < MAX_ZONES ? el('button', { class: 'zchip add', title: 'Add a zone', onclick: () => {
      commit(() => {
        o.zones = o.zones || [];
        o.zones.push({ ...newZone(M), color: nextColor(p, zs.map((q) => q.color)) });
        if (!o.split || o.split.kind === 'none') o.split = { ...defaultSplit(), ...(o.split || {}), kind: 'bands' };
      });
      zoneSel = o.zones.length; ctx.refresh();
    } }, '＋ Zone') : null);
  // surface of the selected zone (zone A can be keyed at cues)
  let tiles;
  const grp = surfGroup || (SURFACES[z.preset] || {}).group || 'basic', setGrp = (k) => { surfGroup = k; };
  const kc = activeCue();
  if (isA) {
    const shown = isKeyed(p, o.id, 'surface') && kc ? keyChoice(p, o.id, 'surface', kc.t, M.preset).v : M.preset;
    tiles = keyCtl(ctx, o, 'surface', SURFK, (get, set) => el('div', {}, surfaceTiles(ctx, o, get, set, surfGroup || (SURFACES[shown] || {}).group || 'basic', setGrp),
      kc ? row(`At ${kc.name}`, el('span', { class: 'keynote' }, kc.objs && kc.objs[o.id] && 'surface' in kc.objs[o.id] ? 'changes here' : 'tap ◇ to change here')) : null));
  } else tiles = surfaceTiles(ctx, o, () => z.preset, (v) => { z.preset = v; }, grp, setGrp);
  const g = z.grad || 'none';
  out.push(fold('surface', 'Surface', true, (many ? `${ZONE_NAMES[zoneSel]} · ` : '') + (SURFACES[z.preset] ? SURFACES[z.preset].label : ''),
    chips,
    tiles,
    isA && M.preset === 'image' ? fileButton(M.image ? 'Replace image…' : 'Choose image…', 'image/*', false, async (files) => {
      const id = await storeAsset(files); commit(() => { M.image = id; });
    }, 'big') : null,
    orig ? null : color(g !== 'none' ? 'Color 1' : M.preset === 'image' && isA ? 'Tint' : 'Color', () => z.color, (v) => { z.color = v; }),
    orig ? null : slider(GLOWS.has(z.preset) ? 'Glow' : 'Gloss', () => z.gloss ?? 0.6, (v) => { z.gloss = v; }, { min: 0, max: 1, step: 0.01 }),
    orig ? null : seg('Colors', GRADS, () => g, (v) => { z.grad = v; if (v !== 'none' && !z.color2) z.color2 = nextColor(p, [z.color]); }),
    !orig && g !== 'none' ? color('Color 2', () => z.color2 || '#ffffff', (v) => { z.color2 = v; }) : null,
    !isA ? btns(button('Remove zone ' + ZONE_NAMES[zoneSel], () => { commit(() => removeZone(o, zoneSel)); zoneSel = 0; ctx.refresh(); }, 'danger')) : null,
    many && zs.slice(1).some((q, i) => q.preset !== zs[0].preset) && !isA ? hint('A zone with its own surface costs one more drawing pass (keep it to a few on a phone).') : null));
  // pattern of the selected zone
  const P = z.pattern || defaultPattern(), pk = P.kind || 'none', setP = (f) => { z.pattern = { ...defaultPattern(), ...z.pattern }; f(z.pattern); };
  const flat = ['dots', 'grid', 'diamonds', 'hexagons', 'stripes', 'waves', 'zigzag'].includes(pk);
  out.push(lit(fold('pattern', 'Pattern', false, (many ? `${ZONE_NAMES[zoneSel]} · ` : '') + (pk !== 'none' ? label(PATTERNS, pk) : ''),
    choice(null, PATTERNS, () => pk, (v) => setP((q) => { q.kind = v; if (v !== 'none' && (!q.color || q.color === z.color)) q.color = nextColor(p, [z.color]); })),
    pk !== 'none' ? color('Pattern color', () => P.color || '#ffffff', (v) => setP((q) => { q.color = v; })) : null,
    pk !== 'none' ? toggle('Palette colors', () => !!P.multi, (v) => setP((q) => { q.multi = v; })) : null,
    pk !== 'none' ? slider('Size', () => P.scale ?? 4, (v) => setP((q) => { q.scale = v; }), { min: 0.5, max: 20, step: 0.1, def: 4 }) : null,
    pk !== 'none' && pk !== 'blotches' && pk !== 'checker' ? slider(pk === 'dots' ? 'Dot size' : pk === 'rings' || pk === 'stripes' || pk === 'waves' || pk === 'zigzag' ? 'Width' : 'Thickness', () => P.thick ?? 0.5, (v) => setP((q) => { q.thick = v; }), { min: 0, max: 1, step: 0.01, def: 0.5 }) : null,
    pk === 'blotches' ? slider('Amount', () => P.thick ?? 0.5, (v) => setP((q) => { q.thick = v; }), { min: 0, max: 1, step: 0.01, def: 0.5 }) : null,
    flat ? slider('Angle', () => P.angle || 0, (v) => setP((q) => { q.angle = v; }), { min: -90, max: 90, step: 1, unit: '°', def: 0 }) : null,
    pk !== 'none' ? hint('Patterns wrap around any shape, imported models too. Palette colors gives each dot, stripe or tile its own palette color.') : null), pk !== 'none'));
  // split: how the surface divides between the zones
  if (many) {
    const S = { ...defaultSplit(), ...(o.split || {}) }, setS = (f) => { o.split = { ...defaultSplit(), ...o.split }; f(o.split); };
    const SPL = (k) => ({ base: () => S[k], setBase: (oo, v) => setS((q) => { q[k] = v; }), toKey: (oo, v) => v, fromKey: (oo, v) => v, neutral: () => S[k] });
    const K = (k, build) => keyCtl(ctx, o, 'split.' + k, SPL(k), build);
    const f = S.kind === 'formula' ? compileFormula(S.formula) : null, sk = S.kind;
    const counted = !['none', 'height', 'formula'].includes(sk);
    out.push(fold('split', 'Split', true, sk !== 'none' ? label(SPLITS, sk) : 'Only spots',
      choice(null, SPLITS, () => sk, (v) => setS((q) => { q.kind = v; if (v === 'slices' || v === 'spiral') q.count = Math.max(2, Math.round(q.count)); })),
      SPLIT_HINT[sk] ? hint(SPLIT_HINT[sk]) : null,
      sk === 'formula' ? textInput('Formula', () => S.formula, (v) => setS((q) => { q.formula = v; })) : null,
      sk === 'formula' ? (f.error ? el('div', { class: 'ferr' }, '⚠ ' + f.error + ' (the last good formula keeps showing)') : hint('Use x y z (−1…1), h (height 0…1), a (angle around), r (distance from the middle), d (distance from the center), t (seconds), beat, kick; sin cos abs floor fract min max pow noise(x,y,z)…')) : null,
      counted ? K('count', (get, set) => slider(sk === 'cells' || sk === 'blobs' ? 'Scale' : 'Count', get, set, { min: 1, max: 24, step: sk === 'slices' || sk === 'spiral' ? 1 : 0.1, def: 4 })) : null,
      sk !== 'none' && sk !== 'cells' && sk !== 'blobs' && sk !== 'formula' && sk !== 'checker' ? slider('Angle', () => S.angle, (v) => setS((q) => { q.angle = v; }), { min: -90, max: 90, step: 1, unit: '°', def: 0 }) : null,
      sk !== 'none' ? K('twist', (get, set) => slider('Twist', get, set, { min: -3, max: 3, step: 0.01, def: 0 })) : null,
      sk !== 'none' ? slider('Soft edge', () => S.edge, (v) => setS((q) => { q.edge = v; }), { min: 0, max: 1, step: 0.01, def: 0 }) : null,
      sk !== 'none' ? more('split',
        slider('Wobble', () => S.wobble, (v) => setS((q) => { q.wobble = v; }), { min: 0, max: 1, step: 0.01, def: 0 }),
        sk !== 'cells' && sk !== 'checker' ? slider('Uneven', () => S.random, (v) => setS((q) => { q.random = v; }), { min: 0, max: 1, step: 0.01, def: 0 }) : null,
        K('shift', (get, set) => slider('Shift', get, set, { min: -4, max: 4, step: 0.01, def: 0 })),
        slider('Move', () => S.move, (v) => setS((q) => { q.move = v; }), { min: -2, max: 2, step: 0.01, unit: '/bar', def: 0 }),
        seg('Order', [['cycle', 'A B C A B C'], ['random', 'Random']], () => S.order, (v) => setS((q) => { q.order = v; })),
        slider('Seam', () => S.seam, (v) => setS((q) => { q.seam = v; }), { min: 0, max: 1, step: 0.01, def: 0 }),
        S.seam > 0 ? color('Seam color', () => S.seamColor || '#111111', (v) => setS((q) => { q.seamColor = v; })) : null,
        hint('Shift slides the split along (◆ keys it at cues); Move keeps it sliding with the beat. Count, Twist and Shift can also follow an LFO.')) : null));
  }
  // spots
  const spots = o.spots || [];
  const placing = ctx.ui.spotMode && ctx.ui.spotMode.id === o.id;
  out.push(lit(fold('spots', 'Spots', false, spots.length ? `${spots.length}` : '',
    btns(button(placing ? '✓ Done placing' : '＋ Tap to place spots', () => {
      if (placing) ctx.ui.spotMode = null;
      else ctx.ui.spotMode = { id: o.id, zone: many ? Math.max(1, zoneSel) : -1, det: D.kind !== 'none' && (D.where || 'all') === 'spots' };
      ctx.refresh();
    }, placing ? 'primary' : '')),
    placing ? hint(`Tap the object to drop a spot (up to ${MAX_SPOTS}).`) : null,
    ...spots.map((sp, i) => el('div', { class: 'spotrow' },
      el('div', { class: 'spothead' }, el('b', {}, `Spot ${i + 1}`), el('span', { class: 'grow' }),
        tipBtn(icon('x', 14), 'Remove spot', () => commit(() => { o.spots.splice(i, 1); }), 'icon')),
      seg('Paints', [[-1, 'Nothing'], ...zs.map((q, k) => [k, ZONE_NAMES[k]])], () => sp.zone ?? -1, (v) => { sp.zone = v; }),
      D.kind !== 'none' && DETAIL_KIND[D.kind] === '3d' ? toggle('Grows ' + label(DETAILS, D.kind).toLowerCase(), () => !!sp.det, (v) => { sp.det = v; }) : null,
      slider('Size', () => sp.r, (v) => { sp.r = v; }, { min: 0.05, max: 1.2, step: 0.01, def: 0.25 }))),
    spots.length ? null : hint('Spots paint a zone or grow spikes / studs in a round patch exactly where you tap.')), spots.length > 0));
  // detail (one kind per object) and where it grows
  if (M.preset !== 'original') {
    const kind = DETAIL_KIND[D.kind], on = D.kind !== 'none', where = D.where || 'all';
    out.push(lit(fold('detail', 'Detail', false, on ? label(DETAILS, D.kind) : '',
      choice(null, DETAILS.filter(([k]) => DETAIL_KIND[k] !== 'paint' || D.kind === k), () => D.kind, (v) => { D.kind = v; if (DETAIL_KIND[v] === '3d' && D.scale > 10) D.scale = 6; }),
      DETAIL_HINT[D.kind] ? hint(DETAIL_HINT[D.kind]) : null,
      on ? slider(kind === 'paint' ? 'Size' : 'Scale', () => D.scale, (v) => { D.scale = v; }, { min: 0.5, max: 16, step: 0.1 }) : null,
      on ? slider(kind === '3d' ? 'Length' : kind === 'paint' ? 'Amount' : 'Strength', () => D.strength, (v) => { D.strength = v; }, { min: 0, max: kind === 'paint' ? 1 : 1.5, step: 0.01 }) : null,
      kind === '3d' ? seg('Where', [['all', 'All over'], ...(many ? [['zones', 'By zone']] : []), ['spots', 'Spots']], () => where, (v) => {
        D.where = v;
        if (v === 'spots') { if (!(o.spots || []).length) ctx.ui.spotMode = { id: o.id, zone: -1, det: true }; for (const sp of o.spots || []) sp.det = true; }
      }) : null,
      kind === '3d' && where === 'zones' ? el('div', { class: 'chips' }, ...zs.map((q, k) => el('button', { class: 'chip2' + (q.det === false ? '' : ' on'), onclick: () => commit(() => { q.det = q.det === false; }) }, (q.det === false ? '' : '✓ ') + 'Zone ' + ZONE_NAMES[k]))) : null,
      kind === '3d' && where === 'spots' ? hint(spots.length ? 'Grows only on spots with “Grows” on (Spots section).' : 'Tap the object to place spots where it should grow.') : null,
      kind === 'paint' ? color('Second color', () => D.color || '#ffffff', (v) => { D.color = v; }) : null,
      kind === '3d' ? toggle('Grow with the hats', () => !!D.react, (v) => { D.react = v; }) : null), on));
  }
  return out;
}
// Painted backgrounds: four colors and how fast the paint flows.
const paletteCols = (p, w) => { const P = p.look.palette && p.look.palette.length >= 2 ? p.look.palette : [w.bgTop, w.bgBottom, '#ffffff']; return [0, 1, 2, 3].map((i) => P[i % P.length]); };
function paintedControls(p, w) {
  if (PAINTED[w.bg] === undefined) return [];
  const cols = w.bgCols && w.bgCols.length >= 4 ? w.bgCols : (w.bgCols = paletteCols(p, w));
  const names = w.bg === 'sky' ? ['Sky top', 'Sky bottom', 'Streaks', 'Haze'] : ['Paint 1', 'Paint 2', 'Paint 3', 'Paint 4'];
  return [
    el('div', { class: 'swrow' }, ...cols.map((c, i) => {
      const inp = el('input', { type: 'color', value: c, title: names[i] });
      inp.addEventListener('input', () => live(() => { w.bgCols[i] = inp.value; if (i < 2) w[i ? 'bgBottom' : 'bgTop'] = inp.value; }));
      inp.addEventListener('change', settle);
      return inp;
    })),
    slider('Flow', () => w.bgSpeed ?? 1, (v) => { w.bgSpeed = v; }, { min: 0, max: 3, step: 0.01 }),
    w.bg === 'marble' ? btns(button('Use palette colors', () => commit(() => { w.bgCols = paletteCols(p, w); }))) : null,
  ];
}

// ---- the ◆ stopwatch ----
const activeCue = () => sortedCues(state.project).filter((q) => q.t <= state.t + 1e-3).pop() || null;
// Placement values that can be keyed. Keys hold the change from the object's own value.
const PKEYS = {
  size: { base: (o) => o.size, setBase: (o, v) => { o.size = v; }, toKey: (o, v) => v / o.size, fromKey: (o, k) => o.size * k, neutral: () => 1 },
  turn: { base: (o) => o.turn, setBase: (o, v) => { o.turn = v; }, toKey: (o, v) => v - o.turn, fromKey: (o, k) => o.turn + k, neutral: () => 0 },
  lift: { base: (o) => o.lift || 0, setBase: (o, v) => { o.lift = v; }, toKey: (o, v) => v - (o.lift || 0), fromKey: (o, k) => (o.lift || 0) + k, neutral: () => 0 },
  show: { base: () => 1, setBase: () => {}, toKey: (o, v) => v, fromKey: (o, k) => k, neutral: () => 1 },
};
// The surface keys as a choice: held from each cue, evolving into the next on glide cues.
const SURFK = { choice: true, base: (o) => o.material.preset, setBase: (o, v) => { o.material.preset = v; }, toKey: (o, v) => v, fromKey: (o, k) => k, neutral: (o) => o.material.preset };
// A control with a ◆. With keys on this value, editing it keys the current cue (like After Effects).
function keyCtl(ctx, o, key, def, build) {
  const P = state.project, c = activeCue(), anim = isKeyed(P, o.id, key);
  const here = !!(c && c.objs && c.objs[o.id] && key in c.objs[o.id]);
  const put = (v) => { c.objs = c.objs || {}; c.objs[o.id] = { ...c.objs[o.id], [key]: v }; };
  const get = () => (anim && c ? def.fromKey(o, def.choice ? keyChoice(P, o.id, key, c.t, def.neutral(o)).v : keyValue(P, o.id, key, c.t, def.neutral(o))) : def.base(o));
  const set = (v) => {
    if (anim && c) { if (Math.abs(state.t - c.t) > 1e-3) ctx.setTime(c.t); put(def.toKey(o, v)); } else def.setBase(o, v);
  };
  const r = build(get, set);
  if (!c) return r;
  return keyButton(r, here ? 'here' : anim ? 'other' : null, () => {
    const v = get();
    commit(() => {
      if (here) { delete c.objs[o.id][key]; if (!Object.keys(c.objs[o.id]).length) delete c.objs[o.id]; } else put(def.toKey(o, v));
    });
    ctx.setTime(c.t);
  });
}

// ---- effects stack ----
function bloomCtls(o) {
  const B = o.bloom;
  return [slider('Amount', () => B.amount, (v) => { B.amount = v; }, { min: 0, max: 1.5, step: 0.01 }),
    slider('Petals', () => B.petals, (v) => { B.petals = Math.round(v); }, { min: 2, max: 12, step: 1 }),
    slider('Spin', () => B.spin, (v) => { B.spin = v; }, { min: -1, max: 1, step: 0.01, unit: ' turn/bar' }),
    hint(audio.curves ? 'Petals swell with the bass, spikes grow with the highs.' : 'Moves with the beat now; add a song (♪) and it follows the music.')];
}
function effectCard(ctx, o, f, sep) {
  const on = (v) => { f.on = v; sep(); }, rm = () => { removeFx(o, f.type); sep(); };
  if (f.type === 'slice') return sliceCard(ctx, o, f, on, rm);
  if (f.type === 'copies') {
    const A = o.array;
    return fxCard('fx:copies', 'Copies', `${label(ARRAYS, A.kind)} × ${A.count}`, f.on, on, rm,
      choice(null, ARRAYS.filter(([k]) => k !== 'none'), () => A.kind, (k) => {
        if (k === 'stack' && A.kind !== 'stack') A.spacing = 0; else if (A.kind === 'stack' && k !== 'stack') A.spacing = 0.3;
        A.kind = k; A.count = Math.min(A.count, MAX_COPIES[k]); sep(); }),
      slider('Count', () => A.count, (v) => { A.count = Math.round(v); sep(); }, { min: 2, max: MAX_COPIES[A.kind] || 24, step: 1 }),
      slider('Spacing', () => A.spacing, (v) => { A.spacing = v; sep(); }, { min: 0, max: 3, step: 0.01 }),
      slider('Vary', () => A.vary || 0, (v) => { A.vary = v; sep(); }, { min: 0, max: 1, step: 0.01 }),
      A.kind === 'scatter' || A.vary ? btns(button('🎲 Shuffle', () => commit(() => { A.seed = (A.seed % 9973) + 1; sep(); }))) : null,
      more('copies',
        slider('Twist', () => A.twist, (v) => { A.twist = v; }, { min: -90, max: 90, step: 1, unit: '°' }),
        A.kind === 'ring' ? seg('Facing', [['around', 'Around'], ['same', 'Same way']], () => A.face, (v) => { A.face = v; }) : null));
  }
  if (f.type === 'deform') {
    const D = o.deform, [lo, hi] = deformRange(D.kind), K = (build) => keyCtl(ctx, o, 'deform.amount', DK, build);
    return fxCard('fx:deform', 'Deform', `${label(DEFORMS, D.kind)} ${Math.round(D.amount * 100)}%`, f.on, on, rm,
      choice(null, DEFORMS, () => D.kind, (k) => { D.kind = k; const [a, b] = deformRange(k); D.amount = Math.max(a, Math.min(b, D.amount)); }),
      hint(DEFORM_HINT[D.kind]),
      K((get, set) => slider('Amount', get, set, { min: lo, max: hi, step: 0.01 })),
      D.kind === 'bend' ? slider('Direction', () => D.angle, (v) => { D.angle = v; }, { min: -180, max: 180, step: 1, unit: '°' }) : null,
      D.kind === 'wobble' ? slider('Speed', () => D.speed, (v) => { D.speed = v; }, { min: 0.25, max: 4, step: 0.05, unit: '×' }) : null);
  }
  if (f.type === 'echo') {
    const E = o.echo;
    return fxCard('fx:echo', 'Echo trail', `${E.style === 'solid' ? 'Solid' : 'Ghost'} × ${E.count}`, f.on, on, rm,
      seg(null, [['ghost', 'Ghost'], ['solid', 'Solid']], () => E.style, (v) => { E.style = v; }),
      slider('Count', () => E.count, (v) => { E.count = Math.round(v); }, { min: 1, max: 8, step: 1 }),
      slider('Lag', () => E.lag, (v) => { E.lag = v; }, { min: 0.05, max: 1, step: 0.01, unit: ' beat' }),
      hint('Trails show while it moves: keys, beat motion, spin or LFOs.'),
      more('echo',
        E.style === 'ghost' ? slider('Fade', () => E.fade, (v) => { E.fade = v; }, { min: 0, max: 1, step: 0.01 })
          : slider('Colors', () => E.tint, (v) => { E.tint = v; }, { min: 0, max: 1, step: 0.01 }),
        slider('Shrink', () => E.shrink, (v) => { E.shrink = v; }, { min: 0, max: 0.9, step: 0.01 })));
  }
  if (f.type === 'motion') {
    const M = o.motion, act = M.mode !== 'none' && M.mode !== 'swap';
    return fxCard('fx:motion', 'Beat motion', [M.mode !== 'none' ? label(REACTIONS, M.mode) : '', M.spin ? 'spin' : ''].filter(Boolean).join(' + '), f.on, on, rm,
      choice(null, REACTIONS, () => M.mode, (k) => { M.mode = k; }),
      M.mode === 'none' ? null : hint(REACTION_HINT[M.mode]),
      M.mode === 'none' ? null : seg('On', TRIGGERS, () => M.trigger, (v) => { M.trigger = v; }),
      act ? slider('Amount', () => M.amount, (v) => { M.amount = v; }, { min: 0, max: 1.5, step: 0.01 }) : null,
      slider('Spin', () => M.spin, (v) => { M.spin = v; }, { min: -180, max: 180, step: 1, unit: '°/bar' }),
      act && fxOn(o, 'copies') ? more('motion', slider('Ripple', () => M.ripple, (v) => { M.ripple = v; }, { min: 0, max: 0.25, step: 0.005, unit: ' s' })) : null);
  }
  if (f.type === 'bloom') return fxCard('fx:bloom', 'Sound bloom', `${o.bloom.petals} petals · ${Math.round(o.bloom.amount * 100)}%`, f.on, on, rm, ...bloomCtls(o));
  return null;
}

const DK = { base: (o) => o.deform.amount, setBase: (o, v) => { o.deform.amount = v; }, toKey: (o, v) => v, fromKey: (o, v) => v, neutral: (o) => o.deform.amount };
// Slice values that can be keyed with ◆ (absolute values).
const SK = (k) => ({ base: (o) => o.slice[k], setBase: (o, v) => { o.slice[k] = v; }, toKey: (o, v) => v, fromKey: (o, v) => v, neutral: (o) => o.slice[k] });
const FOCUS_LABEL = { layers: 'Bottom ↔ top', slices: 'Left ↔ right', wedges: 'Around' };
function sliceCard(ctx, o, f, on, rm) {
  const S = o.slice, units = fxOn(o, 'copies') ? Math.max(1, o.array.count) : 1;
  const N = Math.max(2, Math.min(S.count, MAX_PIECES, Math.floor(PIECE_BUDGET / units)));
  const K = (k, build) => keyCtl(ctx, o, 'slice.' + k, SK(k), build);
  // live strip: one bar per piece, height = how far it comes apart right now
  const strip = el('canvas', { class: 'strip', width: 480, height: 64 }), g = strip.getContext('2d');
  const draw = () => {
    if (!strip.isConnected) return;
    const v = sliceValues(state.project, o, state.t, null, null), cols = pieceColors(S, N, o.material.color, slicePalette(state.project));
    g.clearRect(0, 0, 480, 64);
    const w = 480 / N;
    for (let i = 0; i < N; i++) {
      const a = Math.min(1, v.separate) * focusWeight((i + 0.5) / N, v.focus, v.reach);
      g.fillStyle = cols[i] || o.material.color; g.globalAlpha = 0.35 + 0.65 * Math.min(1, a * 1.5 + 0.2);
      const h = 10 + 50 * a; g.fillRect(i * w + 2, 62 - h, w - 4, h);
    }
    g.globalAlpha = 1; g.fillStyle = '#ff5d93'; g.fillRect(((v.focus + 1) / 2) * 480 - 1.5, 0, 3, 64);
  };
  draw(); ctx.onTick(draw);
  return fxCard('fx:slice', 'Slice', `${N} ${S.dir} · ${Math.round(S.separate * 100)}%`, f.on, on, rm,
    seg(null, SLICE_DIRS, () => S.dir, (v) => { S.dir = v; }),
    slider('Count', () => S.count, (v) => { S.count = Math.round(v); }, { min: 2, max: MAX_PIECES, step: 1 }),
    N < S.count ? hint(`${N} pieces while it has copies (keeps it smooth).`) : null,
    seg('Color', SLICE_COLORS, () => S.color, (v) => { S.color = v; }),
    K('separate', (get, set) => slider('Separate', get, set, { min: 0, max: 1, step: 0.01 })),
    row('', strip),
    K('focus', (get, set) => slider('Focus', get, (v) => { if (S.reach >= 0.99) S.reach = 0.15; set(v); }, { min: -1, max: 1, step: 0.01 })),
    slider('Reach', () => S.reach, (v) => { S.reach = v; }, { min: 0, max: 1, step: 0.01 }),
    hint(`Focus: where it opens (${FOCUS_LABEL[S.dir].toLowerCase()}) · Reach: how wide.`),
    more('slice',
      seg('Style', SLICE_STYLES, () => S.style, (v) => { S.style = v; }),
      slider('Float', () => S.float, (v) => { S.float = v; }, { min: 0, max: 1, step: 0.01 }),
      K('shift', (get, set) => slider('Shift', get, set, { min: -1, max: 1, step: 0.01 })),
      S.dir === 'wedges' ? null : slider('Twist', () => S.twist, (v) => { S.twist = v; }, { min: -180, max: 180, step: 1, unit: '°' }),
      slider('Angle', () => S.angle, (v) => { S.angle = v; }, { min: -90, max: 90, step: 1, unit: '°' }),
      slider('Seam', () => S.seam, (v) => { S.seam = v; }, { min: 0, max: 1, step: 0.01 }),
      slider('Burst', () => S.burst, (v) => { S.burst = v; }, { min: 0, max: 1, step: 0.01 }),
      S.burst > 0 ? seg('On', TRIGGERS, () => S.trigger, (v) => { S.trigger = v; }) : null,
      S.style === 'explode' ? btns(button('🎲 Shuffle', () => commit(() => { S.seed = (S.seed % 9973) + 1; }))) : null));
}

function effectSheet(ctx, o, sep) {
  const free = Object.entries(EFFECTS).filter(([k]) => !(o.fx || []).some((f) => f.type === k) && !(k === 'bloom' && o.shape === 'bloom'));
  ctx.openOverlay(el('div', { class: 'sheet' },
    el('h3', {}, 'Add effect'),
    free.length ? el('div', { class: 'fxlist' }, ...free.map(([k, e]) =>
      el('button', { class: 'fxitem', onclick: () => { setFold('fx:' + k, true); ctx.closeOverlay(); commit(() => { addFx(o, k); sep(); }); } },
        el('b', {}, e.icon), el('span', {}, e.label), el('small', {}, e.desc)))) : hint('Every effect is already on this object.'),
    el('h4', {}, 'Recipes'), hint('A recipe replaces this object’s effects (undo brings them back).'),
    el('div', { class: 'recipes' }, ...Object.entries(RECIPES).map(([k, r]) =>
      el('button', { class: 'recipe', title: r.desc, onclick: () => { for (const t of r.fx) setFold('fx:' + t, true); ctx.closeOverlay(); commit(() => { applyRecipe(o, k); sep(); }); } },
        el('b', {}, r.label), el('small', {}, r.desc)))),
    btns(button('Close', ctx.closeOverlay))), true);
}

// ---- Cluster: random collage pieces ----
const CL_SHAPES = ['sphere', 'box', 'torus', 'knot', 'cylinder', 'cone', 'capsule', 'gem'];
const CL_SURFACES = ['chrome', 'lacquer', 'jelly', 'iridescent', 'glass', 'rubber', 'pearl', 'oilslick', 'flesh', 'neon', 'matte'];
const CL_DETAILS = ['stripes', 'spikes', 'moire', 'scales', 'studs'];
const any = (a) => a[Math.floor(Math.random() * a.length)];
function randomPiece(p) {
  const pal = p.look.palette && p.look.palette.length >= 2 ? p.look.palette : ['#ff2d6a', '#ffd23a', '#2d5bff', '#c6ff1a', '#ff7ad0', '#1affc8'];
  const surf = any(CL_SURFACES.filter((k) => SURFACES[k])), o = newObject('shape', { shape: any(CL_SHAPES), size: Math.round((0.45 + Math.random() * 0.55) * 100) / 100,
    material: { preset: surf, color: any(pal), gloss: 0.6 + Math.random() * 0.35 } });
  o.material.detail = { kind: Math.random() < 0.35 ? any(CL_DETAILS) : 'none', scale: 3 + Math.round(Math.random() * 5), strength: 0.6 };
  return o;
}
function rerollPiece(p, o) { const r = randomPiece(p); o.material = r.material; }
const numbered = (list, from = 1) => list.map((o, i) => Object.assign(o, { name: `${o.name} ${from + i}` }));
const randomPieces = (p, n, from = 1) => numbered(Array.from({ length: n }, () => randomPiece(p)), from);

// Glue objects into a new cluster: new pieces (random shapes, uploaded models) and/or objects
// already in the scene (ids of objects or of whole clusters, which merge in).
async function makeCluster(ctx, fresh, ids = []) {
  const p = state.project, objs = ctx.world.objects;
  const picked = p.objects.filter((o) => ids.includes(o.id) || (o.cluster && ids.includes(o.cluster)));
  const take = [...picked, ...fresh].slice(0, MAX_MEMBERS), added = take.filter((o) => fresh.includes(o));
  if (take.length < 1) return;
  let x = 0, z = 0;
  if (picked.length) { x = picked.reduce((a, o) => a + o.x, 0) / picked.length; z = picked.reduce((a, o) => a + o.z, 0) / picked.length; } else if (p.objects.length) {
    let right = -Infinity; for (const o of p.objects) if (!o.hidden) right = Math.max(right, o.x + objs.footprint(o).r);
    if (Number.isFinite(right)) x = right + 1.4;
  }
  const C = newCluster({ name: `Cluster ${(p.clusters || []).length + 1}`, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
  commit((q) => {
    q.clusters = q.clusters || []; q.clusters.push(C); q.objects.push(...added);
    for (const o of take) { o.cluster = C.id; delete o.cl; }
    for (const o of q.objects) if (o.place === 'on' && take.some((t) => t.id === o.on) && !take.includes(o)) o.place = 'ground';
    tidyClusters(q); for (const c of q.clusters) if (c.id !== C.id) layoutCluster(q, objs, c);
    packCluster(q, objs, C); separate(q, objs);
  });
  await ctx.world.sync(state.project);
  quiet((q) => { const c = q.clusters.find((y) => y.id === C.id); if (c) packCluster(q, objs, c); separate(q, objs); }); // real sizes are known now
  ctx.select(C.id);
  if (picked.length + fresh.length > MAX_MEMBERS) ctx.toast(`A cluster holds up to ${MAX_MEMBERS} pieces: used the first ${MAX_MEMBERS}.`);
}
// Add pieces to a cluster that is already there.
async function addToCluster(ctx, C, fresh, ids = []) {
  const p = state.project, objs = ctx.world.objects, room = MAX_MEMBERS - membersOf(p, C).length;
  const picked = p.objects.filter((o) => ids.includes(o.id) && o.cluster !== C.id), take = [...picked, ...fresh].slice(0, Math.max(0, room));
  if (!take.length) { ctx.toast(`A cluster holds up to ${MAX_MEMBERS} pieces.`); return; }
  commit((q) => { q.objects.push(...take.filter((o) => fresh.includes(o))); for (const o of take) { o.cluster = C.id; delete o.cl; } tidyClusters(q); packCluster(q, objs, C); separate(q, objs); });
  await ctx.world.sync(state.project);
  quiet((q) => packCluster(q, objs, C)); ctx.refresh();
  if (picked.length + fresh.length > take.length) ctx.toast(`A cluster holds up to ${MAX_MEMBERS} pieces.`);
}
const takeOut = (ctx, m) => commit((q) => { const C = clusterOf(q, m), objs = ctx.world.objects; layoutCluster(q, objs, C); delete m.cluster; if (m.cl) { m.tilt = [m.cl.rx, m.cl.rz]; delete m.cl; } m.x += 0.4; tidyClusters(q); const c2 = (q.clusters || []).find((c) => c.id === C.id); if (c2) packCluster(q, objs, c2); separate(q, objs, m.id); });

// Points the pieces draw with; a lot slows a phone down.
const vertsOf = (ctx, list) => list.reduce((a, o) => { const n = ctx.world.objects.nodes.get(o.id); return a + (n ? n.meshes.reduce((b, m) => b + m.getTotalVertices(), 0) : 0); }, 0);
const HEAVY = 400000;

function pieceTile(ctx, m) {
  const col = m.material && m.material.preset !== 'original' ? m.material.color : '#9a9aa6';
  const glyph = m.kind === 'shape' ? (SHAPE_TILES.find(([k]) => k === m.shape) || [, '◆'])[1] : KIND_ICON[m.kind] || '◆';
  return el('div', { class: 'piece', title: m.name, onclick: () => ctx.select(m.id) },
    el('b', { style: { background: `linear-gradient(135deg, ${col}, color-mix(in srgb, ${col} 55%, #000))` } }, glyph),
    el('span', {}, m.name),
    el('button', { class: 'px', title: 'Take out of the cluster', onclick: (e) => { e.stopPropagation(); takeOut(ctx, m); } }, icon('x', 12)));
}

function clusterPanel(ctx, C) {
  const p = state.project, objs = ctx.world.objects, list = membersOf(p, C), out = [];
  const re = () => layoutCluster(state.project, objs, C);
  const name = el('input', { value: C.name });
  name.addEventListener('change', () => commit(() => { C.name = name.value || C.name; }));
  out.push(el('div', { class: 'objhead' }, name,
    button('Ungroup', () => { commit((q) => { ungroup(q, objs, C); }); ctx.select(null); }),
    tipBtn(icon('trash', 16), 'Delete the cluster', () => { if (!confirm(`Delete ${C.name} and its ${list.length} pieces?`)) return; commit((q) => { q.objects = q.objects.filter((x) => x.cluster !== C.id); for (const c of q.cues) if (c.objs) { delete c.objs[C.id]; for (const m of list) delete c.objs[m.id]; } tidyClusters(q); }); ctx.select(null); }, 'icon danger')));
  const SPK = { base: (c) => c.spacing, setBase: (c, v) => { c.spacing = v; re(); }, toKey: (c, v) => v, fromKey: (c, k) => k, neutral: (c) => c.spacing };
  const shapes = list.filter((m) => m.kind === 'shape'), mine = list.length - shapes.length;
  out.push(fold('cluster', 'Cluster', true, `${list.length} pieces`,
    floorPad(ctx),
    keyCtl(ctx, C, 'spacing', SPK, (get, set) => slider('Spacing', get, set, { min: -1, max: 2, step: 0.01 })),
    slider('Size', () => C.size, (v) => { const k = v / C.size; for (const m of list) m.size = Math.round(m.size * k * 1000) / 1000; C.size = v; re(); }, { min: 0.3, max: 3, step: 0.01 }),
    slider('Size mix', () => C.vary || 0, (v) => { C.vary = v; re(); }, { min: 0, max: 1, step: 0.01, def: 0 }),
    dial('Turn', () => C.turn, (v) => { C.turn = v; re(); }, { snap: () => !ctx.ui.freeTurn }),
    btns(button('🎲 Shuffle', () => commit((q) => { C.seed = Math.floor(Math.random() * 1e6); packCluster(q, objs, C); })),
      shapes.length || C.mixAll ? button('🎨 Mix surfaces', () => commit((q) => { for (const m of membersOf(q, C)) if (m.kind === 'shape' || C.mixAll) rerollPiece(q, m); })) : null),
    hint('Spacing below 0 pushes the pieces into each other (−1: all meet in the middle); above 0 they float apart. Size mix makes some pieces big and some small, so they grow through each other. Shuffle picks new sizes.'),
    more('cluster',
      slider('Height', () => C.lift, (v) => { C.lift = v; re(); }, { min: 0, max: 3, step: 0.01 }),
      seg('Spin', CL_SPINS, () => C.spin || 0, (v) => { C.spin = v; }),
      slider('Burst', () => C.burst || 0, (v) => { C.burst = v; }, { min: 0, max: 1, step: 0.01 }),
      (C.burst || 0) > 0 ? seg('On', TRIGGERS, () => C.on || 'kick', (v) => { C.on = v; }) : null,
      mine ? toggle('Mix my objects too', () => !!C.mixAll, (v) => { C.mixAll = v; }) : null,
      hint('Spin: one full turn per N bars. Burst: the pieces jump apart on each hit.' + (mine ? ' Mix surfaces leaves your own objects as they are unless “Mix my objects too” is on.' : '')))));
  const room = list.length < MAX_MEMBERS, free = p.objects.filter((x) => !x.cluster), heavy = vertsOf(ctx, list) > HEAVY;
  out.push(fold('clpieces', 'Pieces', true, `${list.length} / ${MAX_MEMBERS}`,
    el('div', { class: 'pieces' }, ...list.map((m) => pieceTile(ctx, m))),
    room ? btns(
      button('＋ Random shape', () => addToCluster(ctx, C, randomPieces(p, 1, list.length + 1))),
      fileButton('＋ Upload models', MODEL_ACCEPT, true, async (files) => { const l = await modelsFrom(ctx, files); if (l.length) addToCluster(ctx, C, l); })) : hint(`Full: a cluster holds up to ${MAX_MEMBERS} pieces.`),
    room && free.length ? el('div', { class: 'chips' }, ...free.map((x) => el('button', { class: 'chip2', onclick: () => addToCluster(ctx, C, [], [x.id]) }, '＋ ' + x.name))) : null,
    heavy ? hint('⚠ These pieces are heavy (a lot of detail). It may run slowly on a phone; fewer or simpler models help.') : null,
    hint('Tap a piece to change its surface or add effects. × takes it out.' + (room && free.length ? ' The chips glue in objects from your scene.' : ''))));
  out.push(lfoSection('obj', C.id));
  return out;
}

// ---- Models: one file, several files or a .zip; each model becomes its own object ----
const MODEL_RE = /\.(glb|gltf|obj|stl)$/i, MODEL_ACCEPT = '.obj,.mtl,.glb,.gltf,.stl,.bin,.png,.jpg,.jpeg,.webp,.zip';
const baseName = (n) => n.split(/[\\/]/).pop();
const stem = (n) => baseName(n).replace(/\.[^.]+$/, '').toLowerCase();
async function expandFiles(files) {
  const out = [];
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) { out.push({ name: f.name, blob: f }); continue; }
    const { unzipSync } = await import('fflate');
    const un = unzipSync(new Uint8Array(await f.arrayBuffer()));
    for (const [n, d] of Object.entries(un)) if (d.length && !n.startsWith('__MACOSX') && !baseName(n).startsWith('.')) out.push({ name: baseName(n), blob: new Blob([d]) });
  }
  return out;
}
// The helper files one model needs: an .obj's .mtl and its textures, a .gltf's .bin and images.
async function helpersOf(main, others) {
  const find = (n) => others.find((f) => f.name.toLowerCase() === baseName(n.trim()).toLowerCase());
  const need = new Set(others.filter((f) => stem(f.name) === stem(main.name)));
  try {
    if (/\.gltf$/i.test(main.name)) {
      const j = JSON.parse(await main.blob.text());
      for (const x of [...(j.buffers || []), ...(j.images || [])]) if (x.uri && !x.uri.startsWith('data:')) need.add(find(decodeURIComponent(x.uri)));
    } else if (/\.obj$/i.test(main.name)) {
      for (const [, lib] of (await main.blob.text()).matchAll(/^mtllib\s+(.+)$/gm)) {
        const m = find(lib); if (!m) continue; need.add(m);
        for (const [, line] of (await m.blob.text()).matchAll(/^\s*(?:map_\w+|bump|disp|norm|refl)\s+(.+)$/gim)) need.add(find(line.split(/\s+/).pop()));
      }
      for (const f of [...need]) if (f && /\.mtl$/i.test(f.name)) for (const [, line] of (await f.blob.text()).matchAll(/^\s*(?:map_\w+|bump|disp|norm|refl)\s+(.+)$/gim)) need.add(find(line.split(/\s+/).pop()));
    }
  } catch { return others; }
  need.delete(undefined);
  return [...need];
}
async function modelsFrom(ctx, files) {
  const all = await expandFiles(files), mains = all.filter((f) => MODEL_RE.test(f.name)), others = all.filter((f) => !MODEL_RE.test(f.name));
  if (!mains.length) { ctx.toast('No .glb, .gltf, .obj or .stl file found'); return []; }
  const out = [];
  for (const m of mains) {
    const extra = mains.length === 1 ? others : await helpersOf(m, others);
    const id = 'a' + uid();
    await assetSet(id, { name: m.name, files: [m, ...extra] });
    out.push(newObject('model', { asset: id, name: baseName(m.name).replace(/\.[^.]+$/, '') }));
  }
  return out;
}

// ---- Picking several objects in the Scene list ----
let pick = null; // Set of object / cluster ids while picking, else null
export const picking = () => !!pick;
export function startPick(ctx, ids = []) { pick = new Set(ids); ctx.refresh(); }
export function endPick(ctx) { pick = null; ctx.refresh(); }
// A tap in the viewer while picking: a cluster piece picks its whole cluster.
export function togglePick(ctx, id) {
  const o = state.project.objects.find((x) => x.id === id); if (!pick || !o) return;
  const k = o.cluster || o.id; if (pick.has(k)) pick.delete(k); else pick.add(k); ctx.refresh();
}
const pickedObjects = (p) => p.objects.filter((o) => pick && (pick.has(o.id) || (o.cluster && pick.has(o.cluster))));

function addSheet(ctx) {
  const add = (o) => { ctx.closeOverlay(); ctx.add(o); };
  const sheet = el('div', { class: 'sheet' },
    el('h3', {}, 'Add to scene'),
    el('h4', {}, 'Shapes'),
    el('div', { class: 'tiles icons' }, ...SHAPE_TILES.map(([s, ic]) =>
      el('button', { class: 'tile', onclick: () => add(newObject('shape', { shape: s })) }, el('b', {}, ic), el('span', {}, newObject('shape', { shape: s }).name)))),
    el('h4', {}, 'Cluster'),
    el('div', { class: 'tiles icons' },
      el('button', { class: 'tile', onclick: () => { ctx.closeOverlay(); makeCluster(ctx, randomPieces(state.project, 6)); } }, el('b', {}, '✳'), el('span', {}, 'Random cluster')),
      el('button', { class: 'tile', onclick: () => { ctx.closeOverlay(); makeCluster(ctx, randomPieces(state.project, 10)); } }, el('b', {}, '❋'), el('span', {}, 'Big random')),
      el('button', { class: 'tile', disabled: state.project.objects.length < 2, onclick: () => { ctx.closeOverlay(); ctx.select(null); startPick(ctx); ctx.toast('Tick the objects to glue, then tap Make cluster'); } }, el('b', {}, '☑'), el('span', {}, 'From my objects')),
      fileTile('⇪', 'Upload models', MODEL_ACCEPT, true, async (files) => { ctx.closeOverlay(); ctx.toast('Loading models…'); const l = await modelsFrom(ctx, files); if (l.length) makeCluster(ctx, l); })),
    hint('Pieces glued into one collage. Upload several models (or one .zip) and each becomes a piece.'),
    el('h4', {}, 'Text & images'),
    el('div', { class: 'tiles icons' },
      el('button', { class: 'tile', onclick: () => add(newObject('text', { text: 'TEXT' })) }, el('b', {}, 'T'), el('span', {}, '3D text')),
      fileTile('▣', 'Extrude PNG / SVG', 'image/png,image/svg+xml,.png,.svg', false, async (files) => {
        const id = await storeAsset(files); add(newObject('extrude', { asset: id, name: files[0].name.replace(/\.[^.]+$/, '') }));
      }),
      fileTile('▲', 'Import models', MODEL_ACCEPT, true, async (files) => {
        ctx.closeOverlay(); const l = await modelsFrom(ctx, files); if (l.length) ctx.addMany(l);
      })),
    hint('Models: .glb, .gltf, .obj (with its .mtl and textures) or .stl. Pick several at once, or one .zip of many: each becomes its own object.'),
    btns(button('Close', ctx.closeOverlay)));
  ctx.openOverlay(sheet, true);
}
function fileTile(icon, text, accept, multiple, onfiles) {
  const inp = el('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  inp.addEventListener('change', () => { if (inp.files.length) onfiles([...inp.files]); inp.value = ''; });
  return el('label', { class: 'tile' }, el('b', {}, icon), el('span', {}, text), inp);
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

// ---------- Look: mood, palette, background, floor, grade ----------
export function lookPanel(ctx) {
  const p = state.project, L = p.look, w = p.world, G = p.grade, out = [];
  const pickMood = (v) => {
    const W = MOODS[v].world, was = (MOODS[L.mood] || {}).world || {};
    if (!W.bg && PAINTED[p.world.bg] !== undefined) p.world.bg = 'gradient';
    if (!W.floor && was.floor) p.world.floor = 'gloss';
    if (!W.bgCols) delete p.world.bgCols;
    p.world.bgSpeed = W.bgSpeed ?? 1;
    L.mood = v; Object.assign(p.world, JSON.parse(JSON.stringify(W)));
    const c = MOODS[v].rig; p.emitters.forEach((e, i) => { if (e.place !== 'front') e.color = c[i % c.length]; });
  };
  const moods = Object.entries(MOODS);
  out.push(section('Mood',
    el('div', { class: 'fxlabel' }, 'Bold color'),
    tiles(moods.filter(([, m]) => m.bold), () => L.mood, pickMood),
    el('div', { class: 'fxlabel' }, 'Studio'),
    tiles(moods.filter(([, m]) => !m.bold), () => L.mood, pickMood)));
  out.push(palettePanel(ctx, p));
  out.push(colorMotionPanel(ctx, p));
  out.push(fold('bg', 'Background', true, null,
    choice(null, [['gradient', 'Gradient'], ['radial', 'Radial'], ['solid', 'Solid'], ['marble', 'Marble'], ['sky', 'Sky streaks'], ['image', 'Image']], () => w.bg, (v) => {
      w.bg = v;
      if (PAINTED[v] !== undefined && !(w.bgCols && w.bgCols.length >= 4)) w.bgCols = v === 'sky' ? ['#3fb4ff', '#0d57e0', '#ffffff', '#7ad8ff'] : paletteCols(p, w);
    }),
    ...paintedControls(p, w),
    PAINTED[w.bg] !== undefined ? null : w.bg === 'gradient' || w.bg === 'radial' ? color(w.bg === 'radial' ? 'Center' : 'Top', () => w.bgTop, (v) => { w.bgTop = v; }) : null,
    w.bg === 'image' || PAINTED[w.bg] !== undefined ? null : color(w.bg === 'solid' ? 'Color' : w.bg === 'radial' ? 'Edge' : 'Bottom', () => w.bgBottom, (v) => { w.bgBottom = v; }),
    w.bg === 'image' ? fileButton(w.bgImage ? 'Replace image…' : 'Choose image…', 'image/*', false, async (files) => {
      const id = await storeAsset(files); commit(() => { w.bgImage = id; });
    }, 'big') : null,
    ...(w.bg === 'image' && w.bgImage ? imageBgControls(p, w) : [])));
  out.push(fold('floor', 'Floor', true, null,
    seg(null, [['none', 'None'], ['gloss', 'Gloss'], ['matte', 'Matte'], ['mirror', 'Mirror'], ['cyc', 'Cyc']], () => w.floor, (v) => { w.floor = v; }),
    w.floor === 'none' ? null : color('Floor color', () => w.floorColor, (v) => { w.floorColor = v; })));
  const setG = (k) => (v) => { G[k] = v; G.look = 'custom'; };
  out.push(fold('grade', 'Grade', true, GRADES[G.look] ? GRADES[G.look].label : 'Custom',
    el('div', { class: 'chips' }, ...Object.entries(GRADES).map(([k, g]) =>
      el('button', { class: 'chip2' + (G.look === k ? ' on' : ''), onclick: () => commit(() => { Object.assign(G, g.v, { look: k }); }) }, g.label))),
    slider('Exposure', () => G.exposure, setG('exposure'), { min: -1, max: 1, step: 0.01 }),
    slider('Contrast', () => G.contrast, setG('contrast'), { min: 0.6, max: 1.6, step: 0.01, def: 1 }),
    slider('Saturation', () => G.saturation, setG('saturation'), { min: -100, max: 60, step: 1 }),
    more('grade',
      slider('Warmth', () => G.warmth, setG('warmth'), { min: -1, max: 1, step: 0.01 }),
      slider('Vignette', () => G.vignette, setG('vignette'), { min: 0, max: 1, step: 0.01, def: 0.15 }),
      slider('Grain', () => G.grain, setG('grain'), { min: 0, max: 1, step: 0.01, def: 0 }))));
  out.push(lfoSection('look'));
  return out;
}

// Palette: filter chips (Bold · Classic · Mine), then the colors as swatch strips.
let palGroup = null;
function palettePanel(ctx, p) {
  const cur = findPalette(p.look.palette), mine = myPalettes();
  const group = palGroup || (cur && cur.group) || 'bold';
  const groups = [...PALETTE_GROUPS.map(([k, l]) => [k, l]), ['mine', `Mine${mine.length ? ' ' + mine.length : ''}`]];
  const pick = (cols) => commit(() => applyPalette(p, cols));
  const strip = (key, label, cols, del) => el('button', { class: 'pal' + (cur && cur.key === key ? ' on' : ''), title: label, onclick: () => pick(cols) },
    el('i', { style: { background: swatchCSS(cols) } }), el('span', {}, label),
    del ? el('b', { class: 'pal-x', title: 'Delete this palette', onclick: (e) => { e.stopPropagation(); removeMyPalette(key); ctx.refresh(); } }, '✕') : null);
  const items = group === 'mine' ? mine.map((m) => strip(m.id, m.label, m.colors, true))
    : Object.entries(PALETTE_GROUPS.find(([k]) => k === group)[2]).map(([k, v]) => strip(k, v.label, v.colors));
  const saveCur = p.look.palette && cur && !cur.group;
  return fold('palette', 'Palette', false, cur ? cur.label : '',
    el('div', { class: 'chips' }, ...groups.map(([k, l]) => el('button', { class: 'chip2' + (group === k ? ' on' : ''), onclick: () => { palGroup = k; ctx.refresh(); } }, l))),
    items.length ? el('div', { class: 'pals' }, ...items) : hint('Palettes you make from images land here.'),
    group === 'mine' && saveCur ? button('＋ Save the current colors', () => { addMyPalette(p.look.palette); ctx.refresh(); }) : null,
    fileButton('🖼 Palette from image…', 'image/*', false, async ([f]) => {
      try {
        const cols = await paletteFromImage(f), name = f.name.replace(/\.[^.]+$/, '').slice(0, 18);
        addMyPalette(cols, name); palGroup = 'mine'; pick(cols);
      } catch (e) { alert('Could not read that image: ' + e.message); }
    }, 'big'),
    hint('Recolors objects, background, floor and lights in one go.'));
}

// Color motion: colors drift through the palette or around the color wheel. Mode and speed key per cue.
function colorMotionPanel(ctx, p) {
  const C = p.look.cm, c = activeCue();
  const keyed = (k, r) => {
    if (!c) return r;
    const anim = isLookKeyed(p, k), here = !!(c.look && k in c.look);
    return keyButton(r, here ? 'here' : anim ? 'other' : null, () => {
      const v = lookValue(p, k, c.t);
      commit(() => { if (here) { delete c.look[k]; if (!Object.keys(c.look).length) delete c.look; } else c.look = { ...c.look, [k]: v }; });
      ctx.setTime(c.t);
    });
  };
  const val = (k) => (isLookKeyed(p, k) && c ? lookValue(p, k, c.t) : C[k]);
  const put = (k) => (v) => {
    if (isLookKeyed(p, k) && c) { if (Math.abs(state.t - c.t) > 1e-3) ctx.setTime(c.t); c.look = { ...c.look, [k]: v }; } else C[k] = v;
  };
  const mode = val('mode'), anyOn = mode !== 'off' || isLookKeyed(p, 'mode');
  const note = mode === 'off' ? (anyOn ? 'keyed' : 'Off') : `${CM_MODES.find(([k]) => k === mode)[1]} · ${val('bars')} bar${val('bars') > 1 ? 's' : ''}`;
  return lit(fold('cmotion', 'Color motion', true, note,
    keyed('mode', seg('Mode', CM_MODES, () => mode, put('mode'))),
    anyOn ? keyed('bars', seg('Cycle', CM_BARS.map((b) => [b, String(b)]), () => val('bars'), put('bars'))) : null,
    anyOn ? el('div', { class: 'chips' }, ...CM_PARTS.map(([k, l]) =>
      el('button', { class: 'chip2' + (C[k] !== false ? ' on' : ''), onclick: () => commit(() => { C[k] = C[k] === false; }) }, l))) : null,
    mode === 'off' ? null : hint(mode === 'hue' ? 'One turn of the color wheel per cycle.' : 'One loop through the palette per cycle.')), mode !== 'off');
}

// ---------- Light ----------
let openEmitter = 0; // which emitter row is open
export function lightPanel(ctx) {
  const p = state.project, L = p.look, rig = p.rig, out = [];
  out.push(section('Setups',
    tiles(Object.entries(SETUPS), () => null, (v) => {
      const mc = (MOODS[L.mood] || MOODS.studio).rig;
      p.emitters = SETUPS[v].make(mc.length > 1 ? mc : [...mc, '#7aa8ff']);
      Object.assign(L, { brightness: 1, rim: 1, ambient: 1 }, SETUPS[v].look);
      if (SETUPS[v].world) Object.assign(p.world, SETUPS[v].world);
      openEmitter = 0;
    })));
  out.push(section('Emitters',
    p.emitters.length ? toggle('Show glows', () => rig.glows !== false, (v) => { rig.glows = v; }) : null,
    p.emitters.length && rig.glows === false ? hint('Glows hidden: the lights still shine on everything.') : null,
    ...emitterRows(p),
    p.emitters.length < MAX_EMITTERS ? btns(button('＋ Add emitter', () => commit(() => {
      const c = (MOODS[L.mood] || MOODS.studio).rig; p.emitters.push(newEmitter({ color: c[p.emitters.length % c.length], path: 'orbit', place: 'side' }));
      openEmitter = p.emitters.length - 1;
    }))) : null));

  // rhythm: belongs to the cue playing now (or the whole song without cues)
  const cue = sortedCues(p).filter((c) => c.t <= state.t + 1e-3).pop() || sortedCues(p)[0];
  const R = cue ? (cue.rhythm || rig.base) : rig.base;
  const setR = (fn) => (v) => { if (cue && !cue.rhythm) cue.rhythm = { ...rig.base }; fn(cue ? cue.rhythm : rig.base, v); };
  out.push(fold('rhythm', 'Rhythm', true, cue ? `cue ${cue.name}` : 'whole song',
    el('div', { class: 'chips' }, ...RHYTHMS.map(([k, l]) =>
      el('button', { class: 'chip2' + (R.mode === k ? ' on' : ''), onclick: () => commit(() => setR((r, v) => { r.mode = v; })(k)) }, l))),
    hint(RHYTHM_HINT[R.mode] + (cue ? ' Each cue has its own rhythm.' : '')),
    ['hold', 'off', 'build'].includes(R.mode) ? null : seg('On', TRIGGERS, () => R.trigger, setR((r, v) => { r.trigger = v; })),
    R.mode === 'off' ? null : slider('Level', () => R.level, setR((r, v) => { r.level = v; }), { min: 0, max: 1.5, step: 0.01 }),
    more('rhythm',
      slider('Snap ↔ Glow', () => rig.glow, (v) => { rig.glow = v; }, { min: 0, max: 1, step: 0.01 }),
      toggle('Flash-safe', () => rig.flashSafe, (v) => { rig.flashSafe = v; }),
      hint('Flash-safe keeps flashes to 3 per second or slower.'))));
  out.push(fold('key', 'Key light & shadows', false, L.shadows === false ? 'no shadows' : '',
    slider('Brightness', () => L.brightness, (v) => { L.brightness = v; }, { min: 0, max: 2, step: 0.01 }),
    slider('Ambient', () => L.ambient ?? 1, (v) => { L.ambient = v; }, { min: 0, max: 1.6, step: 0.01, def: 1 }),
    toggle('Shadows', () => L.shadows !== false, (v) => { L.shadows = v; }),
    L.shadows === false ? null : slider('Shadow strength', () => L.shadow ?? 1, (v) => { L.shadow = v; }, { min: 0, max: 1, step: 0.01 }),
    more('key',
      dial('Direction', () => L.keyAngle, (v) => { L.keyAngle = v; }, { snap: () => false }),
      slider('Height', () => L.keyHeight, (v) => { L.keyHeight = v; }, { min: 10, max: 85, step: 1, unit: '°' }),
      slider('Rim light', () => L.rim, (v) => { L.rim = v; }, { min: 0, max: 2, step: 0.01 }),
      slider('Softness', () => L.softness, (v) => { L.softness = v; }, { min: 0, max: 1, step: 0.01 }))));
  out.push(lit(fold('air', 'Haze', false, rig.haze > 0.001 ? rig.haze.toFixed(2) : 'off',
    slider('Haze', () => rig.haze, (v) => { rig.haze = v; }, { min: 0, max: 1, step: 0.01, def: 0 })), rig.haze > 0.001));
  out.push(lfoSection('light'));
  return out;
}

// One compact row per emitter; tap a row to open its settings.
function emitterRows(p) {
  if (!p.emitters.length) return [hint('No emitters. Pick a setup above or add one.')];
  if (openEmitter >= p.emitters.length) openEmitter = -1;
  const out = [];
  p.emitters.forEach((e, i) => {
    const on = i === openEmitter;
    out.push(el('div', { class: 'emrow' + (on ? ' on' : ''), onclick: () => { openEmitter = on ? -1 : i; commit(() => {}); } },
      el('i', { class: 'dot', style: { background: e.color, color: e.color } }),
      el('span', {}, `${label(PLACES, e.place)} · ${label(PATHS, e.path)}`),
      el('small', {}, e.power.toFixed(1))));
    if (!on) return;
    out.push(el('div', { class: 'embody' },
      choice(null, PLACES, () => e.place, (v) => { e.place = v; }),
      color('Color', () => e.color, (v) => { e.color = v; }),
      slider('Brightness', () => e.power, (v) => { e.power = v; }, { min: 0, max: 3, step: 0.01 }),
      choice('Path', PATHS, () => e.path, (v) => { e.path = v; }),
      e.path === 'still' ? null : slider('Speed', () => e.speed, (v) => { e.speed = v; }, { min: -3, max: 3, step: 0.05 }),
      seg('Glow', EMIT_GLOWS, () => e.glow || 'soft', (v) => { e.glow = v; }),
      more('emitter',
        slider('Size', () => e.size, (v) => { e.size = v; }, { min: 0.3, max: 3, step: 0.01 }),
        dial('Angle', () => e.angle, (v) => { e.angle = v; }, { snap: () => false }),
        hint(PATH_HINT[e.path])),
      btns(
        p.emitters.length < MAX_EMITTERS ? button('Duplicate', () => commit(() => { p.emitters.splice(i + 1, 0, { ...e, id: uid(), angle: (e.angle + 90) % 360 }); openEmitter = i + 1; })) : null,
        button('Remove', () => commit(() => { p.emitters.splice(i, 1); openEmitter = -1; }), 'danger'))));
  });
  return out;
}

function eventSections(ctx) {
  const p = state.project, e = selectedEvent(), out = [];
  out.push(lit(fold('events', 'Light events', !!p.lightEvents.length, p.lightEvents.length ? String(p.lightEvents.length) : '',
    el('div', { class: 'chips' }, ...EVENT_TYPES.map(([k, l]) => el('button', { class: 'chip2', onclick: () => ctx.addEvent(k) }, '＋ ' + l))),
    hint('Added at the playhead. Drag them on the timeline; drag the right edge to lengthen.'),
    p.lightEvents.length ? el('div', { class: 'layers' }, ...[...p.lightEvents].sort((a, b) => a.t - b.t).map((x) =>
      el('div', { class: 'layer' + (x.id === state.ev ? ' on' : ''), onclick: () => { ctx.selectEvent(x.id); ctx.setTime(x.t); } },
        el('i', { style: { color: x.type === 'blackout' ? '#666' : x.color } }, '■'),
        el('span', {}, `${fmtTime(x.t)}  ${EVENT_LABEL[x.type]}`), el('small', {}, POS_LABEL[x.pos])))) : null), p.lightEvents.length > 0));
  if (!e) return out;
  const bpm = p.song ? p.song.bpm : 120, beat = 60 / bpm;
  out.push(section(`Event · ${EVENT_LABEL[e.type]} at ${fmtTime(e.t)}`,
    select('Type', EVENT_TYPES, () => e.type, (v) => { e.type = v; }),
    e.type === 'blackout' ? null : seg('Where', POSITIONS, () => e.pos, (v) => { e.pos = v; }),
    slider('Length', () => e.dur / beat, (v) => { e.dur = Math.max(0.05, v * beat); }, { min: 0.25, max: 32, step: 0.25, unit: ' beats' }),
    e.type === 'blackout' ? null : color('Color', () => e.color, (v) => { e.color = v; }),
    slider(e.type === 'blackout' ? 'Darkness' : 'Intensity', () => e.intensity, (v) => { e.intensity = v; }, { min: 0, max: e.type === 'blackout' ? 1 : 2, step: 0.01 }),
    e.type === 'burst' ? seg('Rate', [[1, '1/4'], [2, '1/8'], [4, '1/16']], () => e.rate, (v) => { e.rate = v; }) : null,
    e.type === 'hits' ? seg('On', TRIGGERS.slice(0, 4), () => e.trigger, (v) => { e.trigger = v; }) : null,
    more('event',
      slider('Start', () => e.t, (v) => { e.t = v; }, { min: 0, max: duration(p), step: 0.01, unit: ' s' }),
      slider('Softness', () => e.soft, (v) => { e.soft = v; }, { min: 0, max: 1, step: 0.01 })),
    btns(button('Duplicate', () => ctx.duplicateEvent()), button('Delete', () => ctx.deleteEvent(), 'danger'))));
  return out;
}
const EVENT_LABEL = Object.fromEntries(EVENT_TYPES);
const POS_LABEL = { front: 'front', back: 'behind', rig: 'all' };

// Speed of the cue's move: synced moves loop once every N bars; the rest (and Free) use a speed.
function moveControls(c) {
  if (c.move === 'none') return [];
  if (!SYNCED[c.move]) return [slider('Speed', () => c.speed, (v) => { c.speed = v; }, { min: -3, max: 3, step: 0.05 })];
  const free = !(c.bars > 0);
  return [
    seg('Cycle', CYCLES, () => c.bars || 0, (v) => { c.bars = v; }),
    free ? slider('Speed', () => c.speed, (v) => { c.speed = v; }, { min: -3, max: 3, step: 0.05 }) : seg('Way', DIRS[c.move], () => c.dir || 1, (v) => { c.dir = v; }),
    !free && c.move === 'vertigo' ? slider('Depth', () => c.depth, (v) => { c.depth = v; }, { min: 0, max: 1, step: 0.01 }) : null,
    !free && c.move === 'vertigo' ? seg('Style', VSTYLES, () => c.vstyle || 'breathe', (v) => { c.vstyle = v; }) : null,
    free ? hint('Free: its own speed, not tied to the song.') : hint(CYCLE_HINT[c.move] + ' Bars follow the song tempo.'),
  ];
}

// Image background: how it is built around the scene, how it lights it, how it moves.
function imageBgControls(p, w) {
  const b = w.bgBuild || 'surround';
  return [
    seg('Build as', BUILDS, () => b, (v) => { w.bgBuild = v; }),
    hint(BUILD_HINT[b]),
    slider('Brightness', () => w.bgDim ?? 1, (v) => { w.bgDim = v; }, { min: 0, max: 1.5, step: 0.01, def: 1 }),
    slider('Blur', () => w.bgBlur ?? 0.15, (v) => { w.bgBlur = v; }, { min: 0, max: 1, step: 0.01, def: 0.15 }),
    toggle('Light from image', () => w.bgLight !== false, (v) => { w.bgLight = v; }),
    more('bgimg',
      b === 'flat' ? null : dial('Turn', () => w.bgTurn || 0, (v) => { w.bgTurn = v; }),
      slider(b === 'flat' ? 'Drift' : 'Spin', () => w.bgDrift || 0, (v) => { w.bgDrift = v; }, { min: b === 'flat' ? 0 : -20, max: 20, step: 0.1, unit: b === 'flat' ? '' : '°/s', def: 0 }),
      slider('Pulse on kick', () => w.bgPulse || 0, (v) => { w.bgPulse = v; }, { min: 0, max: 1, step: 0.01, def: 0 }),
      slider('Haze', () => p.rig.haze, (v) => { p.rig.haze = v; }, { min: 0, max: 1, step: 0.01, def: 0 }),
      b === 'backdrop' ? null : toggle('Floor matches the image', () => w.bgFloor !== false, (v) => { w.bgFloor = v; }),
      hint('Light from image: shiny objects reflect the picture and take on its colors. Haze melts the floor into the picture.')),
  ];
}

// ---------- Camera: cues, the camera of the cue being edited, automation ----------
const TRANS_LABEL = { glide: 'glide', cut: 'cut', push: 'push' };
const nearestHeight = (e) => HEIGHTS.reduce((a, b) => (Math.abs(b[2] - e) < Math.abs(a[2] - e) ? b : a))[0];

// Auto camera: one button that writes a whole camera sequence from the song.
function autoCamera(ctx, open) {
  const p = state.project, st = p.cam.auto || 'flow', made = p.cues.length > 0 && p.cues.every((c) => c.auto);
  return fold('autocam', 'Auto camera', open, made ? label(AUTO_STYLES, st) : '',
    seg('Style', AUTO_STYLES, () => st, (v) => { p.cam.auto = v; }),
    btns(button(made ? '🎲 Another take' : '✨ Make camera moves', () => ctx.autoCues(p.cam.auto || 'flow'), 'primary'),
      made ? button('Clear', () => commit((q) => { q.cues = []; }), 'danger') : null),
    hint(AUTO_HINT[st] + (p.song ? ' It follows the song’s energy: intro, builds, drops, breaks.' : ' No song yet, so it uses a typical song shape; add a song for moves that follow the music.') + ' Then tweak any cue, or press again for another take.'));
}

export function cameraPanel(ctx) {
  const p = state.project, cues = sortedCues(p), out = [];
  const c = selectedCue() || cues.filter((q) => q.t <= state.t + 1e-3).pop() || null;
  out.push(autoCamera(ctx, !cues.length || cues.every((q) => q.auto)));
  if (!c) {
    out.push(section('Shot',
      el('div', { class: 'chips' }, ...SHOTS.map(([, l, v]) =>
        el('button', { class: 'chip2', onclick: () => { ctx.addCue(); const q = selectedCue(); if (q) commit(() => Object.assign(q, v)); } }, l))),
      hint('Pick a shot to start: it adds a cue at the playhead. All cues are listed in the Song tab.')));
    out.push(lfoSection('cam'));
    return out;
  }
  out.push(section(null,
    el('div', { class: 'cuehead' }, el('b', {}, c.name), el('span', {}, fmtTime(c.t)), el('span', { class: 'grow' }),
      button('◀', () => ctx.stepCue(-1)), button('▶', () => ctx.stepCue(1))),
    seg('Arrive by', TRANSITIONS, () => c.trans, (v) => { c.trans = v; }),
    more('cue',
      textInput('Name', () => c.name, (v) => { c.name = v || c.name; }),
      slider('Time', () => c.t, (v) => { c.t = snapTime(p, v); }, { min: 0, max: duration(p), step: 0.01, unit: ' s' }),
      btns(button('Duplicate', () => ctx.duplicateCue()), button('Delete cue', () => ctx.deleteCue(), 'danger')))));
  out.push(section('Shot',
    el('div', { class: 'chips' }, ...SHOTS.map(([, l, v]) =>
      el('button', { class: 'chip2', onclick: () => commit(() => Object.assign(c, v)) }, l)))));
  const focusOpts = [['scene', 'Whole scene'], ...p.objects.filter((o) => !o.hidden).map((o) => [o.id, o.name])];
  out.push(fold('camera', 'Camera', true, `${label(LENS_LIST, c.lens)}${c.roll ? ` · roll ${Math.round(c.roll)}°` : ''}`,
    choice('Lens', LENS_LIST, () => c.lens, (v) => { c.lens = v; }),
    choice('Height', HEIGHTS.map(([k, l]) => [k, l]), () => nearestHeight(c.elev), (v) => { c.elev = HEIGHTS.find((h) => h[0] === v)[2]; }),
    slider('Distance', () => c.dist, (v) => { c.dist = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Roll', () => c.roll, (v) => { c.roll = v; }, { min: -180, max: 180, step: 1, unit: '°' }),
    more('camera',
      select('Look at', focusOpts, () => (focusOpts.some(([v]) => v === c.focus) ? c.focus : 'scene'), (v) => { c.focus = v; }),
      dial('Side', () => c.az, (v) => { c.az = v; }, { snap: () => !ctx.ui.freeTurn }),
      slider('Height', () => c.elev, (v) => { c.elev = v; }, { min: ELEV_MIN, max: ELEV_MAX, step: 1, unit: '°' }),
      slider('Look up', () => c.tilt, (v) => { c.tilt = v; }, { min: -40, max: 40, step: 1, unit: '°' }),
      hint('Drag in the viewer to change Side and Height.'))));
  out.push(fold('move', 'Move', true, label(MOVES, c.move) + (SYNCED[c.move] && c.bars > 0 ? ` · ${c.bars} bar${c.bars > 1 ? 's' : ''}` : ''),
    choice(null, MOVES, () => c.move, (v) => { c.move = v; }),
    c.move === 'none' ? null : hint(MOVE_HINT[c.move] || ''),
    ...moveControls(c)));
  const F = c.fx, active = ['zoom', 'roll', 'shake', 'cuts'].filter((k) => F[k] > 0).length + (c.stutter ? 1 : 0);
  const gl = F.glitch && F.glitch !== 'none';
  out.push(lit(fold('fx', 'FX', false, [gl ? label(GLITCHES, F.glitch) : '', active ? `${active} on the beat` : ''].filter(Boolean).join(' · '),
    choice('Glitch', GLITCHES, () => F.glitch || 'none', (v) => { F.glitch = v; }),
    ...(gl ? glitchControls(F) : []),
    el('div', { class: 'fxlabel' }, 'On the beat'),
    seg('On', TRIGGERS, () => F.on, (v) => { F.on = v; }),
    slider('Zoom punch', () => F.zoom, (v) => { F.zoom = v; }, { min: 0, max: 1, step: 0.01 }),
    slider('Shake', () => F.shake, (v) => { F.shake = v; }, { min: 0, max: 1, step: 0.01 }),
    more('beatfx',
      slider('Roll kick', () => F.roll, (v) => { F.roll = v; }, { min: 0, max: 1, step: 0.01 }),
      slider('Beat cuts', () => F.cuts, (v) => { F.cuts = v; }, { min: 0, max: 1, step: 0.01 }),
      seg('Stutter', STUTTERS, () => c.stutter, (v) => { c.stutter = v; }))), gl || active > 0));
  out.push(lfoSection('cam'));
  return out;
}

// Datamosh / Kaleido: amount and layer first, the rest of each effect's own controls under More.
function glitchControls(F) {
  const mosh = F.glitch !== 'kaleido';
  return [
    hint(GLITCH_HINT[mosh ? 'mosh' : 'kaleido']),
    seg('Layer', LAYERS, () => F.layer || 'behind', (v) => { F.layer = v; }),
    slider(mosh ? 'Hold' : 'Amount', () => F.gamt, (v) => { F.gamt = v; }, { min: 0, max: 1, step: 0.01 }),
    mosh ? choice('Drift', MOSH_DIRS, () => F.dir || 'right', (v) => { F.dir = v; }) : slider('Mirrors', () => F.seg, (v) => { F.seg = Math.round(v); }, { min: 3, max: 12, step: 1 }),
    mosh ? seg('Reset on', MOSH_RESETS, () => F.reset || 'bar', (v) => { F.reset = v; }) : seg('Spin', KSPINS, () => F.kspin ?? 4, (v) => { F.kspin = v; }),
    more('glitch-' + (mosh ? 'mosh' : 'kal'),
      mosh ? seg('Blocks', MOSH_BLOCKS, () => F.block || 16, (v) => { F.block = v; }) : slider('Zoom', () => F.kzoom, (v) => { F.kzoom = v; }, { min: 0.3, max: 2.5, step: 0.01 }),
      hint(LAYER_HINT[F.layer || 'behind'] + (mosh ? ' Hold: how long the smear lasts. Reset: when the picture snaps clean.' : ' Spin: one turn per N bars.'))),
  ];
}

// A small drawing of one LFO's wave over two cycles.
function wavePreview(l) {
  const c = el('canvas', { class: 'wave', width: 240, height: 40 }), g = c.getContext('2d');
  g.strokeStyle = '#ff5d93'; g.lineWidth = 2; g.beginPath();
  for (let x = 0; x <= 240; x++) {
    const y = 20 - 15 * wave({ ...l, sync: false, hz: 1 }, (x / 240) * 2, {}) * Math.min(1, Math.abs(l.depth) + 0.15) * Math.sign(l.depth || 1);
    if (x) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  return c;
}

// LFOs: settings that move by themselves, in time with the song. Each tab shows its own; on the
// Objects tab, only the selected object's.
const LFO_HINT = {
  obj: 'Make this object move by itself in time with the song: a pulsing size, a sway, a color shift.',
  look: 'Make the colors move by themselves: a hue shift, breathing exposure, a pumping vignette.',
  light: 'Make the lights move by themselves: a key light sweeping around, emitters pulsing.',
  cam: 'Make the camera move by itself: a slow roll, a breathing zoom, a drifting height.',
};
function lfoSection(tab, objId = null) {
  const p = state.project, targets = lfoTargets(p, tab, objId);
  const pre = objId && objId.startsWith('cl') && (p.clusters || []).some((C) => C.id === objId) ? 'cl' : 'obj';
  const mine = p.lfos.filter((l) => lfoTab(l.target) === tab && (!objId || l.target.startsWith(`${pre}.${objId}.`)));
  const items = mine.map((l, i) => {
    const known = targets.some(([v]) => v === l.target);
    return el('div', { class: 'embody' },
      select(`LFO ${i + 1}`, known ? targets : [[l.target, '(removed)'], ...targets], () => l.target, (v) => { l.target = v; }),
      choice(null, SHAPES, () => l.shape, (v) => { l.shape = v; }),
      wavePreview(l),
      l.sync ? choice('Cycle', RATES, () => l.beats, (v) => { l.beats = v; })
        : slider('Speed', () => l.hz, (v) => { l.hz = v; }, { min: 0.02, max: 8, step: 0.01, unit: ' Hz' }),
      slider('Depth', () => l.depth, (v) => { l.depth = v; }, { min: -1, max: 1, step: 0.01 }),
      more('lfo',
        seg('Timing', [[true, 'Beat sync'], [false, 'Free']], () => l.sync, (v) => { l.sync = v; }),
        slider('Phase', () => l.phase, (v) => { l.phase = v; }, { min: 0, max: 1, step: 0.01, def: 0 })),
      btns(button('Remove', () => commit(() => { p.lfos.splice(p.lfos.indexOf(l), 1); }), 'danger')));
  });
  const first = objId ? (pre === 'cl' ? `cl.${objId}.spacing` : `obj.${objId}.size`) : TAB_DEFAULT[tab];
  return lit(fold('lfos-' + tab, 'LFOs', false, mine.length ? String(mine.length) : '',
    mine.length ? null : hint(LFO_HINT[tab]),
    ...items,
    mine.length < MAX_LFOS && targets.length ? btns(button('＋ Add LFO', () => commit(() => { p.lfos.push(newLfo({ target: first })); }))) : null), mine.length > 0);
}

// ---------- Song: the music, tempo, cues and light events (and on phone, the timeline) ----------
export function songPanel(ctx) {
  const p = state.project, s = p.song, rig = p.rig, out = [];
  const songBtn = (text, cls) => fileButton(text, 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac', false, (f) => ctx.loadSong(f[0]), cls);
  if (!s) {
    out.push(section('Music', btns(songBtn('Add song', 'primary big')), hint('MP3, WAV or M4A. The video length follows the song.'),
      slider('Length', () => p.length, (v) => { p.length = v; }, { min: 4, max: 180, step: 1, unit: ' s' })));
  } else {
    out.push(section('Music',
      row('File', el('span', { class: 'val' }, s.name)),
      row('Length', el('span', { class: 'val' }, fmtTime(s.duration))),
      audio.buffer ? null : hint('Song file is missing on this device. Add it again.'),
      btns(songBtn('Replace'), button('Remove', () => ctx.removeSong(), 'danger'))));
    out.push(section('Tempo',
      slider('BPM', () => s.bpm, (v) => { s.bpm = v; }, { min: 60, max: 200, step: 0.1 }),
      btns(
        button('Detect', () => { const r = detectTempo(); if (r) commit(() => Object.assign(s, r)); }),
        button('×2', () => commit(() => { s.bpm = Math.min(240, s.bpm * 2); })),
        button('÷2', () => commit(() => { s.bpm = Math.max(40, s.bpm / 2); }))),
      hint('The bar lines on the timeline should land on the kicks.'),
      more('tempo', slider('First beat', () => s.offset, (v) => { s.offset = v; }, { min: 0, max: Math.min(4, 240 / s.bpm), step: 0.001, unit: ' s' }))));
    out.push(fold('hits', 'Hit detection', false, null,
      slider('Kick', () => rig.sens.kick, (v) => { rig.sens.kick = v; }, { min: 0, max: 1, step: 0.01 }),
      slider('Snare', () => rig.sens.snare, (v) => { rig.sens.snare = v; }, { min: 0, max: 1, step: 0.01 }),
      slider('Hats', () => rig.sens.hats, (v) => { rig.sens.hats = v; }, { min: 0, max: 1, step: 0.01 }),
      hint('Higher catches quieter hits. The ticks on the timeline show what reacts.')));
  }
  const cues = sortedCues(p), c = selectedCue() || cues.filter((q) => q.t <= state.t + 1e-3).pop() || null;
  out.push(lit(fold('cues', 'Cues', true, cues.length ? String(cues.length) : '',
    cues.length ? el('div', { class: 'layers' }, ...cues.map((q) =>
      el('div', { class: 'layer' + (c && q.id === c.id ? ' on' : ''), onclick: () => { ctx.selectCue(q.id); ctx.setTime(q.t); } },
        el('i', {}, '◆'), el('span', {}, `${fmtTime(q.t)}  ${q.name}`), el('small', {}, `${label(MOVES, q.move || 'none') === 'None' ? '' : label(MOVES, q.move) + ' · '}${TRANS_LABEL[q.trans]}`)))) :
      hint('Each cue is a camera setup at a point in the song; the camera travels from cue to cue. Edit a cue’s camera in Motion.'),
    btns(
      button('◆ Add cue here', () => ctx.addCue(), 'primary'),
      button('✨ Auto camera', () => ctx.autoCues()),
      cues.length ? button('Clear all', () => { if (confirm('Remove all cues?')) commit((q) => { q.cues = []; }); }, 'danger') : null),
    more('cues',
      seg('Snap', [['bar', 'Bar'], ['beat', 'Beat'], ['off', 'Off']], () => p.cam.snap, (v) => { p.cam.snap = v; }),
      slider('Drift', () => p.cam.drift, (v) => { p.cam.drift = v; }, { min: 0, max: 8, step: 0.1, unit: '°/s' }),
      toggle('Loop', () => p.cam.loop, (v) => { p.cam.loop = v; }))), cues.length > 0));

  out.push(...eventSections(ctx));
  return out;
}

// ---------- Export ----------
const EXPORT_PRESETS = {
  reel: { label: '📱 Reel / TikTok', v: { aspect: '9:16', res: 1080, fps: 30, mode: 'fast' } },
  youtube: { label: '▶ YouTube', v: { aspect: '16:9', res: 1080, fps: 30, mode: 'fast' } },
  post: { label: '◻ Square', v: { aspect: '1:1', res: 1080, fps: 30, mode: 'fast' } },
  portrait: { label: '▯ 4:5', v: { aspect: '4:5', res: 1080, fps: 30, mode: 'fast' } },
  draft: { label: '⚡ Quick draft', v: { res: 360, fps: 24, mode: 'fast' } },
  final: { label: '✨ Final', v: { res: 1080, fps: 30, mode: 'hyper' } },
};

export function exportPanel(ctx) {
  const p = state.project, e = p.export;
  const rg = exportRange(p);
  const info = el('div', { class: 'hint' }, `${fmtTime(rg.from)}–${fmtTime(rg.to)} · ${e.res}p · ${e.fps} fps · ${e.mode === 'hyper' ? 'Hyperreal' : 'Fast'}`);
  const cues = sortedCues(p);
  const rangeOpts = [['all', 'Whole song'], ...cues.map((c, i) => [c.id, `${c.name} → ${i + 1 < cues.length ? cues[i + 1].name : 'end'} (${fmtTime(c.t)})`])];
  const isP = (k) => Object.entries(EXPORT_PRESETS[k].v).every(([a, b]) => (a === 'aspect' ? p.aspect : e[a]) === b);
  return [
    section('Preset',
      el('div', { class: 'chips' }, ...Object.entries(EXPORT_PRESETS).map(([k, x]) =>
        el('button', { class: 'chip2' + (isP(k) ? ' on' : ''), onclick: () => commit(() => { for (const [a, b] of Object.entries(x.v)) { if (a === 'aspect') p.aspect = b; else e[a] = b; } }) }, x.label)))),
    section(null, info,
      btns(
        button('Render video', () => ctx.renderVideo(), 'primary'),
        button('Save still', () => ctx.renderStill()),
        button('Estimate time', async () => { info.textContent = 'Measuring…'; const r = await ctx.estimate(); info.textContent = `${r.w}×${r.h} · ${r.frames} frames · about ${fmtDur(r.seconds)}`; }))),
    fold('output', 'Output', false, `${e.res}p · ${p.aspect}`,
      seg('Quality', [['fast', '⚡ Fast'], ['hyper', '✨ Hyperreal']], () => e.mode, (v) => { e.mode = v; }),
      hint(e.mode === 'fast' ? 'Fast renders in about real time.' : 'Hyperreal: soft shadows and supersampling. Much slower.'),
      e.mode === 'hyper' ? toggle('Motion blur', () => e.blur, (v) => { e.blur = v; }) : null,
      seg('Resolution', RESOLUTIONS.map((r) => [r, r + 'p']), () => e.res, (v) => { e.res = v; }),
      seg('Frame rate', FPS.map((f) => [f, String(f)]), () => e.fps, (v) => { e.fps = v; }),
      seg('Aspect', Object.keys(ASPECTS).map((a) => [a, a]), () => p.aspect, (v) => { p.aspect = v; }),
      cues.length ? select('Range', rangeOpts, () => (rangeOpts.some(([v]) => v === e.range) ? e.range : 'all'), (v) => { e.range = v; }) : null,
      p.song ? toggle('Include song', () => e.audio, (v) => { e.audio = v; }) : null,
      btns(button('Peek Hyperreal (this frame)', () => ctx.peek()))),
  ];
}

export const PANELS = { scene: objectsPanel, style: lookPanel, light: lightPanel, motion: cameraPanel, song: songPanel };
