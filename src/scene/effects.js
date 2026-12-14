// The effects stack. Effects are optional and per object; an object shows only the ones you add.
// Their settings live on the object (o.array, o.motion, …); o.fx lists which are added, in order,
// and whether each is on. Turning one off keeps its settings.
import { defaultArray, defaultMotion } from './motion.js';

export const EFFECTS = {
  copies: { label: 'Copies', icon: '⁂', desc: 'Repeat it in a line, ring, grid, stack or scatter.' },
  motion: { label: 'Beat motion', icon: '♫', desc: 'Pulse, hop or step-turn on the beat, and a slow spin.' },
};

export const fxOf = (o, type) => (o.fx || []).find((f) => f.type === type) || null;
export const fxOn = (o, type) => { const f = fxOf(o, type); return !!(f && f.on); };
// What the scene uses: an effect that is off or not added counts as absent.
export const activeArray = (o) => (fxOn(o, 'copies') ? o.array : null);
export const activeMotion = (o) => (fxOn(o, 'motion') ? o.motion : null);

export function addFx(o, type) {
  o.fx = o.fx || [];
  if (fxOf(o, type)) { fxOf(o, type).on = true; return; }
  if (type === 'copies' && o.array.kind === 'none') o.array.kind = 'line';
  o.fx.push({ type, on: true });
}
export function removeFx(o, type) {
  o.fx = (o.fx || []).filter((f) => f.type !== type);
  if (type === 'copies') o.array = defaultArray();
  if (type === 'motion') o.motion = defaultMotion();
}
// Projects saved before the effects stack: anything in use becomes an effect.
export function fxFromLegacy(o) {
  if (o.fx) return;
  o.fx = [];
  if (o.array && o.array.kind !== 'none') o.fx.push({ type: 'copies', on: true });
  if (o.motion && (o.motion.mode !== 'none' || o.motion.spin)) o.fx.push({ type: 'motion', on: true });
}
