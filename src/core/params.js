// Parameter schemas: every slider has a safe range (guardrails). Values are always clamped.
// Any parameter marked `mod: true` can be connected to an audio / LFO source.
import { modSource } from './audio.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Read a parameter's value at time t, including its audio connection (if any).
export function pv(holder, key, schema, t) {
  const s = schema[key];
  let v = holder[key];
  if (v === undefined || v === null || Number.isNaN(v)) v = s.def;
  if (s.type && s.type !== 'range') return v;
  const m = holder.mods && holder.mods[key];
  if (m && m.src && m.src !== 'none' && t !== undefined) {
    v += m.amt * (s.max - s.min) * modSource(m.src, t);
  }
  return clamp(v, s.min, s.max);
}

export function defaults(schema) {
  const o = {};
  for (const k in schema) o[k] = structuredClone(schema[k].def);
  return o;
}

// ---- Schemas ----
export const OBJECT_PARAMS = {
  x: { label: 'Left / right', min: -5, max: 5, step: 0.01, def: 0, mod: true },
  z: { label: 'Front / back', min: -5, max: 5, step: 0.01, def: 0, mod: true },
  turn: { label: 'Turn', min: -180, max: 180, step: 1, def: 0, unit: '°', mod: true },
  size: { label: 'Size', min: 0.1, max: 4, step: 0.01, def: 1, mod: true },
  height: { label: 'Float height', min: 0.05, max: 4, step: 0.01, def: 0.8, mod: true },
  bob: { label: 'Bob amount', min: 0, max: 1, step: 0.01, def: 0.25, mod: true },
  bobRate: { label: 'Bob speed', min: 0.25, max: 16, step: 0.25, def: 4, unit: 'beats', mod: false },
  tilt: { label: 'Sway tilt', min: 0, max: 30, step: 0.5, def: 6, unit: '°', mod: true },
  spin: { label: 'Spin speed', min: -180, max: 180, step: 1, def: 20, unit: '°/s', mod: true },
};

export const SHAPE_PARAMS = {
  depth: { label: 'Thickness', min: 0.02, max: 1, step: 0.01, def: 0.25, mod: false },
  spacing: { label: 'Letter spacing', min: -0.2, max: 0.6, step: 0.01, def: 0.04, mod: false },
  stagger: { label: 'Letter delay', min: 0, max: 0.4, step: 0.01, def: 0.06, unit: 's', mod: false },
};

export const ARRAY_TYPES = [
  ['none', 'None (single object)'], ['line', 'Line'], ['grid', 'Grid'], ['ring', 'Ring'], ['spiral', 'Spiral'],
  ['scatter', 'Scatter on floor'], ['cloud', 'Floating cloud'],
];
export const ARRAY_PARAMS = {
  count: { label: 'Copies', min: 2, max: 300, step: 1, def: 12, mod: false },
  spacing: { label: 'Spacing', min: 0.3, max: 4, step: 0.01, def: 1.3, mod: true },
  randTurn: { label: 'Random turn', min: 0, max: 1, step: 0.01, def: 0, mod: false },
  randSize: { label: 'Random size', min: 0, max: 1, step: 0.01, def: 0, mod: false },
  delay: { label: 'Delay per copy', min: 0, max: 0.5, step: 0.005, def: 0.05, unit: 's', mod: false },
};

export const MATERIAL_PARAMS = {
  color: { label: 'Color', type: 'color', def: '#d9d9e6' },
  rough: { label: 'Roughness', min: 0, max: 1, step: 0.01, def: 0.3, mod: true },
  glow: { label: 'Glow', min: 0, max: 1, step: 0.01, def: 0, mod: true },
};

export const LIGHT_PARAMS = {
  angle: { label: 'Angle around', min: 0, max: 360, step: 1, def: 30, unit: '°', mod: true },
  elev: { label: 'Height', min: 5, max: 85, step: 1, def: 45, unit: '°', mod: true },
  dist: { label: 'Distance', min: 0.6, max: 2.5, step: 0.01, def: 1.2, mod: false },
  power: { label: 'Brightness', min: 0, max: 4, step: 0.01, def: 1, mod: true },
  color: { label: 'Color', type: 'color', def: '#ffffff' },
  soft: { label: 'Softness', min: 0, max: 1, step: 0.01, def: 0.5, mod: false },
  strobeDuty: { label: 'Flash length', min: 0.05, max: 0.9, step: 0.01, def: 0.25, mod: false },
};

export const WORLD_PARAMS = {
  floorColor: { label: 'Floor color', type: 'color', def: '#15151c' },
  bgTop: { label: 'Top color', type: 'color', def: '#20203a' },
  bgBottom: { label: 'Bottom color', type: 'color', def: '#05050a' },
  fog: { label: 'Fog / haze', min: 0, max: 1, step: 0.01, def: 0.15, mod: true },
  envStrength: { label: 'Reflections', min: 0, max: 2, step: 0.01, def: 1, mod: true },
  exposure: { label: 'Exposure', min: 0.3, max: 3, step: 0.01, def: 1, mod: true },
  contrast: { label: 'Contrast', min: 0.5, max: 2, step: 0.01, def: 1.2, mod: false },
  bloom: { label: 'Bloom', min: 0, max: 1, step: 0.01, def: 0.35, mod: true },
  glowFx: { label: 'Glow strength', min: 0, max: 2, step: 0.01, def: 0.8, mod: true },
  vignette: { label: 'Vignette', min: 0, max: 1, step: 0.01, def: 0.4, mod: false },
};

export const SHOT_COMMON = {
  dur: { label: 'Length', min: 0.5, max: 60, step: 0.5, def: 4, unit: 's', mod: false },
  shake: { label: 'Shake', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  frame: { label: 'Framing', min: 0.7, max: 2.5, step: 0.01, def: 0.95, mod: true },
  punch: { label: 'Kick zoom punch', min: 0, max: 1, step: 0.01, def: 0, mod: true },
};

export const SHOT_TYPES = {
  orbit: { label: 'Orbit', desc: 'Circles around the center',
    params: {
      speed: { label: 'Speed', min: -90, max: 90, step: 1, def: 20, unit: '°/s', mod: true },
      elev: { label: 'Height', min: 3, max: 70, step: 1, def: 18, unit: '°', mod: true },
      start: { label: 'Start angle', min: -180, max: 180, step: 1, def: 0, unit: '°', mod: false },
    } },
  focus: { label: 'Focus', desc: 'Locked onto one object, zooms in',
    params: {
      from: { label: 'Zoom from', min: 0.65, max: 3, step: 0.01, def: 1.8, mod: false },
      to: { label: 'Zoom to', min: 0.65, max: 3, step: 0.01, def: 0.9, mod: true },
      angle: { label: 'Angle', min: -180, max: 180, step: 1, def: 20, unit: '°', mod: false },
      elev: { label: 'Height', min: 3, max: 70, step: 1, def: 12, unit: '°', mod: false },
    } },
  worm: { label: "Worm's-eye", desc: 'Low on the floor, looking up',
    params: {
      push: { label: 'Push in', min: 0, max: 1, step: 0.01, def: 0.4, mod: true },
      turn: { label: 'Turn', min: -90, max: 90, step: 1, def: 25, unit: '°', mod: false },
      start: { label: 'Start angle', min: -180, max: 180, step: 1, def: 0, unit: '°', mod: false },
    } },
  bird: { label: "Bird's-eye", desc: 'Looking down from above',
    params: {
      tilt: { label: 'Tilt', min: 45, max: 89, step: 1, def: 85, unit: '°', mod: false },
      spin: { label: 'Spin', min: -90, max: 90, step: 1, def: 15, unit: '°/s', mod: true },
      start: { label: 'Start angle', min: -180, max: 180, step: 1, def: 0, unit: '°', mod: false },
    } },
  push: { label: 'Push / pull', desc: 'Zooms in or out on the center',
    params: {
      from: { label: 'Start distance', min: 0.6, max: 3, step: 0.01, def: 2, mod: false },
      to: { label: 'End distance', min: 0.6, max: 3, step: 0.01, def: 0.9, mod: true },
      angle: { label: 'Angle', min: -180, max: 180, step: 1, def: 0, unit: '°', mod: false },
      elev: { label: 'Height', min: 3, max: 70, step: 1, def: 15, unit: '°', mod: false },
    } },
  slide: { label: 'Side slide', desc: 'Arcs sideways past the scene',
    params: {
      arc: { label: 'Arc', min: 10, max: 120, step: 1, def: 50, unit: '°', mod: false },
      dir: { label: 'Direction', type: 'select', def: 'right', options: [['right', 'Left → right'], ['left', 'Right → left']] },
      elev: { label: 'Height', min: 3, max: 70, step: 1, def: 12, unit: '°', mod: false },
    } },
};

export const LENSES = { wide: 70, normal: 45, tele: 26 };
