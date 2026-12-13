// Project state: plain JSON, autosaved; undo/redo by snapshots.
import { ARRAY_PARAMS, OBJECT_PARAMS, MATERIAL_PARAMS, LIGHT_PARAMS, WORLD_PARAMS, SHOT_COMMON, SHOT_TYPES, defaults } from './params.js';
import { kvSet } from './store.js';
import { FX_PARAMS } from '../scene/fx.js';

let idc = Date.now() % 100000;
export const uid = (p) => `${p}${(idc++).toString(36)}`;

export const MATERIAL_PRESETS = {
  original: { label: 'Original (from file)' },
  plastic: { label: 'Glossy plastic', color: '#e8e8f0', rough: 0.25 },
  matte: { label: 'Matte', color: '#cfcfd8', rough: 0.9 },
  chrome: { label: 'Chrome', color: '#f2f2f5', rough: 0.04 },
  gold: { label: 'Gold', color: '#ffc85a', rough: 0.12 },
  copper: { label: 'Copper', color: '#f29a6b', rough: 0.18 },
  brushed: { label: 'Brushed metal', color: '#c9ccd6', rough: 0.38 },
  glass: { label: 'Glass', color: '#ffffff', rough: 0.02 },
  iridescent: { label: 'Iridescent', color: '#c8c8dc', rough: 0.1 },
  ceramic: { label: 'Ceramic (clear coat)', color: '#f05a4a', rough: 0.5 },
  rubber: { label: 'Rubber', color: '#26262b', rough: 0.75 },
  stone: { label: 'Stone', color: '#8f8a82', rough: 0.85 },
  jelly: { label: 'Jelly / wax', color: '#ff5fa2', rough: 0.15 },
  neon: { label: 'Neon (emits light)', color: '#ff3d9a', rough: 0.4, glow: 1 },
  wire: { label: 'Neon wireframe', color: '#2de2e6', rough: 0.5, glow: 1 },
};

export const SHAPES = {
  sphere: 'Sphere', box: 'Cube', torus: 'Torus (donut)', knot: 'Torus knot', cylinder: 'Cylinder',
  cone: 'Cone', capsule: 'Capsule', ico: 'Low-poly gem', plane: 'Card (for images)',
};

export function newObject(kind, extra = {}) {
  const o = {
    id: uid('o'), kind, name: extra.name || SHAPES[extra.shape] || 'Object',
    mode: 'grounded', ...defaults(OBJECT_PARAMS),
    material: { preset: kind === 'model' ? 'original' : 'plastic', ...defaults(MATERIAL_PARAMS), mods: {}, tex: null },
    motion: {
      start: 0, end: 0, // end 0 = until the end
      in: { type: 'pop', dur: 0.8, ease: 'back' },
      loop: { type: 'none', amount: 0.5, rate: 4, mods: {} },
      out: { type: 'none', dur: 0.6, ease: 'easeIn' },
    },
    array: { type: 'none', seed: 1, ...defaults(ARRAY_PARAMS), mods: {} },
    mods: {}, ...extra,
  };
  return o;
}

export function newLight(extra = {}) {
  return { id: uid('l'), type: 'spot', ...defaults(LIGHT_PARAMS), shadows: true, fixture: false, strobe: 'off', mods: {}, ...extra };
}

export function newShot(type = 'orbit') {
  const p = defaults(SHOT_TYPES[type].params);
  return { id: uid('s'), type, ...defaults(SHOT_COMMON), ...p, lens: 'normal', ease: 'easeInOut', target: null, mods: {} };
}

export const LIGHT_SETUPS = {
  studio: { label: 'Studio', env: 'studio', lights: [
    { type: 'spot', angle: 35, elev: 50, power: 1.3, color: '#fff1e0', soft: 0.6, shadows: true },
    { type: 'point', angle: -60, elev: 25, power: 0.45, color: '#dfe8ff', shadows: false },
    { type: 'spot', angle: 165, elev: 35, power: 1.1, color: '#ffffff', soft: 0.3, shadows: false },
  ] },
  neon: { label: 'Neon pink / cyan', env: 'neon', lights: [
    { type: 'spot', angle: 300, elev: 40, power: 2.2, color: '#ff2d95', soft: 0.5, shadows: true, fixture: true },
    { type: 'spot', angle: 60, elev: 35, power: 2.0, color: '#21e6ff', soft: 0.5, shadows: false, fixture: true },
    { type: 'point', angle: 180, elev: 20, power: 0.6, color: '#7a3cff', shadows: false },
  ] },
  sunset: { label: 'Sunset', env: 'sunset', lights: [
    { type: 'sun', angle: 120, elev: 12, power: 1.6, color: '#ff9a4a', soft: 0.4, shadows: true },
    { type: 'point', angle: -40, elev: 40, power: 0.5, color: '#8a6cff', shadows: false },
  ] },
  moody: { label: 'Moody top light', env: 'night', lights: [
    { type: 'spot', angle: 0, elev: 82, power: 2.2, color: '#ffffff', soft: 0.25, shadows: true, fixture: true },
  ] },
  rim: { label: 'Rim only', env: 'night', lights: [
    { type: 'spot', angle: 150, elev: 30, power: 2.4, color: '#bfe6ff', soft: 0.4, shadows: false },
    { type: 'spot', angle: 210, elev: 30, power: 2.4, color: '#ffc0e6', soft: 0.4, shadows: false },
  ] },
  white: { label: 'High-key white', env: 'white', lights: [
    { type: 'sun', angle: 30, elev: 60, power: 1.0, color: '#ffffff', soft: 0.9, shadows: true },
    { type: 'point', angle: 200, elev: 40, power: 0.5, color: '#ffffff', shadows: false },
  ] },
};

export const ENV_PRESETS = {
  studio: 'Studio softboxes', neon: 'Neon club', sunset: 'Sunset sky', night: 'Night', white: 'White studio',
};

export function newProject() {
  const p = {
    version: 1, duration: 10, aspect: '16:9', camMode: 'sequence', cutEvery: 4, cutOrder: 'order',
    world: { floor: 'glossy', bg: 'gradient', env: 'neon', ...defaults(WORLD_PARAMS), mods: {} },
    objects: [], lights: [], shots: [newShot('orbit')],
    fx: { preset: 'clean', mirror: '0', ...defaults(FX_PARAMS), mods: {} },
    audio: { bpm: 120, offset: 0, lfo1: { rate: 1, shape: 'sine' }, lfo2: { rate: 4, shape: 'saw' }, songAsset: null, songName: '', stems: [], midiAsset: null, midiName: '', midiOffset: 0 },
    export: { res: 720, fps: 30, quality: 'standard', from: 0, to: 0, audio: true, flashSafe: true },
  };
  p.world.bgTop = '#1b1030'; p.world.bgBottom = '#040409';
  p.lights = LIGHT_SETUPS.neon.lights.map((l) => newLight(l));
  const a = newObject('primitive', { shape: 'knot', name: 'Torus knot' });
  a.mode = 'floating'; a.height = 0.6; a.material = { ...a.material, preset: 'iridescent', ...pick(MATERIAL_PRESETS.iridescent) };
  const b = newObject('primitive', { shape: 'sphere', name: 'Sphere', x: -2.2, z: 0.6, size: 0.8 });
  b.material = { ...b.material, preset: 'chrome', ...pick(MATERIAL_PRESETS.chrome) };
  const c = newObject('primitive', { shape: 'box', name: 'Cube', x: 2.2, z: -0.4, turn: 30, size: 0.8 });
  c.material = { ...c.material, preset: 'neon', ...pick(MATERIAL_PRESETS.neon) };
  c.motion.loop = { type: 'pulse', amount: 0.4, rate: 1, mods: {} };
  b.motion.in = { type: 'drop', dur: 1.2, ease: 'bounce' };
  p.objects = [a, b, c];
  return p;
}
function pick(m) { const o = {}; for (const k of ['color', 'rough', 'glow']) if (m[k] !== undefined) o[k] = m[k]; return o; }
export const presetValues = pick;

// ---- store with undo ----
export const state = { project: null, sel: null, tab: 'objects', t: 0 };
const undoStack = [], redoStack = [];
let lastSnap = null, saveTimer = null;
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

export function setProject(p) {
  state.project = p; lastSnap = JSON.stringify(p); undoStack.length = 0; redoStack.length = 0;
  emit('load');
}
// Call after any committed edit (slider release, button, etc.)
export function commit() {
  const s = JSON.stringify(state.project);
  if (s === lastSnap) return;
  undoStack.push(lastSnap); if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0; lastSnap = s;
  scheduleSave();
}
// Live edit (during drag): updates scene without an undo step.
export function live() { emit('live'); }
export function undo() {
  if (!undoStack.length) return; redoStack.push(lastSnap); lastSnap = undoStack.pop();
  state.project = JSON.parse(lastSnap); scheduleSave(); emit('load');
}
export function redo() {
  if (!redoStack.length) return; undoStack.push(lastSnap); lastSnap = redoStack.pop();
  state.project = JSON.parse(lastSnap); scheduleSave(); emit('load');
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kvSet('project', JSON.stringify(state.project)).catch(() => {}), 600);
}
export function emit(kind) { for (const fn of listeners) fn(kind); }
