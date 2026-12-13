// CapCut-style motion presets: In / Loop / Out. Pure functions of time (deterministic for export).
import { ease, noise1 } from '../core/ease.js';
import { audio } from '../core/audio.js';
import { pv } from '../core/params.js';

export const IN_TYPES = [
  ['none', 'None'], ['fade', 'Fade'], ['pop', 'Pop'], ['drop', 'Drop in'], ['grow', 'Grow up'],
  ['spin', 'Spin in'], ['slideL', 'Slide from left'], ['slideR', 'Slide from right'],
];
export const OUT_TYPES = [
  ['none', 'None'], ['fade', 'Fade'], ['pop', 'Shrink'], ['drop', 'Fly up'], ['grow', 'Shrink down'],
  ['spin', 'Spin out'], ['slideL', 'Slide to left'], ['slideR', 'Slide to right'],
];
export const LOOP_TYPES = [
  ['none', 'None'], ['float', 'Float'], ['rotate', 'Rotate'], ['wiggle', 'Wiggle'], ['pulse', 'Pulse'],
  ['bounce', 'Bounce'], ['sway', 'Sway'], ['jello', 'Jello'], ['shake', 'Shake'],
];
export const LOOP_PARAMS = {
  amount: { label: 'Amount', min: 0, max: 1, step: 0.01, def: 0.5, mod: true },
  rate: { label: 'Speed (beats per cycle)', min: 0.25, max: 16, step: 0.25, def: 4, mod: false },
};

// p: 0 = hidden state, 1 = fully in. Returns partial transform.
function inOut(type, p, x) {
  switch (type) {
    case 'fade': x.alpha *= p; break;
    case 'pop': x.s *= p; break;
    case 'drop': x.dy += (1 - p) * 5; break;
    case 'grow': x.sy *= p; x.grow = true; break;
    case 'spin': x.ry += (1 - p) * Math.PI * 2; x.s *= p; break;
    case 'slideL': x.dx -= (1 - p) * 8; break;
    case 'slideR': x.dx += (1 - p) * 8; break;
  }
}

export function evalMotion(o, t, duration) {
  const m = o.motion;
  const x = { visible: true, alpha: 1, dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0, s: 1, sx: 1, sy: 1, sz: 1, grow: false };
  const start = m.start || 0;
  const end = m.end && m.end > start ? m.end : duration;
  if (t < start || t > end + 1e-6) { x.visible = false; return x; }
  const lt = t - start;
  if (m.in.type !== 'none' && lt < m.in.dur) inOut(m.in.type, ease(m.in.ease, lt / m.in.dur), x);
  const toEnd = end - t;
  if (m.out.type !== 'none' && toEnd < m.out.dur) inOut(m.out.type, ease(m.out.ease, toEnd / m.out.dur), x);

  const L = m.loop;
  if (L.type !== 'none') {
    const a = pv(L, 'amount', LOOP_PARAMS, t);
    const period = Math.max(0.05, (L.rate * 60) / audio.bpm);
    const ph = (lt / period) * Math.PI * 2;
    const seed = o.id.length + o.id.charCodeAt(o.id.length - 1);
    switch (L.type) {
      case 'float': x.dy += a * 0.4 * (0.5 - 0.5 * Math.cos(ph)); break;
      case 'rotate': x.ry += (lt / period) * Math.PI * 2 * (a * 2); break;
      case 'wiggle': {
        const f = lt * (2 * Math.PI / period) * 2;
        x.dx += noise1(f, seed) * a * 0.3; x.dz += noise1(f, seed + 3) * a * 0.3; x.dy += Math.abs(noise1(f, seed + 7)) * a * 0.2;
        x.rx += noise1(f, seed + 11) * a * 0.35; x.rz += noise1(f, seed + 13) * a * 0.35; break;
      }
      case 'pulse': x.s *= 1 + a * 0.3 * (0.5 - 0.5 * Math.cos(ph)); break;
      case 'bounce': x.dy += a * 1.2 * Math.abs(Math.sin(ph / 2)); break;
      case 'sway': x.rz += a * 0.35 * Math.sin(ph); break;
      case 'jello': { const k = a * 0.25 * Math.sin(ph * 2) * (0.6 + 0.4 * Math.sin(ph)); x.sx *= 1 + k; x.sz *= 1 + k; x.sy *= 1 - k; break; }
      case 'shake': { const f = lt * 40; x.dx += noise1(f, seed) * a * 0.08; x.dy += Math.abs(noise1(f, seed + 5)) * a * 0.08; x.rz += noise1(f, seed + 9) * a * 0.08; break; }
    }
  }
  if (x.alpha <= 0.001 || x.s <= 0.001 || x.sy <= 0.001) x.visible = false;
  return x;
}
