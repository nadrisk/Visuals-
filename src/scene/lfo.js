// LFOs: slow (or fast) waves that move a parameter by themselves, synced to the beat or free.
// Pure functions of time, so preview and export match. Each LFO adds depth × wave (-1..1) to one
// target; several LFOs on the same target add up.
export const MAX_LFOS = 4;
export const SHAPES = [['sine', 'Sine'], ['triangle', 'Triangle'], ['saw', 'Saw'], ['square', 'Square'], ['random', 'Random']];
// period in beats
export const RATES = [[0.25, '1/16'], [0.5, '1/8'], [1, '1/4'], [2, '1/2'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];

export const newLfo = (v = {}) => ({
  id: Math.random().toString(36).slice(2, 9), target: 'cam.roll', shape: 'sine', sync: true, beats: 4, hz: 0.5, depth: 0.5, phase: 0, ...v,
});

const hash = (k) => { let h = (k * 374761393 + 1442695041) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Wave of one LFO at time t, in -1..1. ctx = { bpm, offset }.
export function wave(l, t, ctx) {
  const period = l.sync ? (l.beats * 60) / (ctx.bpm || 120) : 1 / Math.max(0.01, l.hz);
  const c = (t - (l.sync ? ctx.offset || 0 : 0)) / period + (l.phase || 0), x = c - Math.floor(c);
  switch (l.shape) {
    case 'triangle': return 1 - 4 * Math.abs(x - 0.5);
    case 'saw': return 2 * x - 1;
    case 'square': return x < 0.5 ? 1 : -1;
    case 'random': { // a new value every cycle, eased in quickly so it never clicks
      const k = Math.floor(c), a = hash(k - 1) * 2 - 1, b = hash(k) * 2 - 1, u = Math.min(1, x / 0.15);
      return a + (b - a) * u * u * (3 - 2 * u);
    }
    default: return Math.sin(x * Math.PI * 2);
  }
}

// Sum of all LFOs per target: { [target]: { v, d } } (v = depth × wave, d = total depth).
export function lfoMods(project, t, ctx) {
  const out = {};
  for (const l of project.lfos || []) {
    if (!l.target || !l.depth) continue;
    const m = out[l.target] || (out[l.target] = { v: 0, d: 0 });
    m.v += l.depth * wave(l, t, ctx); m.d += Math.abs(l.depth);
  }
  return out;
}
export const modV = (mods, key) => (mods && mods[key] ? mods[key].v : 0);
// one-sided version (0..2·depth), for things that may only go up, like lift
export const modUp = (mods, key) => (mods && mods[key] ? mods[key].v + mods[key].d : 0);

// Everything an LFO can move, with how far a full-depth wave takes it.
export function lfoTargets(project) {
  const out = [
    ['cam.roll', 'Camera · roll (±45°)'], ['cam.zoom', 'Camera · zoom'], ['cam.orbit', 'Camera · orbit (±90°)'], ['cam.dist', 'Camera · distance'],
  ];
  for (const o of project.objects) {
    out.push([`obj.${o.id}.turn`, `${o.name} · turn (±180°)`], [`obj.${o.id}.size`, `${o.name} · size`], [`obj.${o.id}.lift`, `${o.name} · lift`]);
    if ((o.fx || []).some((f) => f.type === 'slice')) out.push([`obj.${o.id}.separate`, `${o.name} · slice separate`], [`obj.${o.id}.focus`, `${o.name} · slice focus (sweeps along)`], [`obj.${o.id}.shift`, `${o.name} · slice shift`]);
    if ((o.fx || []).some((f) => f.type === 'deform')) out.push([`obj.${o.id}.deform`, `${o.name} · deform amount`]);
  }
  (project.emitters || []).forEach((e, i) => {
    out.push([`em.${i}.power`, `Emitter ${i + 1} · brightness`], [`em.${i}.angle`, `Emitter ${i + 1} · position (±180°)`]);
  });
  out.push(['grade.exposure', 'Grade · exposure'], ['grade.saturation', 'Grade · saturation'], ['grade.warmth', 'Grade · warmth']);
  return out;
}
