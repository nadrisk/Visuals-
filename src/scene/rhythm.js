// Light rhythm: turns the song's transients, the cues and your light events into light levels for
// this exact moment. Pure functions of (project, time), so preview and export always match.
import { Color3 } from '@babylonjs/core';

export const RHYTHMS = [
  ['hold', 'Hold'], ['pulse', 'Pulse'], ['strobe', 'Strobe'], ['chase', 'Chase'],
  ['colorstep', 'Color step'], ['sweep', 'Sweep'], ['slam', 'Blackout hit'], ['build', 'Build'], ['off', 'Off'],
];
export const RHYTHM_HINT = {
  hold: 'Rig glows steadily.', pulse: 'Swells on each hit and fades.', strobe: 'Sharp flash on each hit.',
  chase: 'One fixture at a time, stepping around the rig on each hit.', colorstep: 'All fixtures change color on each hit.',
  sweep: 'Beams swing slowly across the scene.', slam: 'Dark for the beat before this cue, then everything slams on.',
  build: 'Flashes speed up and get brighter toward the next cue.', off: 'Rig off.',
};
export const TRIGGERS = [['kick', 'Kick'], ['snare', 'Snare'], ['hats', 'Hats'], ['beat', 'Beat'], ['bar', 'Bar']];
export const EVENT_TYPES = [
  ['hit', 'Hit'], ['flash', 'Flash'], ['fadein', 'Fade in'], ['fadeout', 'Fade out'],
  ['swell', 'Swell'], ['burst', 'Burst'], ['hits', 'Hits on…'], ['blackout', 'Blackout'],
];
export const POSITIONS = [['front', 'Front · glare'], ['back', 'Back · ambiance'], ['rig', 'Rig']];
export const SAFE_GAP = 1 / 3; // flash-safe: at most 3 flashes per second

export const defaultRhythm = () => ({ mode: 'pulse', trigger: 'kick', level: 0.8 });

export function newLightEvent(t, v = {}) {
  return { id: Math.random().toString(36).slice(2, 9), t, dur: 0.5, type: 'hit', pos: 'back', color: '#ffffff', intensity: 1, soft: 0.4, rate: 2, trigger: 'kick', ...v };
}

// ---- hits ----
const safeCache = new WeakMap();
function safeList(list) { // drop hits closer than SAFE_GAP to the previous kept one
  if (!safeCache.has(list)) { const out = []; let last = -1e9; for (const h of list) if (h.t - last >= SAFE_GAP) { out.push(h); last = h.t; } safeCache.set(list, out); }
  return safeCache.get(list);
}
function lastIndex(list, t) { let lo = 0, hi = list.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }

// Time since the last trigger, its strength and how many triggers so far.
export function trig(ctx, src, t, safe) {
  const { hits, bpm, offset } = ctx;
  if (src === 'beat' || src === 'bar' || !hits || !hits[src] || !hits[src].length) {
    const len = (60 / (bpm || 120)) * (src === 'bar' ? 4 : 1), k = Math.floor((t - offset) / len);
    return { dt: t - (offset + k * len), v: 1, k };
  }
  const list = safe ? safeList(hits[src]) : hits[src], i = lastIndex(list, t);
  return i < 0 ? { dt: 1e9, v: 0, k: 0 } : { dt: t - list[i].t, v: list[i].v, k: i };
}

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// One light event's brightness at time t (0 when inactive).
function eventLevel(e, t, ctx, safe) {
  const u = t - e.t, D = Math.max(0.02, e.dur), s = e.soft;
  if (u < 0) return 0;
  const rel = 0.04 + s * 0.4; // release after the end
  const tail = u > D ? Math.exp(-(u - D) / rel) : 1;
  if (u > D + rel * 6) return 0;
  switch (e.type) {
    case 'hit': return Math.exp(-u / (0.06 + s * 0.6));
    case 'flash': { const f = 0.01 + s * 0.15; return smooth(u / f) * tail; }
    case 'fadein': return (u < D ? Math.pow(u / D, 1 + s) : 1) * tail;
    case 'fadeout': return u < D ? 1 - Math.pow(u / D, 1 / (1 + s)) : 0;
    case 'swell': { const p = 0.7 * D; return u < p ? smooth(u / p) : u < D ? 1 - smooth((u - p) / (D - p)) : 0; }
    case 'burst': {
      if (u > D) return 0;
      let len = 60 / (ctx.bpm || 120) / Math.max(1, e.rate); if (safe) len = Math.max(len, SAFE_GAP);
      return Math.exp(-(u % len) / (0.03 + s * 0.1));
    }
    case 'hits': {
      const tc = Math.min(t, e.t + D), h = trig(ctx, e.trigger, tc, safe), hitT = tc - h.dt;
      if (h.dt > 1e8 || hitT < e.t) return 0; // no hit since the event started
      return h.v * Math.exp(-(t - hitT) / (0.06 + s * 0.5));
    }
    default: return 0;
  }
}

// Everything the light rig needs for this frame.
// ctx = { hits, bpm, offset }, nFix = number of rig fixtures, pal = array of hex colors.
export function evalLight(project, t, ctx, nFix, pal) {
  const rig = project.rig, safe = rig.flashSafe, decay = 0.05 + rig.glow * 0.6;
  const cues = [...project.cues].sort((a, b) => a.t - b.t);
  let ci = -1; for (let i = 0; i < cues.length; i++) if (cues[i].t <= t + 1e-6) ci = i;
  const cue = ci >= 0 ? cues[ci] : null, next = cues[ci + 1] || null;
  const R = (cue && cue.rhythm) || (cues[0] && cues[0].rhythm) || rig.base;
  const L = R.level, P = pal.length || 1;
  const fix = new Float32Array(nFix), col = new Array(nFix);
  const beat = 60 / (ctx.bpm || 120);
  const strobeLike = R.mode === 'strobe' || R.mode === 'build';
  const h = trig(ctx, R.trigger, t, safe && strobeLike);
  const env = h.dt < 1e8 ? h.v * Math.exp(-h.dt / decay) : 0;
  let sweep = 0;
  for (let i = 0; i < nFix; i++) {
    let v = 0, c = pal[i % P];
    switch (R.mode) {
      case 'hold': v = L; break;
      case 'pulse': v = L * (0.06 + 0.94 * env); break;
      case 'strobe': v = h.dt < 1e8 ? L * h.v * Math.exp(-h.dt / 0.045) : 0; break;
      case 'chase': { const k = ((h.k % nFix) + nFix) % nFix, d = Math.min(Math.abs(i - k), nFix - Math.abs(i - k)); v = L * (0.04 + env * (d === 0 ? 1 : d === 1 ? 0.15 : 0)); break; }
      case 'colorstep': v = L * (0.3 + 0.7 * env); c = pal[((h.k % P) + P) % P]; break;
      case 'sweep': v = L * (0.7 + 0.3 * env); break;
      case 'slam': { const since = cue ? t - cue.t : 1e9; v = L * Math.max(Math.exp(-since / 1.2), 0.06 + 0.94 * env); break; }
      case 'build': {
        const p = cue && next ? Math.min(1, (t - cue.t) / (next.t - cue.t)) : 0.5;
        let sub = p < 0.5 ? 1 : p < 0.8 ? 2 : 4; if (safe) while (sub > 1 && beat / sub < SAFE_GAP) sub /= 2;
        const len = beat / sub, dtg = (((t - ctx.offset) % len) + len) % len;
        v = L * (0.15 + 0.85 * p) * Math.exp(-dtg / 0.06); break;
      }
      default: v = 0;
    }
    fix[i] = v; col[i] = c;
  }
  if (R.mode === 'sweep') sweep = Math.sin(((t - ctx.offset) / (beat * 8)) * Math.PI * 2) * 40;

  // look-light dimmer: the beat before a "Blackout hit" cue goes dark
  let dim = 1;
  if (next && next.rhythm && next.rhythm.mode === 'slam') {
    const u = next.t - t; if (u < beat) dim = Math.min(dim, 0.1 + 0.9 * smooth((u - beat * 0.85) / (beat * 0.15)));
  }
  // light events
  const out = { front: { i: 0, c: '#ffffff' }, back: { i: 0, c: '#ffffff' }, rig: { i: 0, c: '#ffffff' } };
  for (const e of project.lightEvents) {
    const lv = eventLevel(e, t, ctx, safe);
    if (e.type === 'blackout') {
      const u = t - e.t, f = 0.02 + e.soft * 0.4;
      if (u >= -f && u <= e.dur + f) dim = Math.min(dim, 1 - e.intensity * 0.92 * smooth((u + f) / f) * (1 - smooth((u - e.dur) / f)));
      continue;
    }
    const v = lv * e.intensity, slot = out[e.pos];
    if (slot && v > slot.i) { slot.i = v; slot.c = e.color; }
  }
  if (out.rig.i > 0) for (let i = 0; i < nFix; i++) if (out.rig.i > fix[i]) { fix[i] = out.rig.i; col[i] = out.rig.c; }
  if (dim < 1) for (let i = 0; i < nFix; i++) fix[i] *= Math.max(dim, out.rig.i > 0 ? 1 : 0);
  return { fix, col: col.map((c) => Color3.FromHexString(c || '#ffffff')), sweep, dim, front: out.front, back: out.back };
}
