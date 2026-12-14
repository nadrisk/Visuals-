// The effects stack. Effects are optional and per object; an object shows only the ones you add.
// Their settings live on the object (o.array, o.motion, …); o.fx lists which are added, in order,
// and whether each is on. Turning one off keeps its settings.
import { defaultArray, defaultMotion } from './motion.js';
import { defaultSlice } from './slice.js';
import { defaultDeform } from './deform.js';

export const defaultEcho = () => ({ style: 'ghost', count: 4, lag: 0.25, fade: 0.5, shrink: 0, tint: 0 });

export const EFFECTS = {
  copies: { label: 'Copies', icon: '⁂', desc: 'Repeat it in a line, ring, grid, stack or scatter.' },
  slice: { label: 'Slice', icon: '≡', desc: 'Cut it into colored pieces that can float apart.' },
  deform: { label: 'Deform', icon: '∿', desc: 'Twist, bend, bulge, melt or wobble the shape.' },
  echo: { label: 'Echo trail', icon: '⋰', desc: 'Afterimages that trail behind it as it moves.' },
  motion: { label: 'Beat motion', icon: '♫', desc: 'Pulse, hop or burst on the beat, and a slow spin.' },
};

export const fxOf = (o, type) => (o.fx || []).find((f) => f.type === type) || null;
export const fxOn = (o, type) => { const f = fxOf(o, type); return !!(f && f.on); };
// What the scene uses: an effect that is off or not added counts as absent.
export const activeArray = (o) => (fxOn(o, 'copies') ? o.array : null);
export const activeMotion = (o) => (fxOn(o, 'motion') ? o.motion : null);
export const activeSlice = (o) => (fxOn(o, 'slice') ? o.slice : null);
export const activeDeform = (o) => (fxOn(o, 'deform') && o.deform ? o.deform : null);
export const activeEcho = (o) => (fxOn(o, 'echo') && o.echo ? o.echo : null);

export function addFx(o, type) {
  o.fx = o.fx || [];
  if (fxOf(o, type)) { fxOf(o, type).on = true; return; }
  if (type === 'copies' && o.array.kind === 'none') o.array.kind = 'line';
  if (type === 'slice') o.slice = { ...defaultSlice(), ...o.slice };
  if (type === 'deform') o.deform = { ...defaultDeform(), ...o.deform };
  if (type === 'echo') o.echo = { ...defaultEcho(), ...o.echo };
  o.fx.push({ type, on: true });
}
export function removeFx(o, type) {
  o.fx = (o.fx || []).filter((f) => f.type !== type);
  if (type === 'copies') o.array = defaultArray();
  if (type === 'motion') o.motion = defaultMotion();
  if (type === 'slice') o.slice = defaultSlice();
  if (type === 'deform') o.deform = defaultDeform();
  if (type === 'echo') o.echo = defaultEcho();
}
// Projects saved before the effects stack: anything in use becomes an effect.
export function fxFromLegacy(o) {
  if (o.fx) return;
  o.fx = [];
  if (o.array && o.array.kind !== 'none') o.fx.push({ type: 'copies', on: true });
  if (o.motion && (o.motion.mode !== 'none' || o.motion.spin)) o.fx.push({ type: 'motion', on: true });
}
