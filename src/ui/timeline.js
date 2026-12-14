// Timeline strip under the viewer. Phone: CapCut style, the playhead stays in the middle and the
// song scrolls under it. Mac: the whole song fits the width, like Premiere / After Effects.
// Lanes: ruler (bars) · cues (diamonds, drag to move) · light events (blocks: drag to move, drag the
// right edge to resize) · kick / snare / hats ticks · waveform.
import { audio, FR } from '../core/audio.js';
import { state, duration, live, settle } from '../core/state.js';
import { snapTime, sortedCues } from '../scene/camera.js';

const EV_MARK = { hit: '▲', flash: '■', fadein: '◢', fadeout: '◣', swell: '◆', burst: '⁞', hits: '♪', blackout: '●' };
const LANE_COL = { kick: '#ff9a3c', snare: '#ff5fa8', hats: '#4fd6ff' };

const PX_PER_SEC = 36; // phone zoom
const RULER = 16, CUE_H = 22, EV_H = 18, TR_H = 15;
const EV_Y = RULER + CUE_H, TR_Y = EV_Y + EV_H, WAVE_Y = TR_Y + TR_H;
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
    g.fillStyle = '#0f0f13'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#15151b'; g.fillRect(0, 0, W, RULER);
    g.fillStyle = '#121217'; g.fillRect(0, RULER, W, CUE_H);
    g.fillStyle = '#111116'; g.fillRect(0, EV_Y, W, EV_H + TR_H);
    g.fillStyle = '#14141a'; g.fillRect(Math.max(0, X(0)), WAVE_Y, Math.min(W, X(D)) - Math.max(0, X(0)), H - WAVE_Y);
    // grid
    g.font = '10px system-ui'; g.textAlign = 'left';
    if (song && song.bpm) {
      const beat = 60 / song.bpm, bar = beat * 4, showBeats = beat * pps > 7;
      for (let i = 0, t = song.offset; t <= D; i++, t = song.offset + i * beat) {
        const x = X(t); if (x < -2 || x > W + 2) continue;
        const isBar = i % 4 === 0; if (!isBar && !showBeats) continue;
        const every = Math.max(1, Math.ceil(28 / (bar * pps)));
        g.fillStyle = isBar ? '#2e2e38' : '#1e1e26'; g.fillRect(Math.round(x), isBar ? 4 : RULER, 1, H);
        if (isBar && (i / 4) % every === 0) { g.fillStyle = '#8a8a8a'; g.fillText(String(i / 4 + 1), x + 3, 12); }
      }
    } else {
      const step = pps > 30 ? 1 : pps > 8 ? 5 : 10;
      for (let t = 0; t <= D; t += step) { const x = X(t); g.fillStyle = '#26262f'; g.fillRect(Math.round(x), 4, 1, H); g.fillStyle = '#7d7d8c'; g.fillText(t + 's', x + 3, 12); }
    }
    // waveform
    const c = audio.curves, top = WAVE_Y;
    if (c) {
      const mid = top + (H - top) / 2, amp = (H - top) / 2 - 3, end = Math.min(W, Math.ceil(X(D)));
      { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#b8336a'); gr.addColorStop(1, '#c56a2e'); g.fillStyle = gr; }
      for (let x = Math.max(0, Math.floor(X(0))); x < end; x++) {
        const t0 = (x - x0) / pps, t1 = (x + 1 - x0) / pps;
        let v = 0; for (let i = Math.floor(t0 * FR); i <= Math.floor(t1 * FR) && i < c.level.length; i++) v = Math.max(v, c.level[i] || 0);
        const h = Math.max(1, v * amp); g.fillRect(x, mid - h, 1, h * 2);
      }
    } else if (!p.cues.length) {
      g.fillStyle = '#5a5a68'; g.textAlign = 'center'; g.fillText('Add a song with ♪ Song · press M or ◆+ to drop a cue', W / 2, top + (H - top) / 2 + 4);
    }
    // cues: segments + diamonds
    const cues = sortedCues(p), cy = RULER + CUE_H / 2;
    cues.forEach((q, i) => {
      const x = X(q.t), nx = i + 1 < cues.length ? X(cues[i + 1].t) : X(D);
      g.fillStyle = i % 2 ? '#2b1d2a' : '#261a26'; g.fillRect(x, RULER + 3, nx - x, CUE_H - 6);
    });
    g.textAlign = 'left';
    cues.forEach((q, i) => {
      const x = X(q.t); if (x < -60 || x > W + 10) return;
      const on = q.id === state.cue, room = (i + 1 < cues.length ? X(cues[i + 1].t) : W + 999) - x - 14;
      g.fillStyle = on ? '#ff5d93' : '#c8c8d2';
      g.beginPath(); g.moveTo(x, cy - 7); g.lineTo(x + 7, cy); g.lineTo(x, cy + 7); g.lineTo(x - 7, cy); g.fill();
      if ((q.objs && Object.keys(q.objs).length) || q.look) { g.fillStyle = '#ffb14a'; g.beginPath(); g.arc(x, cy - 9, 2, 0, Math.PI * 2); g.fill(); } // object keys here
      g.fillStyle = on ? '#fff' : '#9a9a9a'; g.font = (on ? '600 ' : '') + '10px system-ui';
      const label = TRANS_MARK[q.trans] + q.name;
      if (on || g.measureText(label).width < room) g.fillText(label, x + 9, cy + 3.5);
      if (on) { g.fillStyle = '#ff5d9355'; g.fillRect(Math.round(x), EV_Y, 1, H); }
    });
    // light events
    for (const e of p.lightEvents) {
      const x0e = X(e.t), x1e = Math.max(x0e + 8, X(e.t + e.dur)); if (x1e < 0 || x0e > W) continue;
      const on = e.id === state.ev;
      g.globalAlpha = on ? 0.95 : 0.6; g.fillStyle = e.type === 'blackout' ? '#000' : e.color;
      g.fillRect(x0e, EV_Y + 2, x1e - x0e, EV_H - 4);
      g.globalAlpha = 1; g.strokeStyle = on ? '#fff' : '#00000088'; g.lineWidth = on ? 2 : 1;
      g.strokeRect(x0e + 0.5, EV_Y + 2.5, x1e - x0e - 1, EV_H - 5);
      if (x1e - x0e > 14) { g.fillStyle = e.type === 'blackout' ? '#aaa' : '#000c'; g.font = '9px system-ui'; g.textAlign = 'left'; g.fillText(EV_MARK[e.type] + (e.pos === 'front' ? 'F' : e.pos === 'back' ? 'B' : 'R'), x0e + 3, EV_Y + 12.5); }
    }
    // transients
    const hits = audio.hits;
    if (hits) ['kick', 'snare', 'hats'].forEach((k, row) => {
      g.fillStyle = LANE_COL[k]; const y = TR_Y + 1 + row * 5, t0 = (0 - x0) / pps, t1 = (W - x0) / pps;
      for (const h of hits[k]) { if (h.t < t0) continue; if (h.t > t1) break; g.globalAlpha = 0.35 + 0.65 * h.v; g.fillRect(Math.round(X(h.t)), y, 1.5, 4); }
      g.globalAlpha = 1;
    });
    // playhead
    const px = X(state.t);
    g.fillStyle = '#ff5d93'; g.fillRect(Math.round(px) - 1, 0, 2, H);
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
  function eventAt(e) {
    const r = canvas.getBoundingClientRect(), y = e.clientY - r.top, x = e.clientX - r.left;
    if (y < EV_Y || y > EV_Y + EV_H) return null;
    const { pps, x0 } = geometry();
    for (const ev of [...state.project.lightEvents].reverse()) {
      const a = x0 + ev.t * pps, b = Math.max(a + 8, x0 + (ev.t + ev.dur) * pps);
      if (x >= a - 4 && x <= b + 4) return { ev, edge: x > b - 7 && b - a > 14 };
    }
    return null;
  }
  const evSnap = (t) => { const p = state.project; return p.cam.snap === 'off' ? Math.max(0, t) : snapTime({ ...p, cam: { ...p.cam, snap: 'beat' } }, t); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const q = cueAt(e);
    if (q) { ctx.selectCue(q.id); drag = { cue: q.id, x: e.clientX, t0: q.t, moved: false }; return; }
    const hit = eventAt(e);
    if (hit) { ctx.selectEvent(hit.ev.id); drag = { ev: hit.ev.id, edge: hit.edge, x: e.clientX, t0: hit.ev.t, d0: hit.ev.dur, moved: false }; return; }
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
    } else if (drag.ev) {
      if (Math.abs(e.clientX - drag.x) < 4 && !drag.moved) return;
      drag.moved = true;
      const { pps } = geometry(), dt = (e.clientX - drag.x) / pps;
      live((p) => {
        const ev = p.lightEvents.find((x) => x.id === drag.ev); if (!ev) return;
        if (drag.edge) ev.dur = Math.max(0.05, evSnap(drag.t0 + drag.d0 + dt) - ev.t);
        else ev.t = Math.min(duration(p), evSnap(drag.t0 + dt));
      });
    } else seek(e);
  });
  canvas.addEventListener('pointerup', () => { if (drag && (drag.cue || drag.ev) && drag.moved) settle(); drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); ctx.setTime(state.t + (e.deltaX || e.deltaY) * 0.01); }, { passive: false });
  function seek(e) {
    const r = canvas.getBoundingClientRect(), { pps, x0 } = geometry();
    if (centered()) ctx.setTime(drag.t - (e.clientX - drag.x) / pps);
    else ctx.setTime((e.clientX - r.left - x0) / pps);
  }
  return { draw };
}
