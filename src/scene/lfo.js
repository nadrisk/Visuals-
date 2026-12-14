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

// Which tab an LFO lives in, from its target.
export function lfoTab(target) {
  const k = (target || '').split('.')[0];
  return k === 'obj' || k === 'cl' ? 'obj' : k === 'em' || k === 'light' ? 'light' : k === 'grade' || k === 'look' ? 'look' : 'cam';
}
export const TAB_DEFAULT = { cam: 'cam.roll', look: 'look.hue', light: 'light.key' };

// Everything an LFO can move in one tab, with how far a full-depth wave takes it. For objects,
// only the one object's own targets (objId).
export function lfoTargets(project, tab = 'all', objId = null) {
  const out = [];
  const want = (t) => tab === 'all' || tab === t;
  if (want('cam')) out.push(['cam.roll', 'Roll (±45°)'], ['cam.zoom', 'Zoom'], ['cam.orbit', 'Orbit (±90°)'], ['cam.dist', 'Distance'],
    ['cam.height', 'Height (±30°)'], ['cam.tilt', 'Look up (±20°)'], ['cam.glitch', 'Glitch amount']);
  if (want('obj')) for (const C of project.clusters || []) {
    if (objId && C.id !== objId) continue;
    const pre = objId ? '' : `${C.name} · `;
    out.push([`cl.${C.id}.spacing`, `${pre}Spacing`], [`cl.${C.id}.turn`, `${pre}Turn (±180°)`], [`cl.${C.id}.size`, `${pre}Size`], [`cl.${C.id}.lift`, `${pre}Lift`], [`cl.${C.id}.vary`, `${pre}Size mix`]);
  }
  if (want('obj')) for (const o of project.objects) {
    if (objId && o.id !== objId) continue;
    const pre = objId ? '' : `${o.name} · `, id = o.id;
    out.push([`obj.${id}.turn`, `${pre}Turn (±180°)`], [`obj.${id}.size`, `${pre}Size`], [`obj.${id}.lift`, `${pre}Lift`],
      [`obj.${id}.x`, `${pre}Sideways`], [`obj.${id}.z`, `${pre}Forward / back`], [`obj.${id}.hue`, `${pre}Color shift`]);
    if ((o.fx || []).some((f) => f.type === 'slice')) out.push([`obj.${id}.separate`, `${pre}Slice separate`], [`obj.${id}.focus`, `${pre}Slice focus (sweeps along)`], [`obj.${id}.shift`, `${pre}Slice shift`]);
    if ((o.fx || []).some((f) => f.type === 'deform')) out.push([`obj.${id}.deform`, `${pre}Deform amount`]);
    if (o.shape === 'bloom' || (o.fx || []).some((f) => f.type === 'bloom')) out.push([`obj.${id}.bloom`, `${pre}Bloom amount`]);
    if (o.material && o.material.detail && o.material.detail.kind !== 'none') out.push([`obj.${id}.detail`, `${pre}Detail amount`]);
    if (o.split && o.split.kind && o.split.kind !== 'none' && (o.zones || []).length) out.push([`obj.${id}.splitShift`, `${pre}Split shift`], [`obj.${id}.splitTwist`, `${pre}Split twist`], [`obj.${id}.splitCount`, `${pre}Split count`]);
  }
  if (want('look')) out.push(['look.hue', 'Hue shift (everything)'], ['look.bghue', 'Hue shift (background)'], ['grade.exposure', 'Exposure'], ['grade.saturation', 'Saturation'],
    ['grade.warmth', 'Warmth'], ['grade.contrast', 'Contrast'], ['grade.vignette', 'Vignette']);
  if (want('light')) {
    out.push(['light.key', 'Key light · brightness'], ['light.keyAngle', 'Key light · side (±90°)'], ['light.rim', 'Rim light · brightness']);
    (project.emitters || []).forEach((e, i) => {
      out.push([`em.${i}.power`, `Emitter ${i + 1} · brightness`], [`em.${i}.angle`, `Emitter ${i + 1} · position (±180°)`],
        [`em.${i}.size`, `Emitter ${i + 1} · size`], [`em.${i}.hue`, `Emitter ${i + 1} · color shift`]);
    });
  }
  return out;
}
