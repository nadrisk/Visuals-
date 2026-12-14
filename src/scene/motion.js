// Object motion: copies (formations), states keyed on cues, beat reactions and slow spin.
// Pure functions of (project, time), so preview and export always match. Motion never moves an
// object below its base: size grows from the floor up, lift only goes up.
import { sortedCues } from './camera.js';
import { trig } from './rhythm.js';

// ---- copies ----
export const ARRAYS = [['none', 'None'], ['line', 'Line'], ['ring', 'Ring'], ['grid', 'Grid'], ['scatter', 'Scatter'], ['stack', 'Stack']];
export const defaultArray = () => ({ kind: 'none', count: 6, spacing: 0.3, twist: 0, face: 'around', seed: 1, vary: 0 });
export const MAX_COPIES = { line: 24, ring: 24, grid: 36, scatter: 36, stack: 12 };

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Offsets of every element (element 0 is the object itself), in world units around the object's
// spot, before its turn. r1 = one element's footprint radius, h = its height.
export function arrayOffsets(A, r1, h) {
  if (!A || A.kind === 'none' || A.count < 2) return [{ x: 0, y: 0, z: 0, rot: 0 }];
  const n = Math.min(A.count, MAX_COPIES[A.kind] || 24), d = 2 * r1 * (1 + A.spacing), out = [];
  if (A.kind === 'line') for (let i = 0; i < n; i++) out.push({ x: (i - (n - 1) / 2) * d, y: 0, z: 0, rot: 0 });
  else if (A.kind === 'ring') {
    const R = d / (2 * Math.sin(Math.PI / n));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push({ x: Math.sin(a) * R, y: 0, z: -Math.cos(a) * R, rot: A.face === 'around' ? -(a * 180) / Math.PI : 0 }); }
  } else if (A.kind === 'grid') {
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) { const c = i % cols, r = Math.floor(i / cols); out.push({ x: (c - (cols - 1) / 2) * d, y: 0, z: (r - (rows - 1) / 2) * d, rot: 0 }); }
  } else if (A.kind === 'scatter') {
    const rand = rng(A.seed), Ra = d * (0.6 + 0.55 * Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      let p = null;
      for (let k = 0; k < 300 && !p; k++) {
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * Ra, x = Math.sin(a) * rr, z = Math.cos(a) * rr;
        if (out.every((q) => Math.hypot(q.x - x, q.z - z) >= d)) p = { x, y: 0, z, rot: rand() * 360 };
        else rand();
      }
      if (p) out.push(p);
    }
  } else if (A.kind === 'stack') for (let i = 0; i < n; i++) out.push({ x: 0, y: i * h * (1 + A.spacing), z: 0, rot: 0 });
  out.forEach((o, i) => { o.rot += i * (A.twist || 0); });
  if (A.vary) { // Vary: copies come in different sizes and turns (the object itself stays as set)
    const rand = rng(A.seed * 7 + 3);
    out.forEach((o, i) => { const s = rand(), r = rand(); if (i) { o.s = 1 + A.vary * (s * 1.1 - 0.65); o.rot += A.vary * (r * 2 - 1) * 180; } });
  }
  return out;
}

// ---- cue keys: values stored on cues, reached the way each cue "arrives" (glide, cut, push) ----
// Keys are per value, so one cue can key just the size and another just the turn. Placement keys
// are relative to the object's own value (size ×, turn +, lift +, show); effect keys are absolute.
export const NEUTRAL = { size: 1, turn: 0, lift: 0, show: 1 };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Value of one keyed setting at time t; `base` before the first key.
export function keyValue(project, id, p, t, base, cues = sortedCues(project)) {
  let val = base;
  for (let j = 0; j < cues.length; j++) {
    const K = cues[j], k = K.objs && K.objs[id];
    if (!k || !(p in k)) continue;
    if (t >= K.t) { val = k[p]; continue; }
    const tp = j > 0 ? cues[j - 1].t : 0, span = K.t - tp;
    if (t < tp || span <= 0 || K.trans === 'cut') return val;
    const u = (t - tp) / span, e = K.trans === 'push' ? smooth((u - 0.7) / 0.3) : smooth(u);
    return val + (k[p] - val) * e;
  }
  return val;
}
// A keyed choice (the surface): held from each cue. Before a glide or push cue that changes it, the
// change is in progress: { v: from, to, u: 0..1 }. EVOLVE = longest change, in seconds.
const EVOLVE = 1.6;
export function keyChoice(project, id, p, t, base, cues = sortedCues(project)) {
  let val = base;
  for (let j = 0; j < cues.length; j++) {
    const K = cues[j], k = K.objs && K.objs[id];
    if (!k || !(p in k)) continue;
    if (t >= K.t) { val = k[p]; continue; }
    if (k[p] === val || K.trans === 'cut') return { v: val };
    const tp = j > 0 ? cues[j - 1].t : 0, span = Math.min(EVOLVE, K.t - tp), u = (t - (K.t - span)) / span;
    return u > 0 && span > 0 ? { v: val, to: k[p], u: smooth(u) } : { v: val };
  }
  return { v: val };
}
export const isKeyed = (project, id, p) => project.cues.some((c) => c.objs && c.objs[id] && p in c.objs[id]);

export function keyState(project, id, t) {
  const cues = sortedCues(project), out = {};
  for (const p in NEUTRAL) out[p] = keyValue(project, id, p, t, NEUTRAL[p], cues);
  return out;
}

// ---- beat reactions ----
export const REACTIONS = [['none', 'None'], ['pulse', 'Pulse'], ['hop', 'Hop'], ['spin', 'Spin step'], ['burst', 'Burst'], ['swap', 'Swap']];
export const REACTION_HINT = {
  none: 'Holds still (cue keys and Spin still apply).',
  pulse: 'Swells bigger on each hit and settles back.',
  hop: 'Jumps up on each hit and lands again.',
  spin: 'Turns a step on each hit.',
  burst: 'Bursts outward on each hit (copies fly apart) and pulls back together.',
  swap: 'All objects set to Swap take turns: one shows at a time, the next one on each hit.',
};
export const defaultMotion = () => ({ mode: 'none', trigger: 'kick', amount: 0.6, ripple: 0, spin: 0 });

export function reaction(m, t, ctx) {
  const r = { size: 1, turn: 0, lift: 0, spread: 1 };
  if (!m || m.mode === 'none' || m.mode === 'swap') return r;
  const h = trig(ctx, m.trigger, t, false);
  if (h.dt > 1e8) return r;
  const a = m.amount;
  if (m.mode === 'pulse') r.size = 1 + a * 0.3 * h.v * Math.exp(-h.dt / 0.14);
  else if (m.mode === 'hop') { const T = 0.32; r.lift = h.dt < T ? a * 0.45 * h.v * Math.sin((Math.PI * h.dt) / T) : 0; }
  else if (m.mode === 'spin') r.turn = (h.k + smooth(h.dt / 0.2)) * 90 * a;
  else if (m.mode === 'burst') {
    const e = h.v * smooth(h.dt / 0.04) * Math.exp(-h.dt / 0.28);
    r.spread = 1 + a * 1.6 * e; r.size = 1 + a * 0.18 * e; r.turn = a * 35 * e;
  }
  return r;
}

// Swap group: which object is on, and how far its pop-in has got.
export function swapState(project, t, ctx) {
  const S = project.objects.filter((o) => !o.hidden && o.motion && o.motion.mode === 'swap' && (o.fx || []).some((f) => f.type === 'motion' && f.on));
  if (S.length < 2) return null;
  const h = trig(ctx, S[0].motion.trigger, t, false);
  if (h.dt > 1e8) return { on: S[0].id, pop: 1 };
  return { on: S[(h.k + 1) % S.length].id, pop: smooth(h.dt / 0.08) };
}

// Slow constant spin, in degrees per bar.
export const spinAngle = (m, t, bpm) => (m && m.spin ? (m.spin * t) / (240 / (bpm || 120)) : 0);
