// Six locked camera moves. Every position is computed from the scene's size, so it always frames the
// whole scene, never goes below the floor, and never enters the scene's bounding sphere (except Focus).
import { Vector3 } from '@babylonjs/core';
import { pv, SHOT_COMMON, SHOT_TYPES, LENSES } from '../core/params.js';
import { ease, noise1 } from '../core/ease.js';
import { beatIndex, beatCellStart, modSource, audio } from '../core/audio.js';

const hash = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const D2R = Math.PI / 180;

export function shotAt(shots, t) {
  let acc = 0;
  for (let i = 0; i < shots.length; i++) {
    const d = shots[i].dur;
    if (t < acc + d || i === shots.length - 1) return { shot: shots[i], index: i, lt: t - acc, start: acc };
    acc += d;
  }
  return null;
}

function sph(C, d, azDeg, elDeg) {
  const a = azDeg * D2R, e = elDeg * D2R;
  return new Vector3(C.x + d * Math.cos(e) * Math.sin(a), C.y + d * Math.sin(e), C.z - d * Math.cos(e) * Math.cos(a));
}

// Beat-cut mode: switch shot every N beats (in order or shuffled); each cut restarts its move.
export function shotAtBeat(project, t) {
  const n = project.shots.length; if (!n) return null;
  const k = beatIndex(t, project.cutEvery);
  let index = ((k % n) + n) % n;
  if (project.cutOrder === 'random' && n > 1) {
    index = Math.floor(hash(k) * n);
    if (index === Math.floor(hash(k - 1) * n)) index = (index + 1) % n;
  }
  const start = beatCellStart(t, project.cutEvery);
  const len = (60 / audio.bpm) * project.cutEvery;
  return { shot: project.shots[index], index, lt: t - start, start, len };
}

export function evalCamera(project, t, bounds, liveSphere, aspect) {
  const cur = project.camMode === 'beat' ? shotAtBeat(project, t) : shotAt(project.shots, t);
  const { C, R } = bounds;
  if (!cur) return { pos: new Vector3(0, 2, -8), target: C, fov: 45 * D2R };
  const s = cur.shot, lt = cur.lt;
  const P = (k) => pv(s, k, SHOT_TYPES[s.type].params[k] ? SHOT_TYPES[s.type].params : SHOT_COMMON, t);
  const p = ease(s.ease, Math.min(1, lt / (cur.len || s.dur)));
  const punch = pv(s, 'punch', SHOT_COMMON, t);
  const vfov = (LENSES[s.lens] || 45) * D2R * (1 - 0.22 * punch * modSource('kick', t));
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const fit = (r) => r / Math.sin(Math.min(vfov, hfov) / 2);
  const frame = P('frame');
  let pos, target = C.clone();

  switch (s.type) {
    case 'orbit':
      pos = sph(C, fit(R) * frame, P('start') + P('speed') * lt, P('elev')); break;
    case 'focus': {
      const ls = (s.target && liveSphere(s.target)) || { c: C, r: R };
      target = ls.c;
      const z = P('from') + (P('to') - P('from')) * p;
      pos = sph(ls.c, fit(Math.max(0.3, ls.r)) * z, P('angle'), P('elev')); break;
    }
    case 'worm': {
      const d = fit(R) * frame * (1.15 - 0.4 * P('push') * p);
      const az = (P('start') + P('turn') * p) * D2R;
      const dh = Math.max(d, R * 1.1);
      pos = new Vector3(C.x + dh * Math.sin(az), 0.12, C.z - dh * Math.cos(az));
      target = new Vector3(C.x, C.y + R * 0.45, C.z); break;
    }
    case 'bird':
      pos = sph(C, fit(R) * frame, P('start') + P('spin') * lt, P('tilt')); break;
    case 'push': {
      const z = P('from') + (P('to') - P('from')) * p;
      pos = sph(C, fit(R) * z, P('angle'), P('elev')); break;
    }
    case 'slide': {
      const dir = s.dir === 'left' ? -1 : 1;
      pos = sph(C, fit(R) * frame, dir * P('arc') * (p - 0.5), P('elev')); break;
    }
  }
  // Shake (handheld feel) — deterministic noise.
  const sh = pv(s, 'shake', SHOT_COMMON, t);
  if (sh > 0) {
    const k = sh * 0.035 * Vector3.Distance(pos, target), f = t * 9;
    const off = new Vector3(noise1(f, 1), noise1(f, 2), noise1(f, 3)).scale(k);
    pos.addInPlace(off); target = target.add(new Vector3(noise1(f, 4), noise1(f, 5), noise1(f, 6)).scale(k * 0.6));
  }
  if (pos.y < 0.08) pos.y = 0.08; // never below the floor
  return { pos, target, fov: vfov, index: cur.index };
}
