// Color motion: the whole scene's colors drift over time, either flowing through the palette or
// rotating around the color wheel. Mode and speed can change at cues (held from the cue, with a
// short blend), and the drift is integrated over time so a speed change never jumps.
import { sortedCues } from './camera.js';

export const CM_MODES = [['off', 'Off'], ['flow', 'Palette flow'], ['hue', 'Hue rotate']];
export const CM_BARS = [1, 2, 4, 8, 16];
export const CM_PARTS = [['objects', 'Objects'], ['bg', 'Background'], ['lights', 'Lights'], ['slices', 'Slices']];
export const defaultColorMotion = () => ({ mode: 'off', bars: 4, objects: true, bg: true, lights: true, slices: true });
export const CM_KEYS = ['mode', 'bars'];

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Cues that key a color-motion value, in time order.
const keyed = (cues, k) => cues.filter((c) => c.look && k in c.look);
export const isLookKeyed = (project, k) => project.cues.some((c) => c.look && k in c.look);
// Held value of a keyable color-motion setting at time t.
export function lookValue(project, k, t) {
  let v = (project.look.cm || defaultColorMotion())[k];
  for (const c of keyed(sortedCues(project), k)) { if (c.t > t + 1e-3) break; v = c.look[k]; }
  return v;
}

// State at time t: current mode and phase, the previous mode while blending, and the blend amount.
export function colorMotionAt(project, t, bpm) {
  const C = project.look.cm || defaultColorMotion(), cues = sortedCues(project);
  const barSec = 240 / (bpm || 120);
  // speed: piecewise constant, phase integrated across changes (in palette cycles)
  let phase = 0, last = 0, bars = C.bars;
  for (const c of keyed(cues, 'bars')) {
    if (c.t > t) break;
    phase += (c.t - last) / (bars * barSec); last = c.t; bars = c.look.bars;
  }
  phase += (t - last) / (bars * barSec);
  // mode: held from each keying cue, blended over a bar (cuts switch at once)
  let mode = C.mode, prev = null, mix = 1;
  for (const c of keyed(cues, 'mode')) {
    if (c.t > t) break;
    if (c.look.mode !== mode) { prev = mode; mode = c.look.mode; mix = c.trans === 'cut' ? 1 : smooth((t - c.t) / barSec); }
  }
  if (mix >= 1) prev = null;
  if (mode === 'off' && !prev) return null;
  return { mode, prev, mix, phase, C };
}

// ---- color math (OKLab, so hue turns keep brightness) ----
const toRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
function lab(h) {
  const [r, g, b] = toRGB(h).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function hexLab([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return toHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam));
}
const lerp3 = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
export const mixHex = (a, b, f) => (f <= 0 ? a : f >= 1 ? b : hexLab(lerp3(lab(a), lab(b), f)));

export function hueTurn(h, turns) {
  const [L, A, B] = lab(h), a = turns * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return hexLab([L, A * c - B * s, A * s + B * c]);
}
// Position u (0..1, wrapping) along a closed loop of colors.
export function along(cols, u) {
  u = ((u % 1) + 1) % 1; const x = u * cols.length, i = Math.floor(x);
  return mixHex(cols[i % cols.length], cols[(i + 1) % cols.length], x - i);
}

// The loop colors flow through: the palette without its darkest color (or the scene's own colors).
export function flowColors(project) {
  const p = project.look.palette;
  let cols = p && p.length >= 2 ? p : [...new Set([...project.objects.map((o) => o.material && o.material.color), ...project.emitters.map((e) => e.color)].filter(Boolean))];
  if (cols.length > 3) { const d = cols.reduce((a, b) => (lab(a)[0] <= lab(b)[0] ? a : b)); cols = cols.filter((c) => c !== d); }
  return cols.length ? cols : ['#ff6f9c', '#ffb454', '#4cc9ff'];
}
const nearest = (cols, h) => {
  const x = lab(h); let bi = 0, bd = 1e9;
  cols.forEach((c, i) => { const y = lab(c), d = (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2; if (d < bd) { bd = d; bi = i; } });
  return bi;
};

// Build the per-frame color mapper. kind: 'solid' (objects, lights) or 'dark' (background, floor:
// they keep their brightness and only borrow the flowing hue).
export function colorMapper(project, st) {
  if (!st) return null;
  const loop = flowColors(project), cache = new Map();
  const one = (mode, h, kind, off) => {
    if (mode === 'hue') return hueTurn(h, st.phase + off * 0.15);
    if (mode !== 'flow') return h;
    const u = (nearest(loop, h) + 0.5 * off) / loop.length + st.phase, f = along(loop, u);
    if (kind !== 'dark') return f;
    const o = lab(h), n = lab(f), cf = Math.hypot(n[1], n[2]) || 1, co = Math.max(Math.hypot(o[1], o[2]), 0.05);
    return hexLab([o[0], (n[1] / cf) * co, (n[2] / cf) * co]);
  };
  const map = (h, kind = 'solid', off = 0) => {
    if (!h) return h;
    const key = h + kind + off; if (cache.has(key)) return cache.get(key);
    let out = one(st.mode, h, kind, off);
    if (st.prev) out = mixHex(one(st.prev, h, kind, off), out, st.mix);
    cache.set(key, out); return out;
  };
  map.on = (part) => st.C[part] !== false;
  map.st = st;
  return map;
}
