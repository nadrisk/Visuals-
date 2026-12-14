// One-tap arrangements for the whole scene. Objects stacked on others follow their base.
import { separate } from './objects.js';

export const ARRANGE = [['line', '▭ Line up'], ['circle', '◯ Circle'], ['hero', '★ Hero'], ['spread', '↔ Spread'], ['center', '⊙ Center']];

export function arrange(p, objects, kind) {
  const list = p.objects.filter((o) => !o.hidden && o.place !== 'on' && !o.cluster);
  if (!list.length) return;
  const F = new Map(list.map((o) => [o.id, objects.footprint(o)])), gap = 0.15;
  const r = (o) => F.get(o.id).r;
  if (kind === 'line') {
    const sorted = [...list].sort((a, b) => a.x - b.x);
    const total = sorted.reduce((s, o) => s + 2 * r(o), 0) + gap * (sorted.length - 1);
    let x = -total / 2;
    for (const o of sorted) { o.x = x + r(o); o.z = 0; x += 2 * r(o) + gap; }
  } else if (kind === 'circle') {
    if (list.length < 3) return arrange(p, objects, 'line');
    const sorted = [...list].sort((a, b) => Math.atan2(a.x, -a.z) - Math.atan2(b.x, -b.z));
    const total = sorted.reduce((s, o) => s + 2 * r(o) + gap, 0), R = Math.max(total / (2 * Math.PI), Math.max(...sorted.map(r)) * 1.2);
    let acc = 0;
    for (const o of sorted) { const a = ((acc + r(o)) / total) * Math.PI * 2; o.x = Math.sin(a) * R; o.z = -Math.cos(a) * R; acc += 2 * r(o) + gap; }
  } else if (kind === 'hero') {
    const size = (o) => { const f = F.get(o.id); return f.r * (f.y1 - f.y0); };
    const [hero, ...rest] = [...list].sort((a, b) => size(b) - size(a));
    hero.x = 0; hero.z = 0;
    if (rest.length) {
      const R = r(hero) + Math.max(...rest.map(r)) + 0.35, spread = Math.min(150, 50 * rest.length);
      rest.forEach((o, i) => { const a = (((rest.length === 1 ? 0.5 : i / (rest.length - 1)) - 0.5) * spread + 180) * Math.PI / 180; o.x = Math.sin(a) * R; o.z = -Math.cos(a) * R; });
    }
  } else if (kind === 'spread' || kind === 'center') {
    const cx = list.reduce((s, o) => s + o.x, 0) / list.length, cz = list.reduce((s, o) => s + o.z, 0) / list.length;
    const k = kind === 'spread' ? 1.3 : 1;
    for (const o of list) { o.x = (o.x - cx) * k; o.z = (o.z - cz) * k; }
  }
  separate(p, objects);
}
