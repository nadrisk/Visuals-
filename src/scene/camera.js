// Cue camera. Each cue is a destination: what to look at (whole scene or one object), from which
// side, how high, how close and through which lens. Between cues the camera travels on a smooth
// curve whose speed stays continuous through every cue. All values are bounded and the camera
// always aims at its subject, so no position can be "wrong".
import { Vector3 } from './bjs.js';
import { trig } from './rhythm.js';
import { modV } from './lfo.js';

const D2R = Math.PI / 180;
// vertical field of view of each lens. Fisheye renders wide, then bends the picture (stage.js).
export const LENSES = { fisheye: 88, ultra: 95, wide: 70, normal: 45, tele: 28, long: 12 };
export const LENS_LIST = [['fisheye', 'Fisheye'], ['ultra', 'Ultra'], ['wide', 'Wide'], ['normal', 'Normal'], ['tele', 'Tele'], ['long', 'Long']];
export const HEIGHTS = [['under', 'Floor', -12], ['eye', 'Eye level', 12], ['high', 'High', 35], ['bird', "Bird's eye", 72], ['top', 'Top-down', 89]];
export const ELEV_MIN = -25, ELEV_MAX = 89;
export const TRANSITIONS = [['glide', 'Glide'], ['cut', 'Cut'], ['push', 'Push through']];
const PUSH_TIME = 1.6; // seconds of dive before / emerge after a push-through cue

// One-tap camera setups. Each sets only the values it lists.
export const SHOTS = [
  ['skate', 'Skate low', { elev: -6, dist: 0.12, lens: 'fisheye', roll: 0, tilt: 8 }],
  ['worm', "Worm's eye", { elev: -18, dist: 0.3, lens: 'ultra', roll: 0, tilt: 22 }],
  ['top', 'Top-down', { elev: 89, dist: 0.7, lens: 'normal', roll: 0, tilt: 0 }],
  ['dutch', 'Dutch', { roll: 28 }],
  ['macro', 'Macro', { dist: 0, lens: 'normal', tilt: 0 }],
  ['far', 'Far tele', { elev: 5, dist: 1, lens: 'long', roll: 0, tilt: 0 }],
  ['flip', 'Upside-down', { roll: 180 }],
  ['clean', 'Clean', { elev: 12, dist: 0.75, lens: 'normal', roll: 0, tilt: 0 }],
];

// How the camera moves while a cue plays (on top of travelling between cues).
export const MOVES = [
  ['none', 'None'], ['still', 'Still'], ['orbit', 'Orbit'], ['push', 'Push in'], ['fall', 'Fall'], ['tumble', 'Tumble'],
  ['skate', 'Skate'], ['pan', 'Pan'], ['tilt', 'Tilt'], ['whip', 'Whip'], ['vertigo', 'Vertigo'], ['endless', 'Endless zoom'],
];
export const MOVE_HINT = {
  none: 'No extra motion: the camera only drifts and travels between cues.',
  still: 'Like a painting: almost still, breathing very slightly.',
  orbit: 'Turntable: circles the subject. Negative speed goes the other way.',
  push: 'A continuous forward track toward the subject.',
  fall: 'Dives toward the subject with a slow roll: falling and flying at once.',
  endless: 'Zooms in forever: the picture keeps opening into itself. Negative speed zooms out.',
  tumble: 'Chaotic tumbling camera. Great for a break that breaks the rhythm.',
  skate: 'Handheld follow cam: circles fast and low with a bit of shake. Best with the Fisheye lens.',
  pan: 'The camera turns slowly across the scene.',
  tilt: 'The camera tilts slowly from low to high.',
  whip: 'A fast whip-pan that lands on this view.',
  vertigo: 'Dolly zoom: the subject stays the same size while the world stretches behind it.',
};
// Moves that loop can lock to the song: one cycle every N bars. 0 = free speed (older cues).
export const SYNCED = { orbit: 1, skate: 1, endless: 1, vertigo: 1 };
export const CYCLES = [[0, 'Free'], [1, '1 bar'], [2, '2'], [4, '4'], [8, '8'], [16, '16']];
export const CYCLE_HINT = {
  orbit: 'One full circle per cycle.', skate: 'One full circle per cycle.',
  endless: 'One new layer opens per cycle.', vertigo: 'Stretches and comes back once per cycle.',
};
export const DIRS = {
  orbit: [[1, '↻ Right'], [-1, '↺ Left']], skate: [[1, '↻ Right'], [-1, '↺ Left']],
  endless: [[1, 'Zoom in'], [-1, 'Zoom out']], vertigo: [[1, 'Stretch'], [-1, 'Squeeze']],
};
export const VSTYLES = [['breathe', 'Breathe'], ['snap', 'Snap back']];
export const defaultFx = () => ({
  on: 'kick', zoom: 0, roll: 0, shake: 0, cuts: 0,
  glitch: 'none', gamt: 0.6, layer: 'behind', block: 16, dir: 'right', reset: 'bar', seg: 6, kspin: 4, kzoom: 1,
});
export const GLITCHES = [['none', 'None'], ['mosh', 'Datamosh'], ['kaleido', 'Kaleido']];
export const GLITCH_HINT = {
  mosh: 'Codec glitch: blocks keep moving while the picture under them changes, so everything smears and bleeds until it resets.',
  kaleido: 'Mirrors the picture into a turning kaleidoscope.',
};
export const LAYERS = [['behind', 'Behind object'], ['front', 'In front']];
export const LAYER_HINT = {
  behind: 'The objects stay sharp; the effect is made from them and fills the background.',
  front: 'The effect covers the whole picture.',
};
export const MOSH_DIRS = [['right', '→'], ['left', '←'], ['up', '↑'], ['down', '↓'], ['swirl', '↻ Swirl'], ['burst', '✸ Burst']];
export const MOSH_BLOCKS = [[8, 'Fine'], [16, 'Medium'], [32, 'Chunky']];
export const MOSH_RESETS = [['beat', 'Beat'], ['bar', 'Bar'], ['cue', 'Cue only'], ['never', 'Never']];
export const KSPINS = [[0, 'Off'], [1, '1 bar'], [2, '2'], [4, '4'], [8, '8']];
export const STUTTERS = [[0, 'Off'], [12, '12 fps'], [8, '8 fps'], [6, '6 fps']];

export function newCue(t, v = {}) {
  return {
    id: Math.random().toString(36).slice(2, 9), t, name: 'Cue', trans: 'glide', focus: 'scene', az: -30, elev: 12, dist: 0.75, lens: 'normal',
    roll: 0, tilt: 0, move: 'none', speed: 1, bars: 4, dir: 1, depth: 0.6, vstyle: 'breathe', fx: defaultFx(), stutter: 0, ...v,
  };
}
// fill in camera fields added after a cue was saved
export function upgradeCue(c) {
  if (c.lens === undefined || !(c.lens in LENSES)) c.lens = 'normal';
  c.roll = c.roll || 0; c.tilt = c.tilt || 0; c.move = c.move || 'none'; c.speed = c.speed ?? 1; c.stutter = c.stutter || 0;
  c.bars = c.bars ?? 0; c.dir = c.dir || 1; c.depth = c.depth ?? 0.6; c.vstyle = c.vstyle || 'breathe';
  c.fx = { ...defaultFx(), ...c.fx };
  if (c.fx.glitch === 'smear' || c.fx.glitch === 'slit') c.fx.glitch = 'mosh'; // older glitches
  return c;
}

// Fisheye: center magnification of the bend, used so a fisheye cue frames like the other lenses.
export const fishTan = (fovDeg, aspect) => Math.tan((fovDeg * D2R) / 2) * Math.hypot(aspect, 1);
const fishMag = (fovDeg, aspect) => { const T = fishTan(fovDeg, aspect); return T / Math.atan(T); };

// Frame-rate stutter of the cue playing at t: time held on a coarser frame grid.
export function stutterTime(project, t) {
  let c = null; for (const q of project.cues) if (q.t <= t + 1e-6 && (!c || q.t > c.t)) c = q;
  const f = c && c.stutter; if (!f) return t;
  return c.t + Math.floor((t - c.t) * f + 1e-6) / f;
}

export const sortedCues = (p) => [...p.cues].sort((a, b) => a.t - b.t);

// Distance at which the subject's bounding boxes exactly fill the frame from this direction.
export function fitDistance(project, objects, focusId, C, azDeg, elDeg, fovDeg, aspect) {
  const a = azDeg * D2R, e = Math.max(ELEV_MIN, Math.min(ELEV_MAX, elDeg)) * D2R;
  const dir = new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  const right = Vector3.Cross(dir, Vector3.Up()).normalize(), up = Vector3.Cross(right, dir).normalize();
  const tv = Math.tan((fovDeg * D2R) / 2), th = tv * aspect;
  let need = 0;
  for (const o of project.objects) {
    if (o.hidden || (focusId && o.id !== focusId)) continue;
    const f = objects.footprint(o);
    for (const x of [o.x - f.r, o.x + f.r]) for (const y of [f.y0, f.y1]) for (const z of [o.z - f.r, o.z + f.r]) {
      const v = new Vector3(x - C.x, y - C.y, z - C.z), along = Vector3.Dot(v, dir);
      need = Math.max(need, along + Math.abs(Vector3.Dot(v, right)) / th, along + Math.abs(Vector3.Dot(v, up)) / tv);
    }
  }
  return Math.max(need * 1.06, 0.5);
}

// Numeric camera state of a cue: target center, radius, angles, distance setting, field of view, fit distance.
function cueState(cue, project, objects, aspect) {
  const focus = cue.focus !== 'scene' && project.objects.some((o) => o.id === cue.focus && !o.hidden) ? cue.focus : null;
  const b = objects.bounds(project, focus), fov = LENSES[cue.lens] || 45, fish = cue.lens === 'fisheye' ? 1 : 0;
  const fit = fitDistance(project, objects, focus, b.C, cue.az, cue.elev, fov, aspect) * (fish ? fishMag(fov, aspect) : 1);
  return [b.C.x, b.C.y, b.C.z, b.R, cue.az, cue.elev, cue.dist, fov, fit, fish, cue.roll || 0, cue.tilt || 0];
}
// distance setting → multiple of the exact fit: 0 = macro, 0.72 = fills the frame, 1 = some air around
export const distScale = (d) => 0.35 + 0.9 * Math.max(0, Math.min(1, d));
const AZ = 4;

const hermite = (p0, m0, p1, m1, h, s) => {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
};
const easeIn = (x) => x * x * x;
const easeOut = (x) => 1 - (1 - x) ** 3;

// Camera state at time t. Returns { s: [cx,cy,cz,R,az,elev,dist,fov,fit], push } or null without cues.
export function cameraState(project, objects, t, duration, aspect = 16 / 9) {
  const cues = sortedCues(project); if (!cues.length) return null;
  const cam = project.cam, drift = cam.drift;
  const pts = cues.map((c) => ({ t: c.t, trans: c.trans, s: cueState(c, project, objects, aspect) }));
  if (cam.loop && duration > pts[pts.length - 1].t + 0.05) {
    const first = pts[0]; pts.push({ t: duration + first.t, trans: 'glide', s: [...first.s] });
  }
  // unwrap the side angle so each step takes the short way round
  for (let i = 1; i < pts.length; i++) {
    let d = pts[i].s[AZ] - pts[i - 1].s[AZ];
    while (d > 180) d -= 360; while (d < -180) d += 360;
    pts[i].s[AZ] = pts[i - 1].s[AZ] + d;
  }
  const n = pts.length, K = pts[0].s.length;
  // tangents: continuous speed through glide cues; zero where the camera comes to rest before a cut
  const tan = pts.map((p, i) => {
    const m = new Array(K).fill(0);
    const outHold = i + 1 < n && pts[i + 1].trans !== 'glide';
    if (outHold || i + 1 >= n) return m;
    const a = i > 0 && p.trans === 'glide' ? pts[i - 1] : p, b = pts[i + 1];
    for (let k = 0; k < K; k++) m[k] = (b.s[k] - a.s[k]) / Math.max(1e-3, b.t - a.t) * (a === p ? 0.5 : 1);
    return m;
  });
  // loop: wrap time into [first, end]
  let tt = t;
  if (cam.loop && n > 1 && t < pts[0].t) tt = t + duration;
  let s, push = 1;
  if (tt <= pts[0].t) {
    s = [...pts[0].s]; s[AZ] -= drift * (pts[0].t - tt);
  } else if (tt >= pts[n - 1].t) {
    s = [...pts[n - 1].s]; s[AZ] += drift * (tt - pts[n - 1].t);
  } else {
    let i = 0; while (i < n - 2 && tt >= pts[i + 1].t) i++;
    const a = pts[i], b = pts[i + 1], h = b.t - a.t, x = (tt - a.t) / h;
    if (b.trans === 'glide') {
      s = a.s.map((v, k) => hermite(v, tan[i][k], b.s[k], tan[i + 1][k], h, x));
    } else {
      s = [...a.s]; s[AZ] += drift * (tt - a.t); // hold, drifting slowly, until the cut
      if (b.trans === 'push') {
        const P = Math.min(PUSH_TIME, h * 0.5), u = (tt - (b.t - P)) / P;
        if (u > 0) push = 1 - 0.88 * easeIn(u);
      }
    }
    // emerging from a push-through
    if (a.trans === 'push') {
      const Q = Math.min(PUSH_TIME, h * 0.5), u = (tt - a.t) / Q;
      if (u < 1) push = Math.min(push, 0.12 + 0.88 * easeOut(u));
    }
  }
  return { s, push };
}

// Smooth wobble in -1..1 (sum of sines: no randomness, so preview and export match).
const wob = (x, k = 0) => Math.sin(x * 1.3 + k) * 0.5 + Math.sin(x * 2.71 + k * 2.1) * 0.3 + Math.sin(x * 5.93 + k * 3.7) * 0.2;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Extra motion of the cue playing now. u = seconds into the cue, h = cue length, bar = seconds per bar.
function moveMods(c, u, h, m, bar) {
  const s = c.speed ?? 1;
  if (c.bars > 0 && SYNCED[c.move]) {
    const p = u / (c.bars * bar), d = c.dir || 1; // p = cycles played
    switch (c.move) {
      case 'orbit': m.az += 360 * d * p; break;
      case 'skate': m.az += 360 * d * p; m.shake += 0.7; m.roll += 5 * wob(u * 1.7, 7); m.elev += 3 * wob(u * 1.1, 8); break;
      case 'endless': m.loop = d * p; m.loopAmt = 1; break;
      case 'vertigo': {
        const fr = p - Math.floor(p), w = c.vstyle === 'snap' ? smooth(Math.min(1, fr / 0.92)) * (fr < 0.92 ? 1 : 1 - (fr - 0.92) / 0.08) : 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
        const f0 = m.fov0, f = Math.max(8, Math.min(115, f0 * Math.exp(1.1 * d * (c.depth ?? 0.6) * w)));
        m.dist *= Math.tan((f0 * D2R) / 2) / Math.tan((f * D2R) / 2); m.fov *= f / f0; m.keepSize = true; break;
      }
      default:
    }
    return;
  }
  switch (c.move) {
    case 'still': m.az += 1.4 * wob(u * 0.25 * s); m.elev += 0.9 * wob(u * 0.2 * s, 3); m.dist *= 1 + 0.02 * wob(u * 0.3 * s, 5); break;
    case 'orbit': m.az += 14 * s * u; break;
    case 'push': m.dist *= Math.max(0.2, Math.exp(-0.16 * Math.abs(s) * u)); break;
    case 'fall': m.dist *= Math.max(0.12, Math.exp(-0.22 * Math.abs(s) * u)); m.fov *= Math.max(0.45, Math.exp(-0.07 * Math.abs(s) * u)); m.roll += 16 * s * u; break;
    case 'tumble': {
      const x = u * Math.abs(s);
      m.roll += 150 * wob(x * 0.9, 1) + 35 * s * u; m.az += 70 * wob(x * 0.7, 2); m.elev += 22 * wob(x * 0.8, 4); m.dist *= 1 + 0.25 * wob(x, 6); break;
    }
    case 'skate': m.az += 32 * s * u; m.shake += 0.7; m.roll += 5 * wob(u * 1.7, 7); m.elev += 3 * wob(u * 1.1, 8); break;
    case 'pan': m.yaw += 12 * s * (2 * smooth(u / Math.max(1, h)) - 1); break;
    case 'tilt': m.pitch += 10 * s * (2 * smooth(u / Math.max(1, h)) - 1); break;
    case 'whip': { const w = 0.32 / Math.max(0.2, Math.abs(s)), k = Math.min(1, u / w); m.yaw += 80 * Math.sign(s || 1) * (1 - k) ** 3; break; }
    case 'endless': m.loop = 0.3 * s * u; m.loopAmt = 1; m.fov *= 1 - 0.04 * Math.sin(u * 0.4); break;
    case 'vertigo': {
      const f0 = m.fov0, f = Math.max(8, Math.min(115, f0 * Math.exp(0.12 * s * u)));
      m.dist *= Math.tan((f0 * D2R) / 2) / Math.tan((f * D2R) / 2); m.fov *= f / f0; m.keepSize = true; break;
    }
    default:
  }
}

// Beat camera FX: zoom punch, roll kick, shake and beat cuts on the chosen trigger.
function fxMods(fx, t, ctx, safe, m) {
  if (!fx || !ctx || !(fx.zoom || fx.roll || fx.shake || fx.cuts)) return;
  const h = trig(ctx, fx.on, t, safe && fx.cuts > 0);
  if (h.dt > 1e8) return;
  const env = h.v * Math.exp(-h.dt / 0.14);
  m.fov *= 1 - 0.3 * fx.zoom * env;
  m.roll += 12 * fx.roll * env * (h.k % 2 ? 1 : -1);
  m.shake += fx.shake * env * 3;
  if (fx.cuts) { const k = ((h.k % 4) + 4) % 4; m.az += [0, 40, -35, 75][k] * fx.cuts; m.elev += [0, 6, -4, 10][k] * fx.cuts; }
}

// Point the camera. ctx = { hits, bpm, offset } for beat FX; safe = flash-safe.
export function placeCamera(cam, project, objects, t, aspect, duration, ctx = null, safe = true, mods = null) {
  const st = cameraState(project, objects, t, duration, aspect);
  let cx, cy, cz, R, az, elev, d, fov, fit, fish = 0, roll = 0, tilt = 0, push = 1, guard = true;
  const m = { az: 0, elev: 0, dist: 1, fov: 1, roll: 0, yaw: 0, pitch: 0, shake: 0, fov0: 45, loop: 0, loopAmt: 0, glitch: 'none', gamt: 0, gseed: 0, g: null };
  if (st) {
    [cx, cy, cz, R, az, elev, d, fov, fit, fish, roll, tilt] = st.s; push = st.push; guard = push > 0.99;
    const cues = sortedCues(project);
    let i = -1; for (let k = 0; k < cues.length; k++) if (cues[k].t <= t + 1e-6) i = k;
    if (i >= 0) {
      const c = cues[i], nx = cues[i + 1], u = t - c.t, h = (nx ? nx.t : duration) - c.t;
      m.fov0 = fov;
      moveMods(c, u, h, m, (60 / ((ctx && ctx.bpm) || 120)) * 4);
      // ease the move out before gliding to the next cue, and in after gliding here
      let w = 1;
      if (nx && nx.trans === 'glide') { const r = Math.min(1.5, h * 0.35); w *= 1 - smooth((u - (h - r)) / r); }
      if (i > 0 && c.trans === 'glide') w *= smooth(u / Math.min(0.6, h * 0.2));
      m.az *= w; m.elev *= w; m.roll *= w; m.yaw *= w; m.pitch *= w; m.shake *= w;
      m.dist = 1 + (m.dist - 1) * w; m.fov = 1 + (m.fov - 1) * w; m.loopAmt *= w;
      fxMods(c.fx, t, ctx, safe, m);
      const F = c.fx || {};
      if (F.glitch && F.glitch !== 'none' && F.gamt > 0) {
        const hh = ctx ? trig(ctx, F.on, t, false) : { dt: 1e9, k: 0 }, env = hh.dt < 1e8 ? hh.v * Math.exp(-hh.dt / 0.2) : 0;
        const bar = (60 / ((ctx && ctx.bpm) || 120)) * 4, off = (ctx && ctx.offset) || 0;
        m.glitch = F.glitch === 'mosh' || F.glitch === 'kaleido' ? F.glitch : 'mosh';
        m.gamt = Math.min(1, F.gamt * (0.8 + 0.4 * env)); m.gseed = hh.k || 0;
        // datamosh resets: a new key counts as a clean frame
        const rk = F.reset === 'never' ? 'n' : F.reset === 'cue' ? 'c' + i : 'c' + i + ':' + (ctx ? trig(ctx, F.reset, t, false).k : 0);
        m.g = {
          layer: F.layer === 'front' ? 1 : 0, block: F.block || 16, dir: F.dir || 'right', resetKey: rk,
          seg: Math.round(F.seg || 6), kzoom: F.kzoom || 1, spin: F.kspin > 0 ? ((t - off) / (F.kspin * bar)) * Math.PI * 2 : 0,
        };
      }
    }
  } else {
    const b = objects.bounds(project), v = project.view;
    ({ x: cx, y: cy, z: cz } = b.C); R = b.R;
    az = v.az + (v.orbit ? t * 6 : 0); elev = v.elev; d = 0.75; fov = 45;
    fit = fitDistance(project, objects, null, b.C, az, elev, fov, aspect);
  }
  // LFOs
  if (mods) {
    m.roll += 45 * modV(mods, 'cam.roll'); m.az += 90 * modV(mods, 'cam.orbit');
    m.fov *= Math.max(0.3, 1 - 0.4 * modV(mods, 'cam.zoom')); m.dist *= Math.max(0.2, 1 + 0.5 * modV(mods, 'cam.dist'));
    m.elev += 30 * modV(mods, 'cam.height'); m.pitch += 20 * modV(mods, 'cam.tilt');
    const gm = modV(mods, 'cam.glitch'); if (gm && m.glitch !== 'none') m.gamt = Math.max(0, Math.min(1, m.gamt + gm));
  }
  az += m.az; elev = Math.max(ELEV_MIN, Math.min(ELEV_MAX, elev + m.elev));
  fov = Math.max(6, Math.min(120, fov * m.fov));
  let dist = fit * distScale(d) * push * m.dist;
  if (guard && dist < R * 0.8) {
    // dolly zoom reached the closest allowed distance: narrow the lens instead, so the size holds
    if (m.keepSize) fov = 2 * Math.atan(Math.tan((fov * D2R) / 2) * (dist / (R * 0.8))) / D2R;
    dist = R * 0.8;
  }
  cam.fov = fov * D2R;
  cam.fish = Math.max(0, Math.min(1, fish)); cam.fishTan = fishTan(fov, aspect);
  cam.fx = { loop: m.loop, loopAmt: m.loopAmt, glitch: m.glitch, gamt: m.gamt, seed: m.gseed, g: m.g, t };
  const a = az * D2R, e = elev * D2R;
  const C = new Vector3(cx, cy, cz);
  const pos = new Vector3(cx + Math.sin(a) * Math.cos(e) * dist, cy + Math.sin(e) * dist, cz - Math.cos(a) * Math.cos(e) * dist);
  // never below the floor, never inside another object
  if (guard) for (const o of project.objects) {
    if (o.hidden) continue;
    const f = objects.footprint(o), oc = new Vector3(o.x, (f.y0 + f.y1) / 2, o.z), r = Math.max(f.r, (f.y1 - f.y0) / 2) * 1.05;
    const dv = pos.subtract(oc), len = dv.length();
    if (len < r && Vector3.Distance(oc, C) > 1e-3) pos.copyFrom(oc.add(dv.scale(r / Math.max(len, 1e-4))));
  }
  pos.y = Math.max(0.08, pos.y);
  // straight down: nudge sideways a hair so the view keeps its orientation
  if (Math.abs(pos.x - C.x) + Math.abs(pos.z - C.z) < 1e-3) pos.z -= 1e-3;
  cam.position.copyFrom(pos);
  cam.setTarget(C);
  // handheld shake: a few small, fast wobbles of the aim
  const sh = m.shake;
  const yaw = m.yaw + (sh ? sh * 0.9 * wob(t * 4.1, 11) + sh * 0.35 * wob(t * 17, 13) : 0);
  const pitch = tilt + m.pitch + (sh ? sh * 0.7 * wob(t * 3.7, 17) + sh * 0.3 * wob(t * 19, 19) : 0);
  cam.rotation.y += yaw * D2R;
  cam.rotation.x -= pitch * D2R;
  cam.rotation.z = (roll + m.roll) * D2R;
}

// ---- snapping ----
export function snapTime(project, t) {
  const s = project.song, mode = project.cam.snap;
  if (!s || !s.bpm || mode === 'off') return Math.max(0, Math.round(t * 100) / 100);
  const len = (60 / s.bpm) * (mode === 'bar' ? 4 : 1);
  return Math.max(0, s.offset + Math.round((t - s.offset) / len) * len);
}

// ---- Auto camera: a full camera sequence from the song ----
// Splits the song into phrases, measures each phrase's energy (or uses a typical song shape when
// there is no song), names it (intro, verse, build, drop, break, outro) and gives it a shot that
// fits, picked at random from a pool so every take is different. Style sets how often the camera
// changes and how hard it hits.
export const AUTO_STYLES = [['calm', 'Calm'], ['flow', 'Flow'], ['wild', 'Wild']];
export const AUTO_HINT = {
  calm: 'Slow glides and long holds. A new shot every 16 bars or when the song changes.',
  flow: 'A new shot every 8 bars, bigger moves on builds and drops.',
  wild: 'A new shot every 4 bars: cuts, whips, tumbles and hits on the kick.',
};
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Shot pools per kind of section. Each is a partial cue; fx and rhythm are filled in below.
const POOL = {
  intro: [
    { elev: 10, dist: 0.95, lens: 'normal', move: 'still' }, { elev: 72, dist: 0.8, lens: 'tele', move: 'pan' },
    { elev: 4, dist: 1, lens: 'long', move: 'push' }, { elev: 20, dist: 0.8, lens: 'normal', move: 'orbit', bars: 16 },
  ],
  verse: [
    { elev: 16, dist: 0.65, lens: 'normal', move: 'orbit', bars: 8 }, { elev: 35, dist: 0.6, lens: 'wide', move: 'pan' },
    { elev: 8, dist: 0.5, lens: 'tele', move: 'tilt' }, { elev: -8, dist: 0.4, lens: 'wide', move: 'orbit', bars: 8, dir: -1 },
    { elev: 89, dist: 0.7, lens: 'normal', move: 'orbit', bars: 16 }, { elev: 12, dist: 0.3, lens: 'normal', move: 'push' },
  ],
  build: [
    { elev: 28, dist: 0.7, lens: 'wide', move: 'push' }, { elev: 14, dist: 0.5, lens: 'normal', move: 'vertigo', bars: 4 },
    { elev: -12, dist: 0.45, lens: 'ultra', move: 'orbit', bars: 2 }, { elev: 60, dist: 0.8, lens: 'wide', move: 'fall' },
  ],
  drop: [
    { elev: -6, dist: 0.12, lens: 'fisheye', tilt: 8, move: 'skate', bars: 4 }, { elev: 30, dist: 0.5, lens: 'ultra', move: 'tumble', speed: 1.2 },
    { elev: 10, dist: 0.35, lens: 'wide', move: 'whip' }, { elev: -18, dist: 0.3, lens: 'ultra', tilt: 22, move: 'orbit', bars: 1 },
    { elev: 20, dist: 0.25, lens: 'fisheye', move: 'endless', bars: 2 }, { elev: 45, dist: 0.4, lens: 'wide', roll: 25, move: 'orbit', bars: 2, dir: -1 },
  ],
  break: [
    { elev: 5, dist: 1, lens: 'long', move: 'still' }, { elev: 89, dist: 0.65, lens: 'normal', move: 'still' },
    { elev: 12, dist: 0, lens: 'normal', move: 'push' }, { elev: 30, dist: 0.6, lens: 'tele', roll: 180, move: 'still' },
  ],
  outro: [
    { elev: 40, dist: 1, lens: 'normal', move: 'pan' }, { elev: 8, dist: 1, lens: 'long', move: 'still' }, { elev: 70, dist: 1, lens: 'wide', move: 'orbit', bars: 16 },
  ],
};
const RHY = {
  intro: { mode: 'hold', trigger: 'beat', level: 0.3 }, verse: { mode: 'pulse', trigger: 'kick', level: 0.7 }, build: { mode: 'build', trigger: 'beat', level: 0.9 },
  drop: { mode: 'slam', trigger: 'kick', level: 1 }, break: { mode: 'hold', trigger: 'beat', level: 0.15 }, outro: { mode: 'sweep', trigger: 'bar', level: 0.4 },
};
const NAMES = { intro: 'Intro', verse: 'Verse', build: 'Build', drop: 'Drop', break: 'Break', outro: 'Outro' };

export function autoCues(project, curves, FR, opt = {}) {
  const style = opt.style || 'flow', R = rngOf(opt.seed ?? 1), pick = (a) => a[Math.floor(R() * a.length)];
  const s = project.song, bpm = (s && s.bpm) || 120, off = (s && s.offset) || 0, len = (s && s.duration) || project.length || 30;
  const bar = (60 / bpm) * 4, nBars = Math.max(1, Math.floor((len - off) / bar));
  // energy per bar (0..1): measured from the song, or a typical song shape
  const E = [];
  for (let b = 0; b < nBars; b++) {
    if (curves) {
      const a = Math.floor((off + b * bar) * FR), e = Math.floor((off + (b + 1) * bar) * FR); let v = 0, c = 0;
      for (let i = a; i < e && i < curves.level.length; i++) { v += curves.level[i] + curves.bass[i] + 0.4 * curves.high[i]; c++; }
      E.push(c ? v / c : 0);
    } else {
      const x = b / nBars; E.push(x < 0.12 ? 0.3 : x < 0.3 ? 0.55 : x < 0.38 ? 0.75 : x < 0.55 ? 1 : x < 0.65 ? 0.35 : x < 0.72 ? 0.75 : x < 0.9 ? 1 : 0.3);
    }
  }
  const sorted = [...E].sort((x, y) => x - y), q = (f) => sorted[Math.floor((sorted.length - 1) * f)];
  const lo = q(0.3), hi = q(0.7), mean = (b0, b1) => { let v = 0, c = 0; for (let b = Math.max(0, b0); b < Math.min(nBars, b1); b++) { v += E[b]; c++; } return c ? v / c : 0; };
  // phrase marks: a regular grid plus big energy changes (checked every 4 bars)
  const want = style === 'calm' ? 16 : style === 'wild' ? 4 : 8, step = Math.max(2, Math.min(want, Math.floor(nBars / (style === 'calm' ? 3 : 5)))), marks = new Set([0]); // short clips still get a few shots
  for (let b = step; b < nBars - 1; b += step) marks.add(b);
  for (let b = 4; b < nBars - 2; b += 4) if (Math.abs(mean(b, b + 4) - mean(b - 4, b)) > (hi - lo) * 0.35 + 0.03) marks.add(b);
  const list = [...marks].sort((x, y) => x - y).filter((b, i, a) => i === 0 || b - a[i - 1] >= 2);
  const out = [], top = project.objects.filter((o) => !o.hidden).sort((a, b) => b.size - a.size);
  let az = -35 + Math.round(R() * 60), prevShot = null;
  list.forEach((b, i) => {
    const end = list[i + 1] ?? nBars, e = mean(b, end), before = mean(b - 4, b), next = mean(end, end + 4);
    let kind = e >= hi ? 'drop' : e <= lo ? 'break' : 'verse';
    if (i === 0) kind = e < hi ? 'intro' : 'drop';
    else if (kind !== 'drop' && next >= hi && next > e + 0.05) kind = 'build';
    else if (end >= nBars && e < hi) kind = 'outro';
    else if (kind === 'break' && before < lo * 1.05) kind = 'verse';
    const base = pick(POOL[kind].filter((x) => x !== prevShot)); prevShot = base; // never the same shot twice in a row
    let shot = { ...base };
    const wild = style === 'wild', calm = style === 'calm';
    if (calm && ['tumble', 'whip', 'skate', 'fall'].includes(shot.move)) shot = { ...shot, move: 'orbit', bars: 8, speed: 0.6 };
    const hit = kind === 'drop' ? (calm ? 0.25 : wild ? 0.8 : 0.55) : kind === 'build' ? 0.2 : 0;
    const fx = { ...defaultFx(), on: kind === 'build' ? 'beat' : 'kick', zoom: hit, shake: kind === 'drop' && !calm ? (wild ? 0.45 : 0.25) : 0,
      roll: wild && kind !== 'break' ? 0.4 : 0, cuts: wild && kind === 'drop' && R() < 0.4 ? 0.6 : 0 };
    const turnBy = kind === 'drop' ? 100 + R() * 60 : kind === 'break' ? 150 + R() * 40 : 40 + R() * 50;
    az += (R() < 0.5 ? -1 : 1) * turnBy; az = ((((az + 180) % 360) + 360) % 360) - 180;
    const focus = (kind === 'drop' || kind === 'verse') && top.length > 1 && R() < (wild ? 0.6 : 0.35) ? pick(top.slice(0, 4)).id : 'scene';
    const trans = i === 0 ? 'glide' : kind === 'drop' ? (calm ? 'glide' : R() < 0.5 ? 'push' : 'cut') : kind === 'break' ? (calm ? 'glide' : 'cut') : wild && R() < 0.5 ? 'cut' : 'glide';
    out.push(newCue(off + b * bar, { name: NAMES[kind], auto: true, az: Math.round(az), focus, trans, fx, speed: calm ? 0.6 : wild ? 1.3 : 1, ...shot, rhythm: { ...RHY[kind] } }));
  });
  return out;
}
