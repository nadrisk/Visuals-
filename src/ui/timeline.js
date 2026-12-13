// Timeline strip under the viewer. Phone: CapCut style, the playhead stays in the middle and the
// song scrolls under it. Mac: the whole song fits the width, like a Premiere / After Effects timeline.
import { audio, FR } from '../core/audio.js';
import { state, duration } from '../core/state.js';

const PX_PER_SEC = 36; // phone zoom

export function mountTimeline(canvas, ctx) {
  let drag = null;
  const centered = () => window.innerWidth < 900;

  function geometry() {
    const W = canvas.clientWidth, H = canvas.clientHeight, D = duration(state.project);
    if (centered()) {
      const x0 = W / 2 - state.t * PX_PER_SEC;
      return { W, H, D, pps: PX_PER_SEC, x0 };
    }
    const pad = 12, pps = (W - pad * 2) / D;
    return { W, H, D, pps, x0: pad };
  }

  function draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { D, pps, x0 } = geometry(), X = (t) => x0 + t * pps;
    g.fillStyle = '#141414'; g.fillRect(0, 0, W, H);
    const rulerH = 16;
    g.fillStyle = '#1d1d1d'; g.fillRect(0, 0, W, rulerH);
    g.fillStyle = '#1a1a1a'; g.fillRect(Math.max(0, X(0)), rulerH, Math.min(W, X(D)) - Math.max(0, X(0)), H - rulerH);
    // grid: bars when a tempo is known, else seconds
    const song = state.project.song;
    g.font = '10px system-ui'; g.textAlign = 'left';
    if (song && song.bpm) {
      const bar = (60 / song.bpm) * 4, beat = bar / 4;
      const showBeats = beat * pps > 7;
      for (let i = 0, t = song.offset; t <= D; i++, t = song.offset + i * beat) {
        const x = X(t); if (x < -2 || x > W + 2) continue;
        const isBar = i % 4 === 0;
        if (!isBar && !showBeats) continue;
        g.fillStyle = isBar ? '#3a3a3a' : '#262626'; g.fillRect(Math.round(x), isBar ? 4 : rulerH, 1, H);
        if (isBar && bar * pps > 22) { g.fillStyle = '#8a8a8a'; g.fillText(String(i / 4 + 1), x + 3, 12); }
      }
    } else {
      const step = pps > 30 ? 1 : pps > 8 ? 5 : 10;
      for (let t = 0; t <= D; t += step) { const x = X(t); g.fillStyle = '#333'; g.fillRect(Math.round(x), 4, 1, H); g.fillStyle = '#8a8a8a'; g.fillText(t + 's', x + 3, 12); }
    }
    // waveform
    const c = audio.curves;
    if (c) {
      const mid = rulerH + (H - rulerH) / 2, amp = (H - rulerH) / 2 - 3;
      g.fillStyle = '#3d7fc2';
      const b = Math.min(W, Math.ceil(X(D)));
      for (let x = Math.max(0, Math.floor(X(0))); x < b; x++) {
        const t0 = (x - x0) / pps, t1 = (x + 1 - x0) / pps;
        let v = 0; for (let i = Math.floor(t0 * FR); i <= Math.floor(t1 * FR) && i < c.level.length; i++) v = Math.max(v, c.level[i] || 0);
        const h = Math.max(1, v * amp); g.fillRect(x, mid - h, 1, h * 2);
      }
    } else {
      g.fillStyle = '#555'; g.textAlign = 'center'; g.fillText('No song loaded: add one in the Timeline tab', W / 2, rulerH + (H - rulerH) / 2 + 4);
    }
    // playhead
    const px = X(state.t);
    g.fillStyle = '#2d8ceb'; g.fillRect(Math.round(px) - 1, 0, 2, H);
    g.beginPath(); g.moveTo(px - 6, 0); g.lineTo(px + 6, 0); g.lineTo(px, 8); g.fill();
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, t: state.t };
    if (!centered()) seek(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (drag) seek(e); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); ctx.setTime(state.t + (e.deltaX || e.deltaY) * 0.01); }, { passive: false });
  function seek(e) {
    const r = canvas.getBoundingClientRect(), { pps, x0 } = geometry();
    if (centered()) ctx.setTime(drag.t - (e.clientX - drag.x) / pps);
    else ctx.setTime((e.clientX - r.left - x0) / pps);
  }
  return { draw };
}
