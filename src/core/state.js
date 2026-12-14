// Project data, undo / redo and autosave. The 3D world reads this every frame, so most edits
// need nothing more than changing the data.
import { defaultArray, defaultMotion } from '../scene/motion.js';
import { fxFromLegacy, defaultEcho } from '../scene/effects.js';
import { defaultDeform, defaultBloom } from '../scene/deform.js';
import { defaultSlice } from '../scene/slice.js';
import { upgradeCue } from '../scene/camera.js';
import { defaultColorMotion } from '../scene/colormotion.js';
import { SETUPS, RIG_TO_SETUP, newEmitter } from '../scene/emitters.js';
import { MOODS } from '../scene/lights.js';

export const SCHEMA = 'studio-1';

const defaultRig = () => ({ haze: 0.12, glow: 0.4, flashSafe: true, sens: { kick: 0.5, snare: 0.5, hats: 0.5 }, base: { mode: 'hold', trigger: 'kick', level: 1 } });

export const state = { project: null, projectId: null, sel: null, cue: null, ev: null, tab: 'objects', t: 0 };

let listeners = [];
let undoStack = [], redoStack = [], pending = null, saveTimer = null;

export const onChange = (fn) => listeners.push(fn);
const emit = (kind) => listeners.forEach((fn) => fn(kind));
const snapshot = () => JSON.stringify(state.project);

export const uid = () => Math.random().toString(36).slice(2, 9);

// Autosave: the saver (set by the app) stores the project under its id.
let saver = null;
export const onSave = (fn) => { saver = fn; };
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
}
export function flushSave() {
  clearTimeout(saveTimer); saveTimer = null;
  if (saver && state.project) return saver(state.projectId, snapshot()).catch(() => {});
}

export function setProject(p) {
  state.project = p; undoStack = []; redoStack = []; pending = null;
  scheduleSave(); emit('load');
}

// One undoable change.
export function commit(fn) {
  const snap = pending || snapshot(); pending = null;
  fn(state.project);
  undoStack.push(snap); if (undoStack.length > 80) undoStack.shift();
  redoStack = []; scheduleSave(); emit('edit');
}
// Continuous change (slider drag): undo snapshot taken once at the start, closed by settle().
export function live(fn) {
  if (!pending) pending = snapshot();
  fn(state.project); scheduleSave(); emit('live');
}
export function settle() {
  if (!pending) return;
  undoStack.push(pending); pending = null; redoStack = []; emit('edit');
}
// Change that is saved but not undoable (e.g. preview angle).
export function quiet(fn) { fn(state.project); scheduleSave(); }

export function undo() {
  settle();
  if (!undoStack.length) return;
  redoStack.push(snapshot()); state.project = JSON.parse(undoStack.pop()); scheduleSave(); emit('load');
}
export function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot()); state.project = JSON.parse(redoStack.pop()); scheduleSave(); emit('load');
}

export function selected() {
  return state.project && state.project.objects.find((o) => o.id === state.sel);
}

// ---- defaults ----
const SHAPE_NAMES = { sphere: 'Sphere', box: 'Cube', torus: 'Torus', knot: 'Knot', cylinder: 'Cylinder', cone: 'Cone', capsule: 'Capsule', gem: 'Gem', bloom: 'Sound bloom' };

export const defaultGrade = () => ({ look: 'none', exposure: 0, contrast: 1, saturation: 0, warmth: 0, vignette: 0.15, grain: 0 });

export function newObject(kind, extra = {}) {
  const o = {
    id: uid(), kind, name: 'Object', hidden: false,
    place: 'ground', x: 0, z: 0, height: 0.5, turn: 0, size: 1,
    material: { preset: 'gloss', color: '#e9e6f2', gloss: 0.6 },
    ...extra,
  };
  if (kind === 'shape') o.name = SHAPE_NAMES[o.shape] || 'Shape';
  if (o.shape === 'bloom') { o.bloom = { ...defaultBloom(), ...o.bloom }; if (!extra.material) o.material = { preset: 'flesh', color: '#ff8fb0', gloss: 0.6 }; }
  if (kind === 'text') { o.name = 'Text'; o.text = o.text || 'TEXT'; o.font = o.font || 'anton'; o.depth = 0.25; o.spacing = 0.04; }
  if (kind === 'extrude') { o.depth = 0.2; o.material = { preset: 'original', color: '#ffffff', gloss: 0.5 }; }
  if (kind === 'model') o.material = { preset: 'original', color: '#ffffff', gloss: 0.5 };
  o.material.detail = { kind: 'none', scale: 4, strength: 0.6, ...o.material.detail };
  o.array = { ...defaultArray(), ...o.array };
  o.motion = { ...defaultMotion(), ...o.motion };
  o.lift = o.lift || 0; o.fx = o.fx || []; o.slice = { ...defaultSlice(), ...o.slice }; o.deform = { ...defaultDeform(), ...o.deform }; o.echo = { ...defaultEcho(), ...o.echo };
  return o;
}

export function newProject() {
  return {
    schema: SCHEMA,
    name: 'Untitled',
    aspect: '16:9',
    length: 20, // seconds, used when no song is loaded
    song: null, // { asset, name, duration, bpm, offset }
    allowOverlap: false,
    view: { az: 35, elev: 12, orbit: true }, // preview camera when there are no cues
    cues: [],
    cam: { snap: 'bar', loop: false, drift: 1.5 },
    rig: defaultRig(),
    emitters: [newEmitter({ place: 'behind', color: '#ffffff', power: 1.1 }), newEmitter({ place: 'side', path: 'orbit', color: '#dfe8ff', power: 0.8, speed: 0.6 })],
    lightEvents: [],
    lfos: [],
    clusters: [],
    look: { mood: 'studio', keyAngle: -40, keyHeight: 45, brightness: 1, rim: 1, softness: 0.5, shadows: true, shadow: 1, ambient: 1, cm: defaultColorMotion() },
    world: { bg: 'gradient', bgTop: '#3b3946', bgBottom: '#0e0d12', floor: 'gloss', floorColor: '#1b1a21', bgImage: null, bgDim: 1 },
    grade: defaultGrade(),
    export: { mode: 'fast', res: 1080, fps: 30, audio: true, blur: false },
    objects: [
      newObject('shape', { shape: 'knot', size: 1.1, material: { preset: 'iridescent', color: '#d8d4ec', gloss: 0.85 } }),
      newObject('shape', { shape: 'sphere', place: 'float', x: -1.7, z: 0.6, height: 0.9, size: 0.6, material: { preset: 'chrome', color: '#e8e8f0', gloss: 0.95 } }),
      newObject('shape', { shape: 'capsule', x: 1.6, z: 0.5, turn: 20, size: 0.8, material: { preset: 'velvet', color: '#c23a6b', gloss: 0.3 } }),
    ],
  };
}

export const duration = (p) => (p.song && p.song.duration) || p.length;

// Fill in fields added after a project was first saved.
export function upgrade(p) {
  p.name = p.name || 'Untitled';
  p.cues = (p.cues || []).map(upgradeCue);
  p.cam = { snap: 'bar', loop: false, drift: 1.5, ...p.cam };
  p.rig = { ...defaultRig(), ...p.rig };
  p.lightEvents = p.lightEvents || [];
  p.lfos = p.lfos || [];
  p.clusters = p.clusters || [];
  p.grade = { ...defaultGrade(), ...p.grade };
  p.world = { bgImage: null, bgDim: 1, ...p.world };
  if (!p.emitters) { // the old light rig becomes a matching set of emitters
    const cols = p.look.rigColors || (MOODS[p.look.mood] || MOODS.studio).rig;
    p.emitters = SETUPS[RIG_TO_SETUP[p.rig.preset] || 'halo'].make(cols);
  }
  delete p.rig.preset; delete p.look.rigColors;
  p.look = { shadows: true, shadow: 1, ambient: 1, ...p.look };
  p.look.cm = { ...defaultColorMotion(), ...p.look.cm };
  for (const e of p.emitters) e.glow = e.glow || 'soft';
  for (const o of p.objects) { if (o.place === 'plinth') o.place = 'ground'; delete o.plinth; }
  delete p.world.plinthColor;
  for (const o of p.objects) { o.array = { ...defaultArray(), ...o.array }; o.motion = { ...defaultMotion(), ...o.motion }; o.lift = o.lift || 0; o.slice = { ...defaultSlice(), ...o.slice }; o.deform = { ...defaultDeform(), ...o.deform }; o.echo = { ...defaultEcho(), ...o.echo }; fxFromLegacy(o); }
  for (const o of p.objects) if (o.material) o.material.detail = { kind: 'none', scale: 4, strength: 0.6, ...o.material.detail };
  return p;
}
export const selectedEvent = () => state.project && state.project.lightEvents.find((e) => e.id === state.ev);
export const selectedCue = () => state.project && state.project.cues.find((c) => c.id === state.cue);
