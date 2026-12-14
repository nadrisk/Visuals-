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
import { PANELS, objectList, exportPanel, fmtTime, fmtDur, picking, togglePick, endPick } from './ui/panels.js';
import { mountTimeline } from './ui/timeline.js';
import { el, button, setFold } from './ui/dom.js';
import { icon, hydrateIcons } from './ui/icons.js';
import { estimate, renderVideo, renderStill } from './export/exporter.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#render-canvas'), panelEl = $('#panel'), overlay = $('#overlay'), outlinerEl = $('#outliner'), tlWrap = $('#timeline-wrap');
const world = new World(canvas);
let exporting = false, playing = false, playStart = 0, playFrom = 0;
const ticks = new Set();
hydrateIcons();

const ctx = {
  world, ui: { freeTurn: false },
  desk: () => !isPhone(),
  select(id) {
    if (ctx.ui.spotMode && ctx.ui.spotMode.id !== id) ctx.ui.spotMode = null;
    state.sel = id; world.objects.setHighlight(id);
    if (id && state.tab !== 'scene') { state.tab = 'scene'; showTab(); } else refreshPanel();
  },
  setTime: (t) => setTime(t),
  refresh: () => refreshPanel(),
  showTab: (tab) => { state.tab = tab; showTab(); },
  openSong: () => { state.tab = 'song'; showTab(); },
  onTick: (fn) => ticks.add(fn),
  openOverlay, closeOverlay, toast,
  async add(o) {
    commit((p) => { p.objects.push(o); });
    state.sel = o.id;
    await world.sync(state.project);
    quiet((p) => separate(p, world.objects, o.id)); // real size is known once built
    world.objects.setHighlight(o.id); state.tab = 'scene'; showTab(); reportErrors();
  },
  // Several new objects at once (a collection of models): in a row to the right of the scene.
  async addMany(list) {
    if (list.length === 1) return ctx.add(list[0]);
    let right = -Infinity; for (const o of state.project.objects) if (!o.hidden) right = Math.max(right, o.x + world.objects.footprint(o).r);
    const x0 = Number.isFinite(right) ? right + 1 : -(list.length - 1) * 0.6;
    list.forEach((o, i) => { o.x = Math.round((x0 + i * 1.2) * 100) / 100; });
    commit((p) => { p.objects.push(...list); });
    state.sel = list[0].id;
    await world.sync(state.project);
    quiet((p) => { for (const o of list) separate(p, world.objects, o.id); });
    world.objects.setHighlight(list[0].id); state.tab = 'scene'; showTab(); reportErrors();
    toast(`Added ${list.length} models`);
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
    if (id && state.tab !== 'motion' && state.tab !== 'song') { state.tab = 'motion'; showTab(); } else refreshPanel();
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
  autoCues(style) {
    const p = state.project;
    style = style || p.cam.auto || 'flow';
    // replacing earlier automatic cues needs no question; your own cues do
    if (p.cues.some((c) => !c.auto) && !confirm('Replace your cues with an automatic camera? (Undo brings them back.)')) return;
    const cues = autoCues(p, p.song && audio.curves ? audio.curves : null, FR, { style, seed: Math.floor(Math.random() * 1e9) });
    commit((q) => { q.cues = cues; q.cam.auto = style; });
    toast(`${cues.length} camera cues${p.song && audio.curves ? ' from the song' : ''}. Press Another take for a different one.`);
    setTime(0); ctx.selectCue(cues[0] && cues[0].id);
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
    if (id && state.tab !== 'song') { state.tab = 'song'; showTab(); } else refreshPanel();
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
// Old tab names (saved state, tests) map onto the five new tabs; Export opens as a sheet.
const TAB_ALIAS = { objects: 'scene', look: 'style', camera: 'motion' };
const TABS = ['scene', 'style', 'light', 'motion', 'song'];
function refreshPanel() {
  if (state.tab === 'export') { state.tab = 'scene'; openExport(); }
  state.tab = TAB_ALIAS[state.tab] || (TABS.includes(state.tab) ? state.tab : 'scene');
  const y = panelEl.scrollTop;
  ticks.clear(); ticks.add(timeline.draw);
  if (!isPhone()) outlinerEl.replaceChildren(el('div', { class: 'listhead' }, el('h2', {}, 'Scene')), ...objectList(ctx));
  panelEl.replaceChildren(...PANELS[state.tab](ctx).filter(Boolean));
  pairTiles(panelEl);
  jumpBar();
  // phone: the timeline lives at the top of the Song tab
  if (isPhone() && state.tab === 'song') panelEl.querySelector('.jump') ? panelEl.querySelector('.jump').after(tlWrap) : panelEl.prepend(tlWrap);
  else if (tlWrap.parentNode !== app) app.insertBefore(tlWrap, $('#side'));
  $('#btn-song').classList.toggle('on', state.tab === 'song');
  panelEl.scrollTop = y;
}
// Half-width tiles come in pairs; one left on its own stretches across the row.
function pairTiles(root) {
  const half = (n) => n && (n.classList.contains('vt') || n.classList.contains('tt') || n.classList.contains('dt'));
  for (const g of [root, ...root.querySelectorAll('.sec, .fold-body, .more-body, .embody')]) {
    let run = [];
    const flush = () => { if (run.length % 2) run[run.length - 1].classList.add('solo'); run = []; };
    for (const n of g.children) { if (half(n)) run.push(n); else if (n.offsetParent !== null || !n.matches('.more')) flush(); }
    flush();
  }
}
// Quick links to the sections of a long tab, plus "collapse all".
function jumpBar() {
  const targets = [...panelEl.children].filter((n) => (n.dataset.title && !n.classList.contains('fx')) || n.classList.contains('fxlabel'));
  if (targets.length < 4) return;
  const go = (n) => {
    if (n.classList.contains('fold') && !n.classList.contains('open')) { n.classList.add('open'); setFold(n.dataset.fold, true); pairTiles(n); }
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
  if (state.tab === 'export') { openExport(); return; }
  state.tab = TAB_ALIAS[state.tab] || state.tab;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  if (isPhone() && ui.sheet === 'low') { ui.sheet = 'half'; saveUi(); applyUi(); }
  panelEl.scrollTop = 0; refreshPanel();
}
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; showTab(); }));
// a fold opened by hand may hold an odd number of half tiles
panelEl.addEventListener('click', (e) => { const f = e.target.closest('.fold-head, .more-btn'); if (f) pairTiles(f.parentNode); });

// ---------- layout: fit the video frame in the stage area ----------
// ---------- UI layout prefs (this device): panel width, timeline height / folded, phone sheet ----------
const app = $('#app');
let ui = {};
try { ui = JSON.parse(localStorage.getItem('nv-ui') || '{}'); } catch { ui = {}; }
const saveUi = () => { try { localStorage.setItem('nv-ui', JSON.stringify(ui)); } catch { /* private mode */ } };
const isPhone = () => window.innerWidth < 900;
// Phone sheet: low (just the play bar), half, or full. Its height is a CSS variable.
const sheetHeights = () => {
  const H = window.innerHeight, top = 64 + (parseFloat(getComputedStyle(app).getPropertyValue('--safe-t')) || 0);
  return { low: 150, half: Math.round(H * 0.47), full: Math.round(H - top - 116) };
};
function applyUi() {
  const p = state.project, empty = !p || (!p.song && !p.cues.length && !p.lightEvents.length);
  if (ui.sideW) app.style.setProperty('--side-w', ui.sideW + 'px');
  if (ui.tlH) app.style.setProperty('--tl-h', ui.tlH + 'px');
  app.classList.toggle('tl-min', ui.tl === 'min' || (ui.tl !== 'open' && empty));
  if (!['low', 'half', 'full'].includes(ui.sheet)) ui.sheet = 'half';
  if (isPhone() && !app.classList.contains('dragging')) app.style.setProperty('--sheet-h', sheetHeights()[ui.sheet] + 'px');
  app.classList.toggle('sheet-low', isPhone() && ui.sheet === 'low');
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
grip($('#side-grip'), (e) => { ui.sideW = Math.round(Math.max(320, Math.min(Math.min(640, window.innerWidth - 620), window.innerWidth - 10 - e.clientX))); });
grip($('#tl-grip'), (e) => { ui.tlH = Math.round(Math.max(70, Math.min(Math.min(440, window.innerHeight * 0.5), window.innerHeight - 10 - e.clientY))); ui.tl = 'open'; });
// phone: drag the top of the sheet (grip or play bar) to resize it; it snaps to low / half / full.
// A tap on the grip steps between half and full.
{
  let d = null;
  const start = (e) => {
    if (!isPhone() || e.button > 0) return;
    if (e.target.closest('#transport') && e.target.closest('button, #mini')) return;
    d = { y: e.clientY, h: $('#side').getBoundingClientRect().height, moved: false, id: e.pointerId, node: e.currentTarget, t: performance.now() };
    try { d.node.setPointerCapture(e.pointerId); } catch { /* gone */ }
  };
  const move = (e) => {
    if (!d) return; const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    if (!d.moved) { d.moved = true; app.classList.add('dragging'); }
    const S = sheetHeights();
    app.style.setProperty('--sheet-h', Math.max(S.low - 20, Math.min(S.full + 20, d.h - dy)) + 'px');
  };
  const end = (e) => {
    if (!d) return;
    const S = sheetHeights();
    if (!d.moved) { if (d.node.id === 'sheet-grip') ui.sheet = ui.sheet === 'full' ? 'half' : ui.sheet === 'half' ? 'full' : 'half'; }
    else {
      const h = d.h - (e.clientY - d.y), v = (e.clientY - d.y) / Math.max(1, performance.now() - d.t);
      const order = ['low', 'half', 'full'];
      let best = order.reduce((a, k) => (Math.abs(S[k] - h) < Math.abs(S[a] - h) ? k : a), 'half');
      if (Math.abs(v) > 0.6) { const i = order.indexOf(ui.sheet) + (v < 0 ? 1 : -1); best = order[Math.max(0, Math.min(2, i))]; }
      ui.sheet = best;
    }
    app.classList.remove('dragging'); d = null; saveUi(); applyUi(); layout();
  };
  for (const n of [$('#sheet-grip'), $('#transport')]) {
    n.addEventListener('pointerdown', start); n.addEventListener('pointermove', move);
    n.addEventListener('pointerup', end); n.addEventListener('pointercancel', end);
  }
}
function layout() {
  const wrap = $('#stage-wrap'), vp = $('#viewport'), a = ASPECTS[state.project ? state.project.aspect : '16:9'];
  const cs = getComputedStyle(wrap), pres = app.classList.contains('present');
  const W = wrap.clientWidth - (pres ? 0 : parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight));
  const H = wrap.clientHeight - (pres ? 0 : parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom));
  let w = W, h = W / a; if (h > H) { h = H; w = H * a; }
  w = Math.max(40, w); h = Math.max(40, h);
  vp.style.width = Math.floor(w) + 'px'; vp.style.height = Math.floor(h) + 'px';
  vp.classList.toggle('tiny', w < 200 || h < 200); // no room for the chips
  if (!exporting) world.stage.engine.resize(); // an export holds its own exact size
}
new ResizeObserver(() => layout()).observe($('#stage-wrap'));
window.addEventListener('resize', () => { applyUi(); layout(); refreshPanel(); });

// ---------- transport ----------
const timeline = mountTimeline($('#timeline'), ctx);
const playBtn = $('#btn-play'), timeCur = $('#time-cur'), timeTot = $('#time-tot'), mini = $('#mini');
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
  playBtn.replaceChildren(icon(playing ? 'pause' : 'play', 18)); playBtn.title = playing ? 'Pause (Space)' : 'Play (Space)';
  $('#pr-play').replaceChildren(icon(playing ? 'pause' : 'play', 22));
}
playBtn.addEventListener('click', () => (playing ? stopPlay() : startPlay()));
$('#btn-start').addEventListener('click', () => setTime(0));
$('#btn-addcue').addEventListener('click', () => ctx.addCue());
$('#btn-prevcue').addEventListener('click', () => ctx.stepCue(-1));
$('#btn-nextcue').addEventListener('click', () => ctx.stepCue(1));
// phone: the thin scrub line in the play bar, with a tick per cue
{
  let on = false;
  const seek = (e) => { const r = mini.getBoundingClientRect(); setTime(((e.clientX - r.left) / Math.max(1, r.width)) * duration(state.project)); };
  mini.addEventListener('pointerdown', (e) => { on = true; mini.setPointerCapture(e.pointerId); seek(e); });
  mini.addEventListener('pointermove', (e) => on && seek(e));
  mini.addEventListener('pointerup', () => { on = false; });
}
function miniCues() {
  const D = duration(state.project);
  mini.querySelector('.cues').replaceChildren(...state.project.cues.map((c) => el('i', { style: { left: (c.t / D) * 100 + '%' } })));
}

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
    ['1 – 5', 'Scene · Style · Light · Motion · Song'], ['E', 'Export'], ['?', 'This list']];
  openOverlay(el('div', { class: 'box' }, el('h3', {}, 'Keyboard shortcuts'),
    el('div', { class: 'keys' }, ...K.flatMap(([k, t]) => [el('kbd', {}, k), el('span', {}, t)])),
    el('h4', {}, 'Controls'),
    el('p', { class: 'hint' }, 'Drag a number tile sideways to change it (hold Shift for fine steps), or click the number to type. Double-click a tile to reset it. Drag the edge of the panel or the top of the timeline to resize them.'),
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
    const sc = world.stage.scene, sm = ctx.ui.spotMode;
    if (sm) { // dropping spots onto the selected object
      const hit = sc.pick(sc.pointerX, sc.pointerY, (m) => m.metadata && m.metadata.objId === sm.id);
      const o = state.project.objects.find((x) => x.id === sm.id);
      if (hit && hit.hit && o) {
        const q = world.objects.localPoint(hit);
        if (q) {
          if ((o.spots || []).length >= 6) toast('Up to 6 spots per object');
          else commit(() => { o.spots = o.spots || []; o.spots.push({ p: q, r: 0.25, zone: sm.zone, det: sm.det }); });
        }
      }
      down = null; return;
    }
    const pick = sc.pick(sc.pointerX, sc.pointerY, (m) => m.metadata && m.metadata.objId);
    const id = pick && pick.hit ? pick.pickedMesh.metadata.objId : null;
    if (picking()) { if (id) togglePick(ctx, id); } else ctx.select(id);
  } else if (down && down.cue) { settle(); refreshPanel(); }
  down = null;
});

// ---------- keyboard (Mac) ----------
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (present()) exitPresent(); else if (!overlay.hidden && !exporting) closeOverlay(); else if (ctx.ui.spotMode) { ctx.ui.spotMode = null; refreshPanel(); } else if (picking()) endPick(ctx); return; }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) || !overlay.hidden) return;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'f') { e.preventDefault(); present() ? exitPresent() : enterPresent(); return; }
    if (k === 't') { $('#btn-tl').click(); return; }
    if (e.key === '?') { showKeys(); return; }
    if ('12345'.includes(e.key) && e.key.length === 1) { state.tab = TABS[+e.key - 1]; showTab(); return; }
    if (k === 'e') { openExport(); return; }
  }
  if (e.code === 'Space') { e.preventDefault(); playing ? stopPlay() : startPlay(); }
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); ctx.duplicate(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if ((state.tab === 'motion' || state.tab === 'song') && state.cue && !(state.tab === 'song' && state.ev)) { e.preventDefault(); ctx.deleteCue(); }
    else if (state.tab === 'song' && state.ev) { e.preventDefault(); ctx.deleteEvent(); }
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
function openOverlay(node, sheet = false) { exportOpen = false; overlay.replaceChildren(node); overlay.classList.toggle('sheet-mode', sheet); overlay.hidden = false; }
function closeOverlay() { overlay.hidden = true; overlay.replaceChildren(); exportOpen = false; }
// The Export sheet stays open while you edit it, so it redraws after each change.
let exportOpen = false;
function openExport() {
  const sh = el('div', { class: 'sheet export-sheet' }, el('div', { class: 'sheethead' }, el('h3', {}, 'Export'), el('button', { class: 'btn icon', title: 'Close', onclick: closeOverlay }, icon('x', 16))), ...exportPanel(ctx).filter(Boolean));
  openOverlay(sh, true); pairTiles(sh); exportOpen = true;
}
$('#btn-song').addEventListener('click', () => { state.tab = 'song'; showTab(); });
$('#btn-export').addEventListener('click', () => openExport());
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
  const D = duration(state.project);
  timeCur.textContent = fmtTime(state.t); timeTot.textContent = '/ ' + fmtTime(D);
  if (present()) $('#pr-time').textContent = `${fmtTime(state.t)} / ${fmtTime(D)}`;
  { const f = Math.min(1, state.t / D) * 100 + '%'; mini.children[1].style.width = f; mini.lastElementChild.style.left = f; }
  timeline.draw();
  if (now - lastUi > 120) {
    lastUi = now; for (const fn of ticks) if (fn !== timeline.draw) fn();
    // the Light tab edits the rhythm of the cue under the playhead: follow it
    const active = sortedCues(state.project).filter((c) => c.t <= state.t + 1e-3).pop();
    const id = active ? active.id : '';
    if (id !== activeCue) { activeCue = id; if (['light', 'scene', 'motion', 'style'].includes(state.tab) && !panelEl.contains(document.activeElement)) refreshPanel(); }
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
  if (exportOpen && !(overlay.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]), select, textarea'))) openExport();
  miniCues();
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
