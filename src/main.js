import './style.css';
import { state, setProject, newProject, onChange, undo, redo, commit, quiet, selected, uid, duration, SCHEMA } from './core/state.js';
import { kvGet, kvSet, assetGet, assetSet, assetClear } from './core/store.js';
import { audio, loadSong, clearSong, detectTempo, play, stop, playhead } from './core/audio.js';
import { World, ASPECTS } from './scene/world.js';
import { separate } from './scene/objects.js';
import { PANELS, fmtTime, fmtDur } from './ui/panels.js';
import { mountTimeline } from './ui/timeline.js';
import { el, button } from './ui/dom.js';
import { estimate, renderVideo, renderStill } from './export/exporter.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#render-canvas'), panelEl = $('#panel'), overlay = $('#overlay');
const world = new World(canvas);
let exporting = false, playing = false, playStart = 0, playFrom = 0;
const ticks = new Set();

const ctx = {
  world, ui: { freeTurn: false },
  select(id) { state.sel = id; world.objects.setHighlight(id); refreshPanel(); },
  setTime: (t) => setTime(t),
  onTick: (fn) => ticks.add(fn),
  openOverlay, closeOverlay, toast,
  async add(o) {
    commit((p) => { p.objects.push(o); });
    state.sel = o.id;
    await world.sync(state.project);
    quiet((p) => separate(p, world.objects, o.id)); // real size is known once built
    world.objects.setHighlight(o.id); state.tab = 'scene'; showTab(); reportErrors();
  },
  duplicate() {
    const o = selected(); if (!o) return;
    const c = { ...JSON.parse(JSON.stringify(o)), id: uid(), name: o.name + ' copy', x: o.x + 0.3 };
    commit((p) => { p.objects.splice(p.objects.indexOf(o) + 1, 0, c); separate(p, world.objects, c.id); });
    ctx.select(c.id);
  },
  remove() {
    const o = selected(); if (!o) return;
    commit((p) => { p.objects = p.objects.filter((x) => x.id !== o.id); });
    ctx.select(null);
  },
  async loadSong(file) {
    toast('Analyzing song…');
    try {
      const id = 'song-' + uid();
      await assetSet(id, { name: file.name, files: [{ name: file.name, blob: file }] });
      const dur = await loadSong(file);
      const tempo = detectTempo() || { bpm: 120, offset: 0 };
      commit((p) => { p.song = { asset: id, name: file.name, duration: dur, ...tempo }; });
      toast(`Loaded · ${tempo.bpm} BPM`);
    } catch (e) { console.error(e); toast('Could not read that audio file'); }
  },
  removeSong() { stopPlay(); clearSong(); commit((p) => { p.song = null; }); },
  estimate: () => paused(() => estimate(world, state.project)),
  renderVideo: () => doRenderVideo(),
  renderStill: () => doRenderStill(state.project.export.mode),
  peek: () => doRenderStill('hyper', true),
};

// ---------- panels & tabs ----------
function refreshPanel() {
  const y = panelEl.scrollTop;
  ticks.clear(); ticks.add(timeline.draw);
  panelEl.replaceChildren(...PANELS[state.tab](ctx).filter(Boolean));
  panelEl.scrollTop = y;
}
function showTab() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  panelEl.scrollTop = 0; refreshPanel();
}
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; showTab(); }));
$('#btn-export').addEventListener('click', () => { state.tab = 'export'; showTab(); });

// ---------- layout: fit the video frame in the stage area ----------
function layout() {
  const wrap = $('#stage-wrap'), vp = $('#viewport'), a = ASPECTS[state.project ? state.project.aspect : '16:9'];
  if (window.innerWidth < 900) {
    const want = Math.round(Math.min(window.innerHeight * 0.4, (window.innerWidth - 12) / a + 12));
    if (wrap.style.height !== want + 'px') wrap.style.height = want + 'px';
  } else wrap.style.height = '';
  const W = wrap.clientWidth - 12, H = wrap.clientHeight - 12;
  let w = W, h = W / a; if (h > H) { h = H; w = H * a; }
  vp.style.width = Math.floor(w) + 'px'; vp.style.height = Math.floor(h) + 'px';
  world.stage.engine.resize();
}
new ResizeObserver(() => layout()).observe($('#stage-wrap'));

// ---------- transport ----------
const timeline = mountTimeline($('#timeline'), ctx);
const playBtn = $('#btn-play'), timeLabel = $('#time-label');
function setTime(t) {
  state.t = Math.max(0, Math.min(duration(state.project), t));
  if (playing) { stopPlay(); startPlay(); }
}
function startPlay() {
  if (state.t >= duration(state.project) - 0.05) state.t = 0;
  playing = true; playBtn.textContent = '❚❚';
  play(state.t); playStart = performance.now(); playFrom = state.t;
}
function stopPlay() { playing = false; playBtn.textContent = '▶'; stop(); }
playBtn.addEventListener('click', () => (playing ? stopPlay() : startPlay()));
$('#btn-start').addEventListener('click', () => setTime(0));

// ---------- viewer: tap to select, drag to look around (preview only) ----------
const orbitBtn = $('#btn-orbit');
orbitBtn.addEventListener('click', () => { quiet((p) => { p.view.orbit = !p.view.orbit; }); orbitBtn.classList.toggle('on', state.project.view.orbit); });
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, az: state.project.view.az, el: state.project.view.elev, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (Math.hypot(dx, dy) > 6) down.moved = true;
  if (down.moved) quiet((p) => { p.view.az = down.az - dx * 0.4; p.view.elev = Math.max(2, Math.min(70, down.el + dy * 0.25)); });
});
canvas.addEventListener('pointerup', () => {
  if (down && !down.moved) {
    const sc = world.stage.scene, pick = sc.pick(sc.pointerX, sc.pointerY, (m) => m.metadata && m.metadata.objId);
    ctx.select(pick && pick.hit ? pick.pickedMesh.metadata.objId : null);
  }
  down = null;
});

// ---------- keyboard (Mac) ----------
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) || !overlay.hidden) return;
  const mod = e.metaKey || e.ctrlKey;
  if (e.code === 'Space') { e.preventDefault(); playing ? stopPlay() : startPlay(); }
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); ctx.duplicate(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (state.sel) { e.preventDefault(); ctx.remove(); } }
  else if (e.key === 'Home') setTime(0);
});
$('#btn-undo').addEventListener('click', undo);
$('#btn-redo').addEventListener('click', redo);

// ---------- project menu ----------
$('#btn-menu').addEventListener('click', () => openOverlay(el('div', { class: 'box' },
  el('h3', {}, 'Project'),
  el('p', { class: 'hint' }, 'Your project saves automatically on this device.'),
  el('div', { class: 'btns' },
    button('New empty project', () => resetTo(false)),
    button('Load demo scene', () => resetTo(true)),
    button('Close', closeOverlay)),
  el('p', { class: 'hint' }, 'On iPhone: Safari → Share → Add to Home Screen to use it like an app.'))));
async function resetTo(demo) {
  if (!confirm('Replace the current project?')) return;
  stopPlay(); clearSong(); await assetClear();
  const p = newProject(); if (!demo) p.objects = [];
  state.sel = null; state.t = 0; setProject(p); closeOverlay();
}

// ---------- overlays ----------
function openOverlay(node, sheet = false) { overlay.replaceChildren(node); overlay.classList.toggle('sheet-mode', sheet); overlay.hidden = false; }
function closeOverlay() { overlay.hidden = true; overlay.replaceChildren(); }
overlay.addEventListener('click', (e) => { if (e.target === overlay && !exporting) closeOverlay(); });
let toastTimer;
function toast(msg) {
  let t = $('#toast'); if (!t) { t = el('div', { id: 'toast' }); document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
function reportErrors() {
  const errs = world.objects.errors.splice(0); if (errs.length) toast(errs.join(' · '));
}

// ---------- export ----------
async function paused(fn) {
  if (playing) stopPlay();
  exporting = true;
  try { return await fn(); } finally { exporting = false; layout(); }
}
function doRenderVideo() {
  const a = ASPECTS[state.project.aspect], pv = el('canvas', { width: a >= 1 ? 480 : 270, height: a >= 1 ? Math.round(480 / a) : Math.round(270 / a) });
  const bar = el('progress', { max: 1, value: 0 }), info = el('div', { class: 'hint' }, 'Starting…'), ac = new AbortController();
  openOverlay(el('div', { class: 'box' }, el('h3', {}, state.project.export.mode === 'hyper' ? 'Rendering · ✨ Hyperreal' : 'Rendering · ⚡ Fast'), pv, bar, info,
    el('div', { class: 'btns' }, button('Cancel', () => ac.abort(), 'danger')),
    el('p', { class: 'hint' }, 'Keep this screen open. On iPhone, keep it plugged in for long renders.')));
  return paused(async () => {
    try {
      const blob = await renderVideo(world, state.project, {
        preview: pv, signal: ac.signal,
        onProgress: (f, e, left) => { bar.value = f; info.textContent = `${Math.round(f * 100)}% · ${fmtDur(e)} elapsed · about ${fmtDur(left)} left`; },
      });
      showResult(blob, 'video/mp4', 'mp4');
    } catch (e) {
      if (e.name === 'AbortError') closeOverlay();
      else { console.error(e); openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Export failed'), el('p', {}, e.message || String(e)), button('Close', closeOverlay))); }
    }
  });
}
function doRenderStill(mode, peek = false) {
  if (peek) openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Rendering this frame in ✨ Hyperreal…')));
  return paused(async () => {
    try { showResult(await renderStill(world, state.project, state.t, mode, peek ? 720 : 0), 'image/png', 'png', peek); }
    catch (e) { console.error(e); closeOverlay(); toast('Could not render: ' + e.message); }
  });
}
function showResult(blob, type, ext, peek = false) {
  const url = URL.createObjectURL(blob);
  const name = `nadrisk-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
  const media = type.startsWith('video') ? el('video', { src: url, controls: true, playsinline: true }) : el('img', { src: url });
  const file = new File([blob], name, { type });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  openOverlay(el('div', { class: 'box' }, el('h3', {}, peek ? '✨ Hyperreal preview' : 'Done'), media,
    el('p', { class: 'hint' }, `${(blob.size / 1e6).toFixed(1)} MB`),
    el('div', { class: 'btns' },
      canShare ? button('Save / Share…', () => navigator.share({ files: [file] }).catch(() => {}), 'primary') : null,
      el('a', { class: 'btn' + (canShare ? '' : ' primary'), href: url, download: name }, 'Download'),
      button('Close', () => { closeOverlay(); URL.revokeObjectURL(url); }))));
}

// ---------- render loop (auto lowers preview resolution when the device struggles) ----------
let frameTimes = [], boost = 1, lastCheck = performance.now(), lastUi = 0;
world.stage.engine.runRenderLoop(() => {
  if (exporting || !state.project) return;
  const now = performance.now();
  if (playing) {
    state.t = audio.buffer ? playhead() : playFrom + (now - playStart) / 1000;
    if (state.t >= duration(state.project)) { stopPlay(); state.t = 0; startPlay(); }
  }
  const vp = $('#viewport');
  world.frame(state.project, state.t, vp.clientWidth / Math.max(1, vp.clientHeight));
  world.render();
  frameTimes.push(world.stage.engine.getDeltaTime()); if (frameTimes.length > 60) frameTimes.shift();
  if (now - lastCheck > 1500 && frameTimes.length >= 30) {
    lastCheck = now;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    if (avg > 34 && boost < 2.5) boost = Math.min(2.5, boost + 0.35);
    else if (avg < 20 && boost > 1) boost = Math.max(1, boost - 0.2);
    world.stage.engine.setHardwareScalingLevel(world.stage.baseScale * boost);
    $('#draft-badge').hidden = boost <= 1.01;
  }
  timeLabel.textContent = `${fmtTime(state.t)} / ${fmtTime(duration(state.project))}`;
  timeline.draw();
  if (now - lastUi > 120) { lastUi = now; for (const fn of ticks) if (fn !== timeline.draw) fn(); }
});

// ---------- state events ----------
onChange(async (kind) => {
  if (kind === 'live') return; // the render loop picks up live changes by itself
  if (!state.project.objects.find((o) => o.id === state.sel)) state.sel = null;
  await world.sync(state.project);
  world.objects.setHighlight(state.sel);
  orbitBtn.classList.toggle('on', state.project.view.orbit);
  layout(); refreshPanel(); reportErrors();
});

// ---------- boot ----------
(async function boot() {
  let p = null;
  try { const s = await kvGet('project'); if (s) p = JSON.parse(s); } catch {}
  if (!p || p.schema !== SCHEMA) p = newProject();
  if (p.song) {
    try { const a = await assetGet(p.song.asset); if (a) await loadSong(a.files[0].blob); } catch (e) { console.warn(e); }
  }
  state.t = 0;
  setProject(p);
  window.__app = { world, state, audio, ctx }; // for tests
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
