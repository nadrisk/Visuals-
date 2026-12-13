// Timeline strip under the viewer. Phone: CapCut style, the playhead stays in the middle and the
// song scrolls under it. Mac: the whole song fits the width, like Premiere / After Effects.
// Lanes: ruler (bars) · cues (diamonds, drag to move) · waveform.
import { audio, FR } from '../core/audio.js';
import { state, duration, live, settle } from '../core/state.js';
import { snapTime, sortedCues } from '../scene/camera.js';

const PX_PER_SEC = 36; // phone zoom
const RULER = 16, CUE_H = 22;
const TRANS_MARK = { glide: '', cut: '|', push: '»' };

export function mountTimeline(canvas, ctx) {
  let drag = null;
  const centered = () => window.innerWidth < 900;

  function geometry() {
    const W = canvas.clientWidth, H = canvas.clientHeight, D = duration(state.project);
    if (centered()) return { W, H, D, pps: PX_PER_SEC, x0: W / 2 - state.t * PX_PER_SEC };
    const pad = 12;
    return { W, H, D, pps: (W - pad * 2) / D, x0: pad };
  }

  function draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H || !state.project) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { D, pps, x0 } = geometry(), X = (t) => x0 + t * pps;
    const p = state.project, song = p.song;
    g.fillStyle = '#141414'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d1d1d'; g.fillRect(0, 0, W, RULER);
    g.fillStyle = '#181818'; g.fillRect(0, RULER, W, CUE_H);
    g.fillStyle = '#1a1a1a'; g.fillRect(Math.max(0, X(0)), RULER + CUE_H, Math.min(W, X(D)) - Math.max(0, X(0)), H - RULER - CUE_H);
    // grid
    g.font = '10px system-ui'; g.textAlign = 'left';
    if (song && song.bpm) {
      const beat = 60 / song.bpm, bar = beat * 4, showBeats = beat * pps > 7;
      for (let i = 0, t = song.offset; t <= D; i++, t = song.offset + i * beat) {
        const x = X(t); if (x < -2 || x > W + 2) continue;
        const isBar = i % 4 === 0; if (!isBar && !showBeats) continue;
        const every = Math.max(1, Math.ceil(28 / (bar * pps)));
        g.fillStyle = isBar ? '#363636' : '#242424'; g.fillRect(Math.round(x), isBar ? 4 : RULER, 1, H);
        if (isBar && (i / 4) % every === 0) { g.fillStyle = '#8a8a8a'; g.fillText(String(i / 4 + 1), x + 3, 12); }
      }
    } else {
      const step = pps > 30 ? 1 : pps > 8 ? 5 : 10;
      for (let t = 0; t <= D; t += step) { const x = X(t); g.fillStyle = '#333'; g.fillRect(Math.round(x), 4, 1, H); g.fillStyle = '#8a8a8a'; g.fillText(t + 's', x + 3, 12); }
    }
    // waveform
    const c = audio.curves, top = RULER + CUE_H;
    if (c) {
      const mid = top + (H - top) / 2, amp = (H - top) / 2 - 3, end = Math.min(W, Math.ceil(X(D)));
      g.fillStyle = '#3d7fc2';
      for (let x = Math.max(0, Math.floor(X(0))); x < end; x++) {
        const t0 = (x - x0) / pps, t1 = (x + 1 - x0) / pps;
        let v = 0; for (let i = Math.floor(t0 * FR); i <= Math.floor(t1 * FR) && i < c.level.length; i++) v = Math.max(v, c.level[i] || 0);
        const h = Math.max(1, v * amp); g.fillRect(x, mid - h, 1, h * 2);
      }
    } else if (!p.cues.length) {
      g.fillStyle = '#555'; g.textAlign = 'center'; g.fillText('Add a song in the Timeline tab · press M or ◆+ to drop a cue', W / 2, top + (H - top) / 2 + 4);
    }
    // cues: segments + diamonds
    const cues = sortedCues(p), cy = RULER + CUE_H / 2;
    cues.forEach((q, i) => {
      const x = X(q.t), nx = i + 1 < cues.length ? X(cues[i + 1].t) : X(D);
      g.fillStyle = i % 2 ? '#22303d' : '#1f2a36'; g.fillRect(x, RULER + 3, nx - x, CUE_H - 6);
    });
    g.textAlign = 'left';
    cues.forEach((q, i) => {
      const x = X(q.t); if (x < -60 || x > W + 10) return;
      const on = q.id === state.cue, room = (i + 1 < cues.length ? X(cues[i + 1].t) : W + 999) - x - 14;
      g.fillStyle = on ? '#4aa3ff' : '#c8c8c8';
      g.beginPath(); g.moveTo(x, cy - 7); g.lineTo(x + 7, cy); g.lineTo(x, cy + 7); g.lineTo(x - 7, cy); g.fill();
      g.fillStyle = on ? '#fff' : '#9a9a9a'; g.font = (on ? '600 ' : '') + '10px system-ui';
      const label = TRANS_MARK[q.trans] + q.name;
      if (on || g.measureText(label).width < room) g.fillText(label, x + 9, cy + 3.5);
      if (on) { g.fillStyle = '#4aa3ff55'; g.fillRect(Math.round(x), RULER + CUE_H, 1, H); }
    });
    // playhead
    const px = X(state.t);
    g.fillStyle = '#2d8ceb'; g.fillRect(Math.round(px) - 1, 0, 2, H);
    g.beginPath(); g.moveTo(px - 6, 0); g.lineTo(px + 6, 0); g.lineTo(px, 8); g.fill();
  }

  function cueAt(e) {
    const r = canvas.getBoundingClientRect(), y = e.clientY - r.top, x = e.clientX - r.left;
    if (y < RULER - 2 || y > RULER + CUE_H + 4) return null;
    const { pps, x0 } = geometry();
    let best = null, bd = 12;
    for (const q of state.project.cues) { const d = Math.abs(x0 + q.t * pps - x); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const q = cueAt(e);
    if (q) { ctx.selectCue(q.id); drag = { cue: q.id, x: e.clientX, t0: q.t, moved: false }; return; }
    drag = { x: e.clientX, t: state.t };
    if (!centered()) seek(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.cue) {
      if (Math.abs(e.clientX - drag.x) < 4 && !drag.moved) return;
      drag.moved = true;
      const { pps } = geometry(), D = duration(state.project);
      const t = Math.min(D, snapTime(state.project, drag.t0 + (e.clientX - drag.x) / pps));
      live((p) => { const q = p.cues.find((c) => c.id === drag.cue); if (q) q.t = t; });
      if (!centered()) ctx.setTime(t);
    } else seek(e);
  });
  canvas.addEventListener('pointerup', () => { if (drag && drag.cue && drag.moved) settle(); drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); ctx.setTime(state.t + (e.deltaX || e.deltaY) * 0.01); }, { passive: false });
  function seek(e) {
    const r = canvas.getBoundingClientRect(), { pps, x0 } = geometry();
    if (centered()) ctx.setTime(drag.t - (e.clientX - drag.x) / pps);
    else ctx.setTime((e.clientX - r.left - x0) / pps);
  }
  return { draw };
}
