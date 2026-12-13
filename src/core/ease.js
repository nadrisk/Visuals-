// Easing curves (AE / CapCut style). All take p in [0,1] and return eased value.
const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);
const bounceOut = (p) => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
export const EASES = {
  linear: (p) => p,
  easeIn: (p) => p * p * p,
  easeOut: (p) => 1 - Math.pow(1 - p, 3),
  easeInOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  back: (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
  elastic: (p) => (p === 0 ? 0 : p === 1 ? 1 : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounce: bounceOut,
};
export const EASE_OPTIONS = [
  ['linear', 'Linear'], ['easeIn', 'Ease in'], ['easeOut', 'Ease out'], ['easeInOut', 'Ease in-out'],
  ['back', 'Back (overshoot)'], ['elastic', 'Elastic'], ['bounce', 'Bounce'],
];
export const ease = (name, p) => (EASES[name] || EASES.linear)(clamp01(p));

// Smooth deterministic noise in [-1,1] (sum of incommensurate sines); seed shifts phase.
export function noise1(t, seed = 0) {
  const s = seed * 12.9898;
  return (Math.sin(t * 1.0 + s) * 0.5 + Math.sin(t * 2.137 + 1.3 + s * 1.7) * 0.3 + Math.sin(t * 4.371 + 2.1 + s * 2.3) * 0.2);
}
