// Cluster: up to 16 objects glued into one collage. Every piece stays a
// normal object (surfaces, detail, effects all work); the cluster only decides where each piece
// sits: packed tightly around one center, tilted at random, pushed apart by Spacing.
// Each member keeps o.cluster (the cluster id) and o.cl = { x, y, z, rx, rz }: its offset from the
// center for a cluster of size 1 and spacing 0, and its tilt.
import { trig } from './rhythm.js';
import { keyValue } from './motion.js';
import { modV } from './lfo.js';

export const MAX_MEMBERS = 16;
export const CL_SPINS = [[0, 'Off'], [2, '2 bars'], [4, '4'], [8, '8'], [16, '16']];
const D2R = Math.PI / 180, MIN_FLOAT = 0.08;

export const newCluster = (v = {}) => ({
  id: 'cl' + Math.random().toString(36).slice(2, 8), name: 'Cluster', x: 0, z: 0, lift: 0.25, size: 1, turn: 0,
  spacing: 0, vary: 0, seed: Math.floor(Math.random() * 1e6), spin: 0, burst: 0, on: 'kick', ...v,
});

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const membersOf = (p, C) => p.objects.filter((o) => o.cluster === C.id);
export const clusterOf = (p, o) => (o && o.cluster ? (p.clusters || []).find((c) => c.id === o.cluster) : null);

// Radius of a member in cluster units (size 1).
const radiusOf = (o, objects, C) => {
  const f = objects ? objects.footprint(o) : null, r = f ? Math.max(f.r1, f.hy) : 0.5 * o.size;
  return r / Math.max(0.05, C.size);
};

// Size mix: each piece gets its own size (0.4x to 2.5x at full mix) from a fixed random value, so
// big pieces swallow small ones and poke through them while they stay where they were packed.
const hash = (id) => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) / 4294967295) * 2 - 1; };
export const mixOf = (C, o, extra = 0) => Math.pow(2.5, Math.max(0, Math.min(1, (C.vary || 0) + extra)) * (o.cl && o.cl.v != null ? o.cl.v : hash(o.id)));

// Pack the members: the biggest in the middle, each next one slides in from a random side until
// it just touches (a little overlap, so they read as glued together). Deterministic per seed.
export function packCluster(p, objects, C) {
  const list = membersOf(p, C); if (!list.length) return;
  const R = rng(C.seed), rad = new Map(list.map((o) => [o.id, radiusOf(o, objects, C)]));
  const order = [...list].sort((a, b) => rad.get(b.id) - rad.get(a.id)), placed = [];
  for (const o of order) {
    const r = rad.get(o.id); let best = null;
    if (!placed.length) best = [0, 0, 0];
    else for (let k = 0; k < 28; k++) {
      const u = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - u * u), dir = [Math.cos(a) * s, u * 0.75, Math.sin(a) * s];
      let d = 0;
      for (; d < 12; d += 0.02) {
        const q = dir.map((v) => v * d);
        if (placed.every((P) => Math.hypot(q[0] - P.q[0], q[1] - P.q[1], q[2] - P.q[2]) >= (r + P.r) * 0.72)) break;
      }
      if (!best || d < best.d) best = Object.assign(dir.map((v) => v * d), { d });
    }
    placed.push({ o, r, q: [best[0], best[1], best[2]] });
  }
  const cx = placed.reduce((s, P) => s + P.q[0], 0) / placed.length, cy = placed.reduce((s, P) => s + P.q[1], 0) / placed.length, cz = placed.reduce((s, P) => s + P.q[2], 0) / placed.length;
  for (const P of placed) {
    P.o.cl = { x: P.q[0] - cx, y: P.q[1] - cy, z: P.q[2] - cz, rx: (R() * 2 - 1) * 35, rz: (R() * 2 - 1) * 35, v: Math.round((R() * 2 - 1) * 1000) / 1000 };
    P.o.turn = Math.round(R() * 360);
  }
  layoutCluster(p, objects, C);
}

// Height of the cluster's center so its lowest piece clears the floor.
function centerHeight(p, objects, C, k) {
  let low = 0;
  for (const o of membersOf(p, C)) if (o.cl) low = Math.min(low, o.cl.y * k - radiusOf(o, objects, C) * C.size * mixOf(C, o));
  return C.lift + MIN_FLOAT - low;
}

// Rest positions written into the members, so framing, the floor pad and bounds see them.
export function layoutCluster(p, objects, C) {
  const k = C.size * (1 + Math.max(-1, C.spacing)), cy = centerHeight(p, objects, C, C.size * (1 + Math.max(0, C.spacing)));
  const a = C.turn * D2R, ca = Math.cos(a), sa = Math.sin(a);
  for (const o of membersOf(p, C)) {
    if (!o.cl) continue;
    const hy = (objects ? objects.footprint(o).hy : 0.5 * o.size) * mixOf(C, o);
    o.place = 'float'; delete o.on;
    o.x = Math.round((C.x + (o.cl.x * ca + o.cl.z * sa) * k) * 1000) / 1000;
    o.z = Math.round((C.z + (-o.cl.x * sa + o.cl.z * ca) * k) * 1000) / 1000;
    o.height = Math.max(MIN_FLOAT, cy + o.cl.y * k - hy);
  }
}

// Where a member is at time t (spacing keys, LFOs, burst on the beat, spin). Returns the member's
// center and extra turn, or null if it is not in a cluster.
export function memberPose(project, objects, o, t, ctx, mods) {
  const C = clusterOf(project, o); if (!C || !o.cl) return null;
  const bpm = (ctx && ctx.bpm) || 120, bar = (60 / bpm) * 4;
  let sp = keyValue(project, C.id, 'spacing', t, C.spacing) + modV(mods, `cl.${C.id}.spacing`);
  if (C.burst > 0 && ctx) { const h = trig(ctx, C.on || 'kick', t, false); if (h.dt < 1e8) sp += C.burst * 1.2 * h.v * Math.exp(-h.dt / 0.18); }
  const size = C.size * Math.max(0.05, 1 + 0.5 * modV(mods, `cl.${C.id}.size`));
  const k = size * (1 + Math.max(-1, sp)); // -1: every piece's center meets in the middle
  const turn = C.turn + 180 * modV(mods, `cl.${C.id}.turn`) + (C.spin > 0 ? (360 * (t - ((ctx && ctx.offset) || 0))) / (C.spin * bar) : 0);
  const a = turn * D2R, ca = Math.cos(a), sa = Math.sin(a);
  const cy = centerHeight(project, objects, C, C.size * (1 + Math.max(0, C.spacing))) + 0.5 * Math.max(0, modV(mods, `cl.${C.id}.lift`));
  return {
    x: C.x + (o.cl.x * ca + o.cl.z * sa) * k, z: C.z + (-o.cl.x * sa + o.cl.z * ca) * k, y: cy + o.cl.y * k,
    turn: turn - C.turn, rx: o.cl.rx || 0, rz: o.cl.rz || 0, scale: (size / C.size) * mixOf(C, o, 0.5 * modV(mods, `cl.${C.id}.vary`)),
  };
}

// Remove clusters with no members left, and member marks pointing at missing clusters.
export function tidyClusters(p) {
  p.clusters = (p.clusters || []).filter((C) => p.objects.some((o) => o.cluster === C.id));
  for (const o of p.objects) if (o.cluster && !p.clusters.some((C) => C.id === o.cluster)) { delete o.cluster; delete o.cl; }
}

// Turn the cluster back into separate objects, each where it is now.
export function ungroup(p, objects, C) {
  layoutCluster(p, objects, C);
  for (const o of membersOf(p, C)) {
    delete o.cluster;
    if (o.cl) { o.tilt = [o.cl.rx, o.cl.rz]; delete o.cl; }
  }
  tidyClusters(p);
}
