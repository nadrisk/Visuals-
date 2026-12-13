import './style.css';
import { state, setProject, newProject, onChange, undo, redo, newObject, newLight, newShot, LIGHT_SETUPS, MATERIAL_PRESETS, presetValues } from './core/state.js';
import { kvGet, assetGet, assetClear, kvSet } from './core/store.js';
import { audio, loadSong, play, stop, currentTime, clearSong, detectTempo, addStem, clearStems, setMidi } from './core/audio.js';
import { parseMidi } from './core/midi.js';
import { World3D, ASPECTS } from './scene/world3d.js';
import { objectsPanel, lookPanel, fxPanel, motionPanel, cameraPanel, audioPanel, exportPanel, fmtDur } from './ui/panels.js';
import { estimate, renderVideo, renderStill } from './export/exporter.js';
import { el, button } from './ui/controls.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#render-canvas');
const world = new World3D(canvas);
const panelEl = $('#panel');
const PANELS = { objects: objectsPanel, look: lookPanel, fx: fxPanel, motion: motionPanel, camera: cameraPanel, audio: audioPanel, export: exportPanel };

let exporting = false, playing = false, playStart = 0, playOffset = 0;

const ctx = {
  select(id) { state.sel = id; world.objects.setHighlight(id); refreshPanel(); },
  reload() { world.sync(state.project).then(() => world.objects.setHighlight(state.sel)); refreshPanel(); },
  sync() { world.sync(state.project); },
  refreshPanel: () => refreshPanel(),
  setTime(t) { setTime(t); },
  playFrom(t) { setTime(t); startPlay(); },
  updateTransport: () => updateTransport(),
  layout: () => layout(),
  toast,
  estimate: () => withPause(() => estimate(world, state.project)),
  renderVideo: () => doRenderVideo(),
  renderStill: () => doRenderStill(),
  reloadStems: () => reloadStems(),
};

async function reloadStems() {
  clearStems();
  for (const st of state.project.audio.stems || []) {
    const a = await assetGet(st.asset); if (a) await addStem(a.files[0].blob, st.name);
  }
}
async function loadAudioAssets(p) {
  if (p.audio.songAsset) {
    try { const a = await assetGet(p.audio.songAsset); if (a) await loadSong(a.files[0].blob, a.name); } catch (e) { console.warn(e); }
  }
  try { await reloadStems(); } catch (e) { console.warn(e); }
  setMidi(null);
  if (p.audio.midiAsset) {
    try { const a = await assetGet(p.audio.midiAsset); if (a) setMidi(parseMidi(await a.files[0].blob.arrayBuffer())); } catch (e) { console.warn(e); }
  }
}

function refreshPanel() {
  const y = panelEl.scrollTop;
  panelEl.replaceChildren(...PANELS[state.tab](ctx).filter(Boolean));
  panelEl.scrollTop = y;
}

// ---- tabs ----
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
  state.tab = b.dataset.tab; panelEl.scrollTop = 0; refreshPanel();
}));

// ---- layout: fit the chosen aspect ratio inside the stage area ----
function layout() {
  const wrap = $('#stage-wrap'), vp = $('#viewport');
  const a = ASPECTS[state.project ? state.project.aspect : '16:9'];
  if (window.innerWidth < 900) { // phone: shrink the stage area to the video frame
    const want = Math.round(Math.min(window.innerHeight * 0.46, (window.innerWidth - 16) / a + 16));
    if (wrap.style.height !== want + 'px') wrap.style.height = want + 'px';
  } else wrap.style.height = '';
  const W = wrap.clientWidth - 16, H = wrap.clientHeight - 16;
  let w = W, h = W / a; if (h > H) { h = H; w = H * a; }
  vp.style.width = Math.floor(w) + 'px'; vp.style.height = Math.floor(h) + 'px';
  world.stage.engine.resize();
}
new ResizeObserver(() => layout()).observe($('#stage-wrap'));

// ---- transport ----
const scrub = $('#scrub'), timeLabel = $('#time-label'), playBtn = $('#btn-play');
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function updateTransport() {
  const d = state.project.duration;
  scrub.max = d; scrub.value = state.t; timeLabel.textContent = `${fmtT(state.t)} / ${fmtT(d)}`;
}
function setTime(t) {
  state.t = Math.max(0, Math.min(state.project.duration, t));
  if (playing) { stopPlay(); startPlay(); }
  updateTransport();
}
function startPlay() {
  playing = true; playBtn.textContent = '❚❚';
  if (state.t >= state.project.duration - 0.05) state.t = 0;
  play(state.t); playStart = performance.now(); playOffset = state.t;
}
function stopPlay() { playing = false; playBtn.textContent = '▶'; stop(); }
playBtn.addEventListener('click', () => (playing ? stopPlay() : startPlay()));
scrub.addEventListener('input', () => { if (playing) stopPlay(); state.t = parseFloat(scrub.value); updateTransport(); });
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) { e.preventDefault(); playing ? stopPlay() : startPlay(); }
});

// ---- tap to select ----
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
  const sc = world.stage.scene;
  const pick = sc.pick(sc.pointerX, sc.pointerY, (m) => m.metadata && m.metadata.objId);
  ctx.select(pick && pick.hit ? pick.pickedMesh.metadata.objId : null);
});

// ---- undo / redo / menu ----
$('#btn-undo').addEventListener('click', undo);
$('#btn-redo').addEventListener('click', redo);
$('#btn-menu').addEventListener('click', () => {
  const box = el('div', { class: 'box' },
    el('h3', {}, 'Project'),
    el('p', { class: 'hint' }, 'Your project saves automatically on this device.'),
    el('div', { class: 'btns' },
      button('New empty project', async () => {
        if (!confirm('Start a new empty project? The current one will be replaced.')) return;
        const p = newProject(); p.objects = []; await resetTo(p); closeOverlay();
      }),
      button('Load demo scene', async () => { if (!confirm('Replace the current project with the demo?')) return; await resetTo(newProject()); closeOverlay(); }),
      button('Close', closeOverlay)),
    el('p', { class: 'hint' }, 'Tip: in Safari, tap Share → Add to Home Screen to use this like an app.'),
  );
  openOverlay(box);
});
async function resetTo(p) {
  stopPlay(); clearSong(); clearStems(); setMidi(null); await assetClear(); state.sel = null; state.t = 0;
  setProject(p); await kvSet('project', JSON.stringify(p));
}

const overlay = $('#overlay');
function openOverlay(node) { overlay.replaceChildren(node); overlay.hidden = false; }
function closeOverlay() { overlay.hidden = true; overlay.replaceChildren(); }

let toastTimer;
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = el('div', { id: 'toast', style: 'position:fixed;left:50%;top:60px;transform:translateX(-50%);background:#000c;color:#fff;padding:8px 14px;border-radius:10px;z-index:20;font-size:13px' }); document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2500);
}

// ---- export ----
async function withPause(fn) {
  const was = playing; if (playing) stopPlay();
  exporting = true;
  try { return await fn(); } finally { exporting = false; if (was) startPlay(); }
}

async function doRenderVideo() {
  if (playing) stopPlay();
  const pv = el('canvas', { width: 480, height: 270 });
  const a = ASPECTS[state.project.aspect]; if (a < 1) { pv.width = 270; pv.height = Math.round(270 / a); } else pv.height = Math.round(480 / a);
  const bar = el('progress', { max: 1, value: 0 });
  const info = el('div', { class: 'hint' }, 'Starting…');
  const ac = new AbortController();
  const cancel = button('Cancel', () => ac.abort(), 'danger');
  openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Rendering video'), pv, bar, info, el('div', { class: 'btns' }, cancel),
    el('p', { class: 'hint' }, 'Keep this screen open. Each frame is rendered at full quality, so this can be slower than real time.')));
  exporting = true;
  try {
    const blob = await renderVideo(world, state.project, {
      preview: pv, signal: ac.signal,
      onProgress: (f, el2, left) => { bar.value = f; info.textContent = `${Math.round(f * 100)}% · ${fmtDur(el2)} elapsed · about ${fmtDur(left)} left`; },
    });
    showResult(blob, 'video/mp4', 'mp4');
  } catch (e) {
    if (e.name === 'AbortError') closeOverlay();
    else { console.error(e); openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Export failed'), el('p', {}, e.message || String(e)), button('Close', closeOverlay))); }
  } finally { exporting = false; layout(); }
}

async function doRenderStill() {
  if (playing) stopPlay();
  exporting = true;
  try { const blob = await renderStill(world, state.project, state.t); showResult(blob, 'image/png', 'png'); }
  catch (e) { toast('Could not save still: ' + e.message); }
  finally { exporting = false; layout(); }
}

function showResult(blob, type, ext) {
  const url = URL.createObjectURL(blob);
  const name = `nadrisk-visuals-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
  const media = type.startsWith('video') ? el('video', { src: url, controls: true, playsinline: true, style: 'width:100%;border-radius:8px' }) : el('img', { src: url, style: 'width:100%;border-radius:8px' });
  const file = new File([blob], name, { type });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Done'), media,
    el('p', { class: 'hint' }, `${(blob.size / 1e6).toFixed(1)} MB`),
    el('div', { class: 'btns' },
      canShare ? button('Save / Share…', () => navigator.share({ files: [file] }).catch(() => {}), 'primary') : null,
      el('a', { class: 'btn' + (canShare ? '' : ' primary'), href: url, download: name }, 'Download'),
      button('Close', () => { closeOverlay(); URL.revokeObjectURL(url); })),
    canShare ? el('p', { class: 'hint' }, 'On iPhone: Save / Share → Save Video puts it in Photos.') : null));
}

// ---- render loop with automatic draft preview ----
let frameTimes = [], scaleBoost = 1, lastUi = 0, lastCheck = performance.now();
const baseScale = 1 / Math.min(2, window.devicePixelRatio || 1);
world.stage.engine.runRenderLoop(() => {
  if (exporting || !state.project) return;
  const now = performance.now();
  if (playing) {
    state.t = audio.buffer ? currentTime() : playOffset + (now - playStart) / 1000;
    if (state.t >= state.project.duration) { stopPlay(); state.t = 0; startPlay(); }
  }
  const vp = $('#viewport');
  world.fps = Math.max(10, Math.min(60, world.stage.engine.getFps() || 60));
  world.frame(state.t, vp.clientWidth / Math.max(1, vp.clientHeight));
  world.render();
  frameTimes.push(world.stage.engine.getDeltaTime()); if (frameTimes.length > 60) frameTimes.shift();
  if (now - lastCheck > 1500 && frameTimes.length >= 30) {
    lastCheck = now;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    if (avg > 34 && scaleBoost < 2.5) scaleBoost = Math.min(2.5, scaleBoost + 0.35);
    else if (avg < 20 && scaleBoost > 1) scaleBoost = Math.max(1, scaleBoost - 0.2);
    world.stage.engine.setHardwareScalingLevel(baseScale * scaleBoost);
    $('#draft-badge').hidden = scaleBoost <= 1.01;
  }
  if (now - lastUi > 100) { lastUi = now; updateTransport(); }
});

// ---- state events ----
onChange(async (kind) => {
  if (kind === 'load') {
    if (!state.project.objects.find((o) => o.id === state.sel)) state.sel = null;
    await world.sync(state.project);
    world.objects.setHighlight(state.sel);
    layout(); updateTransport(); refreshPanel();
  }
});

// ---- boot ----
(async function boot() {
  let p = null;
  try { const s = await kvGet('project'); if (s) p = JSON.parse(s); } catch {}
  if (!p || p.version !== 1) p = newProject();
  // migrate projects saved by older versions
  const fresh = newProject();
  Object.assign(p, { camMode: 'sequence', cutEvery: 4, cutOrder: 'order', ...p });
  if (!p.fx) p.fx = fresh.fx;
  p.audio = { ...fresh.audio, ...p.audio };
  state.t = Math.min(2.5, p.duration);
  setProject(p);
  await loadAudioAssets(p);
  refreshPanel();
  if (world.errors.length) toast(world.errors.join(' · '));
  window.__app = { world, state, audio, detectTempo, mods: { newObject, newLight, newShot, LIGHT_SETUPS, MATERIAL_PRESETS, presetValues } }; // for debugging / tests
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
