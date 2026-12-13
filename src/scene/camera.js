// Cue camera. Each cue is a destination: what to look at (whole scene or one object), from which
// side, how high, how close and through which lens. Between cues the camera travels on a smooth
// curve whose speed stays continuous through every cue. All values are bounded and the camera
// always aims at its subject, so no position can be "wrong".
import { Vector3 } from '@babylonjs/core';

const D2R = Math.PI / 180;
export const LENSES = { wide: 70, normal: 45, tele: 28 };
export const HEIGHTS = [['worm', "Worm's eye", 2], ['eye', 'Eye level', 12], ['high', 'High', 35], ['bird', "Bird's eye", 72]];
export const TRANSITIONS = [['glide', 'Glide'], ['cut', 'Cut'], ['push', 'Push through']];
const PUSH_TIME = 1.6; // seconds of dive before / emerge after a push-through cue

export function newCue(t, v = {}) {
  return { id: Math.random().toString(36).slice(2, 9), t, name: 'Cue', trans: 'glide', focus: 'scene', az: -30, elev: 12, dist: 0.75, lens: 'normal', ...v };
}

export const sortedCues = (p) => [...p.cues].sort((a, b) => a.t - b.t);

// Distance at which the subject's bounding boxes exactly fill the frame from this direction.
export function fitDistance(project, objects, focusId, C, azDeg, elDeg, fovDeg, aspect) {
  const a = azDeg * D2R, e = Math.max(0, Math.min(85, elDeg)) * D2R;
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
  const b = objects.bounds(project, focus), fov = LENSES[cue.lens] || 45;
  return [b.C.x, b.C.y, b.C.z, b.R, cue.az, cue.elev, cue.dist, fov, fitDistance(project, objects, focus, b.C, cue.az, cue.elev, fov, aspect)];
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

// Point the camera. b = whole-scene bounds (used without cues), view = preview orbit settings.
export function placeCamera(cam, project, objects, t, aspect, duration) {
  const st = cameraState(project, objects, t, duration, aspect);
  let cx, cy, cz, R, az, elev, d, fov, fit, push = 1, guard = true;
  if (st) {
    [cx, cy, cz, R, az, elev, d, fov, fit] = st.s; push = st.push; guard = push > 0.99;
  } else {
    const b = objects.bounds(project), v = project.view;
    ({ x: cx, y: cy, z: cz } = b.C); R = b.R;
    az = v.az + (v.orbit ? t * 6 : 0); elev = v.elev; d = 0.75; fov = 45;
    fit = fitDistance(project, objects, null, b.C, az, elev, fov, aspect);
  }
  cam.fov = fov * D2R;
  let dist = fit * distScale(d) * push;
  if (guard) dist = Math.max(dist, R * 0.8);
  const a = az * D2R, e = Math.max(0, Math.min(85, elev)) * D2R;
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
  cam.position.copyFrom(pos);
  cam.setTarget(C);
}

// ---- snapping ----
export function snapTime(project, t) {
  const s = project.song, mode = project.cam.snap;
  if (!s || !s.bpm || mode === 'off') return Math.max(0, Math.round(t * 100) / 100);
  const len = (60 / s.bpm) * (mode === 'bar' ? 4 : 1);
  return Math.max(0, s.offset + Math.round((t - s.offset) / len) * len);
}

// ---- auto cues: find where the song's energy changes (phrase boundaries every 4 bars) ----
export function autoCues(project, curves, FR) {
  const s = project.song; if (!s || !curves) return [];
  const bar = (60 / s.bpm) * 4, nBars = Math.floor((s.duration - s.offset) / bar);
  const E = [];
  for (let b = 0; b < nBars; b++) {
    const a = Math.floor((s.offset + b * bar) * FR), e = Math.floor((s.offset + (b + 1) * bar) * FR);
    let lv = 0, bs = 0, hi = 0, c = 0;
    for (let i = a; i < e && i < curves.level.length; i++) { lv += curves.level[i]; bs += curves.bass[i]; hi += curves.high[i]; c++; }
    E.push([lv / c || 0, bs / c || 0, hi / c || 0]);
  }
  const mean = (b0, b1) => { const m = [0, 0, 0]; let c = 0; for (let b = Math.max(0, b0); b < Math.min(nBars, b1); b++) { for (let k = 0; k < 3; k++) m[k] += E[b][k]; c++; } return m.map((v) => v / Math.max(1, c)); };
  const cand = [];
  for (let b = 4; b < nBars - 2; b += 4) {
    const before = mean(b - 4, b), after = mean(b, b + 4);
    const nov = Math.abs(after[0] - before[0]) + Math.abs(after[1] - before[1]) + 0.6 * Math.abs(after[2] - before[2]);
    cand.push({ b, nov, rise: after[0] + after[1] - before[0] - before[1], energy: after[0] + after[1] });
  }
  const novs = cand.map((c) => c.nov), avg = novs.reduce((x, y) => x + y, 0) / Math.max(1, novs.length);
  const sd = Math.sqrt(novs.reduce((x, y) => x + (y - avg) ** 2, 0) / Math.max(1, novs.length));
  const energies = E.map((e) => e[0] + e[1]).sort((x, y) => x - y), high = energies[Math.floor(energies.length * 0.7)] || 1;
  const picked = [];
  for (const c of [...cand].sort((x, y) => y.nov - x.nov)) {
    if (c.nov < avg + 0.4 * sd) break;
    if (picked.some((p) => Math.abs(p.b - c.b) < 8)) continue;
    picked.push(c);
  }
  for (const c of picked) {
    c.kind = c.rise > 0.08 && c.energy >= high * 0.9 ? 'drop' : c.rise > 0.04 ? 'build' : c.rise < -0.08 ? 'break' : 'part';
  }
  // the quiet bar or two right before a drop gets its own "Break" cue
  const sum = (b) => (E[b] ? E[b][0] + E[b][1] : 1);
  for (const c of picked.filter((x) => x.kind === 'drop')) {
    let k = c.b; while (k > c.b - 2 && sum(k - 1) < 0.4 * c.energy) k--;
    if (k < c.b && !picked.some((x) => x !== c && Math.abs(x.b - k) < 2)) picked.push({ b: k, kind: 'break', pre: true });
  }
  picked.sort((x, y) => x.b - y.b);
  // long stretches without a change still get a new angle every 16 bars
  const marks = [0, ...picked.map((c) => c.b), nBars];
  for (let i = 0; i + 1 < marks.length; i++) {
    for (let b = marks[i] + 16; marks[i + 1] - b >= 6; b += 16) picked.push({ b, kind: 'part' });
  }
  picked.sort((x, y) => x.b - y.b);
  const LOOKS = {
    intro: { trans: 'glide', elev: 10, dist: 0.9, lens: 'normal', rhythm: { mode: 'hold', trigger: 'beat', level: 0.3 } },
    build: { trans: 'glide', elev: 28, dist: 0.6, lens: 'normal', rhythm: { mode: 'build', trigger: 'beat', level: 0.9 } },
    drop: { trans: 'push', elev: 4, dist: 0.45, lens: 'wide', rhythm: { mode: 'slam', trigger: 'kick', level: 1 } },
    break: { trans: 'cut', elev: 60, dist: 0.8, lens: 'tele', rhythm: { mode: 'hold', trigger: 'beat', level: 0.12 } },
    part: { trans: 'glide', elev: 16, dist: 0.65, lens: 'normal', rhythm: { mode: 'chase', trigger: 'kick', level: 0.8 } },
  };
  const visible = project.objects.filter((o) => !o.hidden).sort((a, b) => b.size - a.size);
  const out = [newCue(s.offset, { name: 'Intro', az: -35, ...LOOKS.intro })];
  let az = -35, drops = 0, parts = 0;
  for (const c of picked) {
    const look = { ...LOOKS[c.kind], rhythm: { ...LOOKS[c.kind].rhythm } };
    if (c.kind === 'part' && parts++ % 2) { look.elev = 30; look.dist = 0.5; }
    az += c.kind === 'drop' ? 110 : c.kind === 'break' ? 160 : 55;
    const focus = c.kind === 'drop' && visible.length > 1 && drops++ % 2 ? visible[(drops >> 1) % visible.length].id : 'scene';
    out.push(newCue(s.offset + c.b * bar, { name: c.kind[0].toUpperCase() + c.kind.slice(1), az: ((((az + 180) % 360) + 360) % 360) - 180, focus, ...look }));
  }
  return out;
}
