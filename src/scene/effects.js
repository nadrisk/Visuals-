// The effects stack. Effects are optional and per object; an object shows only the ones you add.
// Their settings live on the object (o.array, o.motion, …); o.fx lists which are added, in order,
// and whether each is on. Turning one off keeps its settings.
import { defaultArray, defaultMotion } from './motion.js';
import { defaultSlice } from './slice.js';
import { defaultDeform, defaultBloom } from './deform.js';

export const defaultEcho = () => ({ style: 'ghost', count: 4, lag: 0.25, fade: 0.5, shrink: 0, tint: 0 });

export const EFFECTS = {
  copies: { label: 'Copies', icon: '⁂', desc: 'Repeat it in a line, ring, grid, stack or scatter.' },
  slice: { label: 'Slice', icon: '≡', desc: 'Cut it into colored pieces that can float apart.' },
  deform: { label: 'Deform', icon: '∿', desc: 'Twist, bend, bulge, melt or wobble the shape.' },
  echo: { label: 'Echo trail', icon: '⋰', desc: 'Afterimages that trail behind it as it moves.' },
  motion: { label: 'Beat motion', icon: '♫', desc: 'Pulse, hop or burst on the beat, and a slow spin.' },
  bloom: { label: 'Sound bloom', icon: '✿', desc: 'Swells with the bass, ripples with the mids, spikes with the highs.' },
};

export const fxOf = (o, type) => (o.fx || []).find((f) => f.type === type) || null;
export const fxOn = (o, type) => { const f = fxOf(o, type); return !!(f && f.on); };
// What the scene uses: an effect that is off or not added counts as absent.
export const activeArray = (o) => (fxOn(o, 'copies') ? o.array : null);
export const activeMotion = (o) => (fxOn(o, 'motion') ? o.motion : null);
export const activeSlice = (o) => (fxOn(o, 'slice') ? o.slice : null);
export const activeDeform = (o) => (fxOn(o, 'deform') && o.deform ? o.deform : null);
export const activeEcho = (o) => (fxOn(o, 'echo') && o.echo ? o.echo : null);
// The Sound bloom shape always blooms; any other object blooms once the effect is added.
export const activeBloom = (o) => (o.kind === 'shape' && o.shape === 'bloom' ? o.bloom : fxOn(o, 'bloom') && o.bloom ? o.bloom : null);

export function addFx(o, type) {
  o.fx = o.fx || [];
  if (fxOf(o, type)) { fxOf(o, type).on = true; return; }
  if (type === 'copies' && o.array.kind === 'none') o.array.kind = 'line';
  if (type === 'slice') o.slice = { ...defaultSlice(), ...o.slice };
  if (type === 'deform') o.deform = { ...defaultDeform(), ...o.deform };
  if (type === 'echo') o.echo = { ...defaultEcho(), ...o.echo };
  if (type === 'bloom') o.bloom = { ...defaultBloom(), amount: 0.5, ...o.bloom };
  o.fx.push({ type, on: true });
}
export function removeFx(o, type) {
  o.fx = (o.fx || []).filter((f) => f.type !== type);
  if (type === 'copies') o.array = defaultArray();
  if (type === 'motion') o.motion = defaultMotion();
  if (type === 'slice') o.slice = defaultSlice();
  if (type === 'deform') o.deform = defaultDeform();
  if (type === 'echo') o.echo = defaultEcho();
  if (type === 'bloom' && !(o.kind === 'shape' && o.shape === 'bloom')) delete o.bloom;
}
// Projects saved before the effects stack: anything in use becomes an effect.
export function fxFromLegacy(o) {
  if (o.fx) return;
  o.fx = [];
  if (o.array && o.array.kind !== 'none') o.fx.push({ type: 'copies', on: true });
  if (o.motion && (o.motion.mode !== 'none' || o.motion.spin)) o.fx.push({ type: 'motion', on: true });
}

// Recipes: a few effects set up together as a starting point. A recipe replaces the object's
// effects (undo brings them back); everything stays editable afterwards.
export const RECIPES = {
  explode: {
    label: 'Exploding stack', desc: 'A stack of copies that blows apart in slices on the kick.', fx: ['copies', 'slice', 'motion'],
    set: (o) => { Object.assign(o.array, { kind: 'stack', count: 4, spacing: 0.05 }); Object.assign(o.slice, { dir: 'layers', count: 6, style: 'explode', separate: 0.15, burst: 0.9, trigger: 'kick', color: 'palette' }); Object.assign(o.motion, { mode: 'pulse', amount: 0.4 }); },
  },
  melt: {
    label: 'Melting chrome', desc: 'Chrome that slowly sags into a puddle, with a soft ghost trail.', fx: ['deform', 'echo', 'motion'],
    set: (o) => { Object.assign(o.material, { preset: 'chrome', gloss: 0.95 }); Object.assign(o.deform, { kind: 'melt', amount: 0.65 }); Object.assign(o.echo, { style: 'ghost', count: 3, lag: 0.3 }); Object.assign(o.motion, { mode: 'none', spin: 30 }); },
  },
  jelly: {
    label: 'Jelly bounce', desc: 'See-through jelly that hops and wobbles on every kick.', fx: ['deform', 'motion'],
    set: (o) => { Object.assign(o.material, { preset: 'jelly' }); Object.assign(o.deform, { kind: 'wobble', amount: 0.9, speed: 1 }); Object.assign(o.motion, { mode: 'hop', trigger: 'kick', amount: 0.6 }); },
  },
  ghost: {
    label: 'Ghost spin', desc: 'Spins with a long fading trail; steps around on the beat.', fx: ['echo', 'motion'],
    set: (o) => { Object.assign(o.echo, { style: 'ghost', count: 6, lag: 0.12, fade: 0.4 }); Object.assign(o.motion, { mode: 'spin', trigger: 'beat', amount: 0.5, spin: 90 }); },
  },
  candy: {
    label: 'Candy slices', desc: 'Palette-colored slices floating a little apart.', fx: ['slice', 'motion'],
    set: (o) => { Object.assign(o.slice, { dir: 'layers', count: 10, style: 'spread', color: 'palette', separate: 0.45, float: 0.6 }); Object.assign(o.motion, { mode: 'none', spin: 20 }); },
  },
  ring: {
    label: 'Twisted ring', desc: 'A ring of twisted copies in different sizes, turning slowly.', fx: ['copies', 'deform', 'motion'],
    set: (o) => { Object.assign(o.array, { kind: 'ring', count: 10, spacing: 0.4, vary: 0.5 }); Object.assign(o.deform, { kind: 'twist', amount: 0.6 }); Object.assign(o.motion, { mode: 'none', spin: 25 }); },
  },
};
export function applyRecipe(o, key) {
  const r = RECIPES[key]; if (!r) return;
  for (const f of [...(o.fx || [])]) removeFx(o, f.type);
  for (const t of r.fx) addFx(o, t);
  r.set(o);
}
