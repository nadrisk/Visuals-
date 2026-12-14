import './style.css';
import { state, setProject, newProject, onChange, undo, redo, commit, live, settle, quiet, selected, selectedCue, selectedEvent, uid, duration, upgrade, SCHEMA, onSave, flushSave } from './core/state.js';
import { kvGet, kvSet, assetGet, assetSet } from './core/store.js';
import * as projects from './core/projects.js';
import { audio, loadSong, clearSong, detectTempo, play, stop, playhead, findHits, FR } from './core/audio.js';
import { newLightEvent } from './scene/rhythm.js';
import { MOODS } from './scene/lights.js';
import { newCue, sortedCues, snapTime, cameraState, autoCues, LENSES, ELEV_MIN, ELEV_MAX } from './scene/camera.js';
import { World, ASPECTS } from './scene/world.js';
import { tidyClusters, layoutCluster } from './scene/cluster.js';
import { separate } from './scene/objects.js';
import { PANELS, songSheet, fmtTime, fmtDur } from './ui/panels.js';
import { mountTimeline } from './ui/timeline.js';
import { el, button, setFold } from './ui/dom.js';
import { icon, hydrateIcons } from './ui/icons.js';
import { estimate, renderVideo, renderStill } from './export/exporter.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#render-canvas'), panelEl = $('#panel'), overlay = $('#overlay');
const world = new World(canvas);
let exporting = false, playing = false, playStart = 0, playFrom = 0;
const ticks = new Set();
hydrateIcons();

const ctx = {
  world, ui: { freeTurn: false },
  select(id) {
    state.sel = id; world.objects.setHighlight(id);
    if (id && state.tab !== 'objects') { state.tab = 'objects'; showTab(); } else refreshPanel();
  },
  setTime: (t) => setTime(t),
  refresh: () => refreshPanel(),
  showTab: (tab) => { state.tab = tab; showTab(); },
  onTick: (fn) => ticks.add(fn),
  openOverlay, closeOverlay, toast, openSong,
  async add(o) {
    commit((p) => { p.objects.push(o); });
    state.sel = o.id;
    await world.sync(state.project);
    quiet((p) => separate(p, world.objects, o.id)); // real size is known once built
    world.objects.setHighlight(o.id); state.tab = 'objects'; showTab(); reportErrors();
  },
  duplicate() {
    const o = selected(); if (!o) return;
    const c = { ...JSON.parse(JSON.stringify(o)), id: uid(), name: o.name + ' copy', x: o.x + 0.3 };
    delete c.cluster; delete c.cl;
    commit((p) => { p.objects.splice(p.objects.indexOf(o) + 1, 0, c); separate(p, world.objects, c.id); });
    ctx.select(c.id);
  },
  remove() {
    const C = (state.project.clusters || []).find((c) => c.id === state.sel);
    if (C) { commit((p) => { p.objects = p.objects.filter((x) => x.cluster !== C.id); tidyClusters(p); }); ctx.select(null); return; }
    const o = selected(); if (!o) return;
    commit((p) => {
      p.objects = p.objects.filter((x) => x.id !== o.id);
      tidyClusters(p); const oc = o.cluster && p.clusters.find((c) => c.id === o.cluster); if (oc) layoutCluster(p, world.objects, oc);
      for (const x of p.objects) if (x.place === 'on' && x.on === o.id) x.place = 'ground'; // whatever sat on it lands on the floor
      for (const c of p.cues) if (c.objs) delete c.objs[o.id];
      separate(p, world.objects);
    });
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
  // ---- cues ----
  selectCue(id) {
    state.cue = id;
    if (id && state.tab !== 'camera') { state.tab = 'camera'; showTab(); } else refreshPanel();
  },
  addCue() {
    const p = state.project, t = Math.min(duration(p), snapTime(p, state.t));
    const same = p.cues.find((c) => Math.abs(c.t - t) < 0.02);
    if (same) { ctx.selectCue(same.id); return; }
    const prev = sortedCues(p).filter((q) => q.t <= t).pop();
    const c = newCue(t, { name: 'Cue ' + (p.cues.length + 1), ...viewAt(t), rhythm: { ...((prev && prev.rhythm) || p.rig.base) } });
    commit((q) => { q.cues.push(c); });
    ctx.selectCue(c.id); setTime(t);
  },
  autoCues() {
    const p = state.project;
    if (!p.song || !audio.curves) { toast('Add a song first: Auto cues listens to it.'); return; }
    if (p.cues.length && !confirm('Replace your cues with automatic ones?')) return;
    const cues = autoCues(p, audio.curves, FR);
    commit((q) => { q.cues = cues; });
    toast(`${cues.length} cues placed`); ctx.selectCue(cues[0] && cues[0].id);
  },
  stepCue(dir) {
    const cues = sortedCues(state.project); if (!cues.length) return;
    let i = cues.findIndex((c) => c.id === state.cue);
    if (i < 0) i = dir > 0 ? cues.findIndex((c) => c.t > state.t + 0.01) : cues.map((c) => c.t < state.t - 0.01).lastIndexOf(true);
    else i += dir;
    const c = cues[Math.max(0, Math.min(cues.length - 1, i < 0 ? 0 : i))];
    setTime(c.t); ctx.selectCue(c.id);
  },
  duplicateCue() {
    const c = selectedCue(); if (!c) return;
    const p = state.project, bar = p.song ? (240 / p.song.bpm) : 2;
    const d = { ...JSON.parse(JSON.stringify(c)), id: uid(), name: c.name + ' copy', t: Math.min(duration(p), snapTime(p, c.t + bar)) };
    commit((q) => { q.cues.push(d); }); setTime(d.t); ctx.selectCue(d.id);
  },
  deleteCue() {
    const c = selectedCue(); if (!c) return;
    commit((q) => { q.cues = q.cues.filter((x) => x.id !== c.id); }); ctx.selectCue(null);
  },
  // ---- light events ----
  selectEvent(id) {
    state.ev = id;
    if (id && state.tab !== 'light') { state.tab = 'light'; showTab(); } else refreshPanel();
  },
  addEvent(type = 'hit') {
    const p = state.project, beat = p.song ? 60 / p.song.bpm : 0.5;
    const t = Math.min(duration(p), snapTime({ ...p, cam: { ...p.cam, snap: p.cam.snap === 'off' ? 'off' : 'beat' } }, state.t));
    const dur = { hit: 1, flash: 0.5, fadein: 4, fadeout: 4, swell: 8, burst: 2, hits: 8, blackout: 1 }[type] * beat;
    const pos = type === 'flash' || type === 'burst' ? 'front' : type === 'hits' ? 'rig' : 'back';
    const pal = (MOODS[p.look.mood] || MOODS.studio).rig;
    const e = newLightEvent(t, { type, dur, pos, color: pal[p.lightEvents.length % pal.length] });
    commit((q) => { q.lightEvents.push(e); });
    ctx.selectEvent(e.id);
  },
  duplicateEvent() {
    const e = selectedEvent(); if (!e) return;
    const d = { ...e, id: uid(), t: Math.min(duration(state.project), e.t + e.dur) };
    commit((q) => { q.lightEvents.push(d); }); ctx.selectEvent(d.id);
  },
  deleteEvent() {
    const e = selectedEvent(); if (!e) return;
    commit((q) => { q.lightEvents = q.lightEvents.filter((x) => x.id !== e.id); }); ctx.selectEvent(null);
  },
  estimate: () => paused(() => estimate(world, state.project)),
  renderVideo: () => doRenderVideo(),
  renderStill: () => doRenderStill(state.project.export.mode),
  peek: () => doRenderStill('hyper', true),
};

// Camera values at time t, so a new cue starts from exactly what you see.
function viewAt(t) {
  const p = state.project, vp = $('#viewport'), st = cameraState(p, world.objects, t, duration(p), vp.clientWidth / Math.max(1, vp.clientHeight));
  if (!st) return { az: Math.round(((p.view.az + (p.view.orbit ? t * 6 : 0) + 540) % 360) - 180), elev: p.view.elev, dist: 0.75, lens: 'normal' };
  const [, , , , az, elev, dist, fov, , fish, roll, tilt] = st.s;
  const lens = fish > 0.5 ? 'fisheye' : Object.entries(LENSES).filter(([k]) => k !== 'fisheye').reduce((a, b) => (Math.abs(b[1] - fov) < Math.abs(a[1] - fov) ? b : a))[0];
  const active = sortedCues(p).filter((c) => c.t <= t).pop();
  return {
    az: Math.round((((az % 360) + 540) % 360) - 180), elev: Math.round(elev), dist: Math.round(dist * 100) / 100, lens, roll: Math.round(roll), tilt: Math.round(tilt),
    focus: active ? active.focus : 'scene',
  };
}

// ---------- panels & tabs ----------
function refreshPanel() {
  const y = panelEl.scrollTop;
  ticks.clear(); ticks.add(timeline.draw);
  panelEl.replaceChildren(...PANELS[state.tab](ctx).filter(Boolean));
  jumpBar();
  panelEl.scrollTop = y;
}
// Quick links to the sections of a long tab, plus "collapse all".
function jumpBar() {
  const targets = [...panelEl.children].filter((n) => (n.dataset.title && !n.classList.contains('fx')) || n.classList.contains('fxlabel'));
  if (targets.length < 4) return;
  const go = (n) => {
    if (n.classList.contains('fold') && !n.classList.contains('open')) { n.classList.add('open'); setFold(n.dataset.fold, true); }
    const bar = panelEl.querySelector('.jump');
    panelEl.scrollTo({ top: Math.max(0, n.offsetTop - (bar ? bar.offsetHeight : 0) - 4), behavior: 'smooth' });
  };
  const collapse = () => {
    for (const n of panelEl.querySelectorAll(':scope > .fold.open')) { n.classList.remove('open'); setFold(n.dataset.fold, false); }
    panelEl.scrollTo({ top: 0 });
  };
  panelEl.prepend(el('div', { class: 'jump' },
    el('button', { class: 'jc', title: 'Collapse all sections', onclick: collapse }, icon('collapse', 14)),
    ...targets.map((n) => el('button', { class: n.classList.contains('live') ? 'live' : '', onclick: () => go(n) }, n.dataset.title || n.textContent))));
}
function showTab() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  panelEl.scrollTop = 0; refreshPanel();
}
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; showTab(); }));
$('#btn-export').addEventListener('click', () => { state.tab = 'export'; showTab(); });

// ---------- layout: fit the video frame in the stage area ----------
// ---------- UI layout prefs (this device): panel width, timeline height / folded, phone sheet ----------
const app = $('#app');
let ui = {};
try { ui = JSON.parse(localStorage.getItem('nv-ui') || '{}'); } catch { ui = {}; }
const saveUi = () => { try { localStorage.setItem('nv-ui', JSON.stringify(ui)); } catch { /* private mode */ } };
const isPhone = () => window.innerWidth < 900;
function applyUi() {
  const p = state.project, empty = !p || (!p.song && !p.cues.length && !p.lightEvents.length);
  if (ui.sideW) app.style.setProperty('--side-w', ui.sideW + 'px');
  if (ui.tlH) app.style.setProperty('--tl-h', ui.tlH + 'px');
  app.classList.toggle('tl-min', ui.tl === 'min' || (ui.tl !== 'open' && empty));
  app.classList.toggle('sheet-full', ui.sheet === 'full');
}
$('#btn-tl').addEventListener('click', () => { ui.tl = app.classList.contains('tl-min') ? 'open' : 'min'; saveUi(); applyUi(); });
function grip(node, onMove) {
  node.addEventListener('pointerdown', (e) => {
    e.preventDefault(); node.setPointerCapture(e.pointerId); node.classList.add('on');
    const mv = (ev) => { onMove(ev); applyUi(); };
    const up = () => { node.classList.remove('on'); node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); saveUi(); };
    node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up);
  });
}
grip($('#side-grip'), (e) => { ui.sideW = Math.round(Math.max(300, Math.min(Math.min(640, window.innerWidth - 440), window.innerWidth - e.clientX))); });
grip($('#tl-grip'), (e) => { ui.tlH = Math.round(Math.max(60, Math.min(Math.min(440, window.innerHeight * 0.55), window.innerHeight - e.clientY))); ui.tl = 'open'; });
// phone: drag the sheet's grip up for more room, down to see the picture big again (tap toggles)
{
  const g = $('#sheet-grip'); let y0 = null;
  g.addEventListener('pointerdown', (e) => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointerup', (e) => {
    if (y0 == null) return; const dy = e.clientY - y0; y0 = null;
    ui.sheet = Math.abs(dy) < 8 ? (ui.sheet === 'full' ? 'half' : 'full') : dy < 0 ? 'full' : 'half';
    saveUi(); applyUi(); layout();
  });
}
function layout() {
  const wrap = $('#stage-wrap'), vp = $('#viewport'), a = ASPECTS[state.project ? state.project.aspect : '16:9'];
  if (isPhone() && !app.classList.contains('present')) {
    const want = Math.round(Math.min(window.innerHeight * (ui.sheet === 'full' ? 0.2 : 0.4), (window.innerWidth - 16) / a + 16));
    if (wrap.style.height !== want + 'px') wrap.style.height = want + 'px';
  } else wrap.style.height = '';
  const pad = app.classList.contains('present') ? 0 : isPhone() ? 16 : 28;
  const W = wrap.clientWidth - pad, H = wrap.clientHeight - pad;
  let w = W, h = W / a; if (h > H) { h = H; w = H * a; }
  vp.style.width = Math.floor(w) + 'px'; vp.style.height = Math.floor(h) + 'px';
  world.stage.engine.resize();
}
new ResizeObserver(() => layout()).observe($('#stage-wrap'));
window.addEventListener('resize', () => layout());

// ---------- transport ----------
const timeline = mountTimeline($('#timeline'), ctx);
const playBtn = $('#btn-play'), timeLabel = $('#time-label');
function setTime(t) {
  state.t = Math.max(0, Math.min(duration(state.project), t));
  if (playing) { stopPlay(); startPlay(); }
}
function startPlay() {
  if (state.t >= duration(state.project) - 0.05) state.t = 0;
  playing = true; playIcons();
  play(state.t); playStart = performance.now(); playFrom = state.t;
}
function stopPlay() { playing = false; playIcons(); stop(); }
function playIcons() {
  playBtn.replaceChildren(icon(playing ? 'pause' : 'play', 17)); playBtn.title = playing ? 'Pause (Space)' : 'Play (Space)';
  $('#pr-play').replaceChildren(icon(playing ? 'pause' : 'play', 22));
}
playBtn.addEventListener('click', () => (playing ? stopPlay() : startPlay()));
$('#btn-start').addEventListener('click', () => setTime(0));
$('#btn-addcue').addEventListener('click', () => ctx.addCue());
$('#btn-prevcue').addEventListener('click', () => ctx.stepCue(-1));
$('#btn-nextcue').addEventListener('click', () => ctx.stepCue(1));

// ---------- full-screen preview: only the picture; tap to show the controls ----------
const presentUi = $('#present-ui'); let fadeT = 0;
const present = () => app.classList.contains('present');
function wakePresent() { presentUi.classList.remove('fade'); clearTimeout(fadeT); fadeT = setTimeout(() => playing && presentUi.classList.add('fade'), 2200); }
function enterPresent() {
  app.classList.add('present'); presentUi.hidden = false; world.objects.setHighlight(null); layout();
  const de = document.documentElement;
  if (de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen().catch(() => {});
  if (!playing) startPlay();
  wakePresent();
}
function exitPresent() {
  if (!present()) return;
  app.classList.remove('present'); presentUi.hidden = true; clearTimeout(fadeT); world.objects.setHighlight(state.sel);
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  layout();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exitPresent(); });
$('#btn-full').addEventListener('click', enterPresent);
$('#pr-exit').addEventListener('click', exitPresent);
$('#pr-play').addEventListener('click', () => { playing ? stopPlay() : startPlay(); wakePresent(); });
presentUi.addEventListener('pointermove', wakePresent);

// ---------- keyboard shortcuts sheet ----------
function showKeys() {
  const K = [['Space', 'Play / pause'], ['F', 'Full-screen preview'], ['Esc', 'Leave full screen / close'], ['T', 'Show / hide the timeline'],
    ['⌘Z', 'Undo'], ['⇧⌘Z', 'Redo'], ['⌘D', 'Duplicate object'], ['⌫', 'Delete the selected object, cue or light event'],
    ['M', 'Add a camera cue here'], ['J  /  K', 'Previous / next cue'], ['L', 'Add a light hit here'], ['Home', 'Go to the start'],
    ['1 – 5', 'Objects · Look · Light · Camera · Export'], ['?', 'This list']];
  openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Keyboard shortcuts'),
    el('div', { class: 'keys' }, ...K.flatMap(([k, t]) => [el('kbd', {}, k), el('span', {}, t)])),
    el('h4', {}, 'Controls'),
    el('p', { class: 'hint' }, 'Drag a pink number sideways to change it (hold Shift for fine steps), or click it to type. Double-click a slider to reset it. Drag the edge of the panel or the top of the timeline to resize them.'),
    el('div', { class: 'btns' }, button('Close', closeOverlay))));
}
$('#btn-help').addEventListener('click', showKeys);

// ---------- viewer: tap to select, drag to look around (preview only) ----------
const orbitBtn = $('#btn-orbit');
$('#btn-peek').addEventListener('click', () => ctx.peek());
orbitBtn.addEventListener('click', () => { quiet((p) => { p.view.orbit = !p.view.orbit; }); orbitBtn.classList.toggle('on', state.project.view.orbit); });
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (present()) { wakePresent(); return; } down = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y, p = state.project;
  if (!down.moved && Math.hypot(dx, dy) > 6) {
    down.moved = true;
    if (p.cues.length) { // dragging edits a cue: the selected one, or the one playing now
      const c = selectedCue() || sortedCues(p).filter((q) => q.t <= state.t + 0.01).pop() || sortedCues(p)[0];
      down.cue = c.id; down.az = c.az; down.el = c.elev;
      if (state.cue !== c.id) ctx.selectCue(c.id);
      setTime(c.t);
    } else { down.az = p.view.az; down.el = p.view.elev; }
  }
  if (!down.moved) return;
  const az = (((down.az - dx * 0.4) % 360) + 540) % 360 - 180;
  if (down.cue) live((q) => { const c = q.cues.find((x) => x.id === down.cue); if (c) { c.az = az; c.elev = Math.max(ELEV_MIN, Math.min(ELEV_MAX, down.el + dy * 0.25)); } });
  else quiet((q) => { q.view.az = az; q.view.elev = Math.max(2, Math.min(70, down.el + dy * 0.25)); });
});
canvas.addEventListener('pointerup', () => {
  if (down && !down.moved) {
    const sc = world.stage.scene, pick = sc.pick(sc.pointerX, sc.pointerY, (m) => m.metadata && m.metadata.objId);
    ctx.select(pick && pick.hit ? pick.pickedMesh.metadata.objId : null);
  } else if (down && down.cue) { settle(); refreshPanel(); }
  down = null;
});

// ---------- keyboard (Mac) ----------
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (present()) exitPresent(); else if (!overlay.hidden && !exporting) closeOverlay(); return; }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) || !overlay.hidden) return;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'f') { e.preventDefault(); present() ? exitPresent() : enterPresent(); return; }
    if (k === 't') { $('#btn-tl').click(); return; }
    if (e.key === '?') { showKeys(); return; }
    if ('12345'.includes(e.key) && e.key.length === 1) { state.tab = ['objects', 'look', 'light', 'camera', 'export'][+e.key - 1]; showTab(); return; }
  }
  if (e.code === 'Space') { e.preventDefault(); playing ? stopPlay() : startPlay(); }
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); ctx.duplicate(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (state.tab === 'camera' && state.cue) { e.preventDefault(); ctx.deleteCue(); }
    else if (state.tab === 'light' && state.ev) { e.preventDefault(); ctx.deleteEvent(); }
    else if (state.sel) { e.preventDefault(); ctx.remove(); }
  }
  else if (!mod && e.key.toLowerCase() === 'm') ctx.addCue();
  else if (!mod && e.key.toLowerCase() === 'l') ctx.addEvent('hit');
  else if (!mod && e.key.toLowerCase() === 'j') ctx.stepCue(-1);
  else if (!mod && e.key.toLowerCase() === 'k') ctx.stepCue(1);
  else if (e.key === 'Home') setTime(0);
});
$('#btn-undo').addEventListener('click', undo);
$('#btn-redo').addEventListener('click', redo);

// ---------- projects ----------
let lastThumb = 0;
function thumbnail() {
  const src = world.stage.canvas; if (!src.width) return null;
  const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * src.height / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}
onSave((id, json) => {
  if (!id) return Promise.resolve();
  const now = performance.now(), thumb = !exporting && now - lastThumb > 4000 ? thumbnail() : null;
  if (thumb) lastThumb = now;
  return projects.saveProject(id, json, thumb);
});

async function openProject(id, p = null) {
  await flushSave(); stopPlay(); clearSong();
  p = p || (await projects.readProject(id));
  if (!p || p.schema !== SCHEMA) { toast('That project could not be opened.'); return; }
  upgrade(p);
  if (p.song) { try { const a = await assetGet(p.song.asset); if (a) await loadSong(a.files[0].blob); } catch (e) { console.warn(e); } }
  state.projectId = id; await projects.setCurrent(id);
  state.sel = null; state.cue = null; state.ev = null; state.t = 0;
  setProject(p); lastThumb = 0;
}
async function newProjectFrom(demo) {
  const p = newProject(); if (!demo) p.objects = [];
  p.name = demo ? 'Demo scene' : 'Untitled';
  const id = await projects.createProject(p); await openProject(id, p);
}
const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

async function showProjects() {
  await flushSave();
  const list = await projects.listProjects();
  const cards = list.map((e) => {
    const cur = e.id === state.projectId;
    const menu = (ev) => {
      ev.stopPropagation();
      openOverlay(el('div', { class: 'box' }, el('h3', {}, e.name),
        el('div', { class: 'btns col' },
          button('Rename', async () => { const n = prompt('Project name', e.name); if (!n) return;
            if (cur) commit((q) => { q.name = n; }); else await projects.renameProject(e.id, n); showProjects(); }),
          button('Duplicate', async () => { await projects.duplicateProject(e.id); showProjects(); }),
          button('Delete', async () => {
            if (!confirm(`Delete “${e.name}”? This cannot be undone.`)) return;
            await projects.deleteProject(e.id);
            if (cur) { const rest = await projects.listProjects(); if (rest.length) await openProject(rest[0].id); else await newProjectFrom(true); }
            await projects.cleanAssets(state.project); showProjects();
          }, 'danger'),
          button('Back', showProjects))));
    };
    return el('div', { class: 'pcard' + (cur ? ' on' : ''), onclick: async () => { if (!cur) await openProject(e.id); closeOverlay(); } },
      e.thumb ? el('img', { src: e.thumb }) : el('div', { class: 'pthumb' }, '◆'),
      el('div', { class: 'pmeta' }, el('b', {}, e.name), el('span', {}, cur ? 'Open now' : fmtDate(e.updated))),
      el('button', { class: 'pmore', title: 'More', onclick: menu }, '⋯'));
  });
  const fileIn = el('input', { type: 'file', accept: '.nadrisk,.zip', style: { display: 'none' } });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; if (!f) return;
    try { toast('Opening project file…'); const id = await projects.importProjectFile(f); await openProject(id); closeOverlay(); }
    catch (err) { toast('Could not open: ' + err.message); }
  });
  openOverlay(el('div', { class: 'box wide' },
    el('h3', {}, 'Projects'),
    el('div', { class: 'btns' },
      button('＋ New project', async () => { await newProjectFrom(false); closeOverlay(); }, 'primary'),
      button('Demo scene', async () => { await newProjectFrom(true); closeOverlay(); })),
    el('div', { class: 'pgrid' }, ...cards),
    el('h4', {}, 'Move between devices'),
    el('p', { class: 'hint' }, 'A project file holds the project with its song, models and images. Save it on one device (AirDrop, iCloud Drive, Files) and open it on another.'),
    el('div', { class: 'btns' },
      button('Save project file…', saveProjectFile),
      el('label', { class: 'btn' }, 'Open project file…', fileIn)),
    el('p', { class: 'hint' }, 'Projects save automatically on this device. On iPhone: Safari → Share → Add to Home Screen to use it like an app.'),
    el('p', { class: 'hint' }, `Version ${__VERSION__}`),
    el('div', { class: 'btns' }, button('Close', closeOverlay))));
}
async function saveProjectFile() {
  await flushSave();
  const blob = await projects.exportProjectFile(state.project);
  const name = safeName(state.project.name) + '.nadrisk', file = new File([blob], name, { type: 'application/zip' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
}
const safeName = (n) => (n || 'project').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'project';
$('#btn-menu').addEventListener('click', showProjects);
$('#proj-name').addEventListener('click', showProjects);

// ---------- overlays ----------
function openOverlay(node, sheet = false) { songOpen = false; overlay.replaceChildren(node); overlay.classList.toggle('sheet-mode', sheet); overlay.hidden = false; }
function closeOverlay() { overlay.hidden = true; overlay.replaceChildren(); songOpen = false; }
// The Song sheet stays open while you edit it, so it redraws after each change.
let songOpen = false;
function openSong() { openOverlay(el('div', { class: 'sheet' }, ...songSheet(ctx).filter(Boolean)), true); songOpen = true; }
$('#btn-song').addEventListener('click', openSong);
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
  const name = `${safeName(state.project.name)}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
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
let frameTimes = [], boost = 1, lastCheck = performance.now(), lastUi = 0, activeCue = '';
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
  if (present()) $('#pr-time').textContent = timeLabel.textContent;
  timeline.draw();
  if (now - lastUi > 120) {
    lastUi = now; for (const fn of ticks) if (fn !== timeline.draw) fn();
    // the Light tab edits the rhythm of the cue under the playhead: follow it
    const active = sortedCues(state.project).filter((c) => c.t <= state.t + 1e-3).pop();
    const id = active ? active.id : '';
    if (id !== activeCue) { activeCue = id; if (['light', 'objects', 'camera', 'look'].includes(state.tab) && !panelEl.contains(document.activeElement)) refreshPanel(); }
  }
});

// ---------- state events ----------
let hitsSig = '';
function refreshHits() {
  const sig = audio.curves ? JSON.stringify(state.project.rig.sens) + (state.project.song && state.project.song.asset) : '';
  if (sig === hitsSig) return; hitsSig = sig;
  audio.hits = audio.curves ? findHits(state.project.rig.sens) : null;
}
onChange(async (kind) => {
  refreshHits();
  if (kind === 'live') return; // the render loop picks up live changes by itself
  if (!state.project.objects.find((o) => o.id === state.sel) && !(state.project.clusters || []).some((c) => c.id === state.sel)) state.sel = null;
  await world.sync(state.project);
  world.objects.setHighlight(present() ? null : state.sel);
  orbitBtn.classList.toggle('on', state.project.view.orbit);
  orbitBtn.hidden = state.project.cues.length > 0;
  if (state.cue && !selectedCue()) state.cue = null;
  if (state.ev && !selectedEvent()) state.ev = null;
  $('#proj-name').textContent = state.project.name;
  applyUi(); layout(); refreshPanel(); reportErrors();
  if (songOpen && !overlay.contains(document.activeElement)) openSong();
});

// ---------- boot ----------
(async function boot() {
  let id = null;
  try {
    const list = await projects.listProjects(), cur = await projects.currentId();
    id = list.some((e) => e.id === cur) ? cur : list.length ? list[0].id : null;
  } catch (e) { console.warn(e); }
  if (id) await openProject(id);
  if (!state.project) await newProjectFrom(true);
  window.__app = { world, state, audio, ctx }; // for tests
  applyUi(); layout();
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
