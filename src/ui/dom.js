// Small UI kit, Bento style: every setting is a rounded tile in a two-column grid. Numbers are
// big value tiles you drag sideways; choices and lists are wide tiles.
import { live, settle, commit } from '../core/state.js';
import { icon } from './icons.js';

// Section icons, by fold key (or section title).
const SEC_ICON = { place: 'place', text: 'text', extrude: 'layers', bloom: 'sparkle', surface: 'surface', detail: 'detail', arrange: 'shapes',
  cluster: 'cluster', cljoin: 'plus', clpieces: 'shapes', pattern: 'pattern', split: 'split', spots: 'pin', palette: 'look', cmotion: 'wave', bg: 'color', floor: 'layers', air: 'wave', grade: 'sliders',
  autocam: 'fx', key: 'light', rhythm: 'zap', events: 'bulb', hits: 'music', cues: 'cue', move: 'orbit', camera: 'camera', fx: 'glitch', output: 'film',
  lfos: 'lfo', Music: 'music', Mood: 'look', Setups: 'bulb', Emitters: 'light', Shot: 'camera', Preset: 'film', Tempo: 'music' };
const secIcon = (k) => { const n = SEC_ICON[k] || SEC_ICON[String(k).split('-')[0]]; return n ? el('b', { class: 'sic' }, icon(n, 14)) : null; };

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}

export const row = (label, ...ctl) => el('div', { class: 'row' }, el('label', {}, label), el('div', { class: 'ctl' }, ...ctl));
export const hint = (text) => el('p', { class: 'hint' }, text);
export function section(title, ...kids) {
  return el('section', { class: 'sec', 'data-title': title || null }, title ? el('h4', {}, secIcon(title), title) : null, ...kids);
}
export function button(label, onclick, cls = '') { return el('button', { class: 'btn ' + cls, onclick }, label); }

const decimals = (step) => (String(step).split('.')[1] || '').length;

// A value tile (Bento): label on top, a big number, and a level that fills left to right.
// Drag sideways anywhere on the tile to change it (Shift = fine), tap the number to type,
// double-tap / double-click the tile to reset. Dragging up or down still scrolls the panel.
export function slider(label, get, set, { min = 0, max = 1, step = 0.01, unit = '', def = null } = {}) {
  if (def == null && min < 0 && max > 0) def = 0; // two-way values reset to the middle
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const fmt = (v) => Number(v).toFixed(decimals(step)) + unit;
  const num = el('span', { class: 'scrub', title: 'Tap to type' }, fmt(get()));
  const lvl = el('i', { class: 'lvl' });
  const p0 = min < 0 && max > 0 ? -min / (max - min) : 0;
  const fill = (v) => {
    const p = Math.max(0, Math.min(1, (v - min) / (max - min || 1)));
    lvl.style.left = Math.min(p, p0) * 100 + '%'; lvl.style.width = Math.abs(p - p0) * 100 + '%';
    lvl.classList.toggle('neg', p < p0);
  };
  const apply = (v) => { v = clamp(v); live(() => set(v)); num.textContent = fmt(v); fill(v); };
  fill(get());
  const t = el('div', { class: 'row vt', title: 'Drag sideways to change' + (def != null ? ' · double-tap to reset' : '') }, lvl, el('label', {}, label), el('div', { class: 'ctl' }, num));
  const typeIn = () => {
    const inp = el('input', { type: 'number', value: Number(get().toFixed(decimals(step))), step, class: 'num-edit', inputmode: 'decimal' });
    num.replaceWith(inp); inp.focus(); inp.select();
    const done = () => { const v = parseFloat(inp.value); if (!isNaN(v)) { apply(v); settle(); } inp.replaceWith(num); };
    inp.addEventListener('blur', done); inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
  };
  const reset = () => { if (def == null) return; apply(def); settle(); };
  let d = null, lastTap = 0;
  t.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('.keybtn, input')) return;
    d = { x: e.clientX, y: e.clientY, v: get(), w: Math.max(220, t.clientWidth * 1.5), moved: false, id: e.pointerId };
  });
  t.addEventListener('pointermove', (e) => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy)) { d.moved = true; d.x = e.clientX; try { t.setPointerCapture(d.id); } catch { /* gone */ } t.classList.add('drag'); return; }
      if (Math.abs(dy) > 8) d = null;
      return;
    }
    apply(d.v + (dx / d.w) * (max - min) * (e.shiftKey ? 0.1 : 1));
  });
  t.addEventListener('pointerup', (e) => {
    if (!d) return;
    if (d.moved) { settle(); t.classList.remove('drag'); }
    else if (e.target.closest('.scrub')) typeIn();
    else if (e.pointerType === 'touch') { const n = performance.now(); if (n - lastTap < 320) reset(); lastTap = n; }
    d = null;
  });
  t.addEventListener('pointercancel', () => { if (d && d.moved) settle(); t.classList.remove('drag'); d = null; });
  t.addEventListener('dblclick', (e) => { if (!e.target.closest('.scrub, input, .keybtn')) reset(); });
  return t;
}

export function seg(label, options, get, set) {
  const wrap = el('div', { class: 'seg' });
  for (const [val, text] of options) {
    wrap.append(el('button', { class: get() === val ? 'on' : '', onclick: () => commit(() => set(val)) }, text));
  }
  return label ? row(label, wrap) : wrap;
}

export function tiles(options, get, set) {
  return el('div', { class: 'tiles' }, ...options.map(([key, o]) =>
    el('button', { class: 'tile' + (get() === key ? ' on' : ''), onclick: () => commit(() => set(key)) },
      el('i', { style: { background: o.swatch } }), el('span', {}, o.label))));
}

export function color(label, get, set) {
  const inp = el('input', { type: 'color', value: get() });
  inp.addEventListener('input', () => live(() => set(inp.value)));
  inp.addEventListener('change', settle);
  return row(label, inp);
}

export function toggle(label, get, set) {
  const inp = el('input', { type: 'checkbox', class: 'switch', checked: !!get() });
  inp.addEventListener('change', () => commit(() => set(inp.checked)));
  return el('label', { class: 'row tt' + (get() ? ' on' : '') }, el('span', { class: 'tlab' }, label), el('div', { class: 'ctl' }, inp));
}

// Options whose text reads "Group · item" are grouped under their group when group is on.
export function select(label, options, get, set, { group = false } = {}) {
  const opt = ([v, t]) => el('option', { value: v, selected: v === get() }, group && t.includes(' · ') ? t.split(' · ').slice(1).join(' · ') : t);
  let kids = options.map(opt);
  if (group) {
    const groups = new Map();
    for (const o of options) { const g = o[1].includes(' · ') ? o[1].split(' · ')[0] : ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(o); }
    kids = [...groups].map(([g, list]) => (g ? el('optgroup', { label: g }, ...list.map(opt)) : list.map(opt)));
  }
  const s = el('select', {}, ...kids.flat());
  s.addEventListener('change', () => commit(() => set(s.value)));
  return row(label, s);
}

export function textInput(label, get, set, { multiline = false } = {}) {
  const inp = el(multiline ? 'textarea' : 'input', { value: get(), rows: multiline ? 2 : null });
  if (multiline) inp.value = get();
  inp.addEventListener('change', () => commit(() => set(inp.value)));
  return row(label, inp);
}

// Turn dial: drag around the circle. Snaps to 15° unless "free" is on.
export function dial(label, get, set, { snap = () => true } = {}) {
  const S = 52, c = el('canvas', { width: S * 2, height: S * 2, class: 'dial', style: { width: S + 'px', height: S + 'px' } });
  const num = el('span', { class: 'scrub' });
  const draw = () => {
    const g = c.getContext('2d'), a = (get() * Math.PI) / 180;
    g.clearRect(0, 0, S * 2, S * 2);
    g.lineWidth = 4; g.strokeStyle = '#2e2e38'; g.beginPath(); g.arc(S, S, S - 6, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ff6a8a'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(S + Math.sin(a) * 10, S - Math.cos(a) * 10); g.lineTo(S + Math.sin(a) * (S - 14), S - Math.cos(a) * (S - 14)); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(S, S, 7, 0, Math.PI * 2); g.fill();
    num.textContent = Math.round(get()) + '°';
  };
  const at = (e) => {
    const r = c.getBoundingClientRect();
    let deg = (Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) * 180) / Math.PI;
    if (snap()) deg = Math.round(deg / 15) * 15;
    live(() => set(deg)); draw();
  };
  let on = false;
  c.addEventListener('pointerdown', (e) => { on = true; c.setPointerCapture(e.pointerId); at(e); });
  c.addEventListener('pointermove', (e) => on && at(e));
  c.addEventListener('pointerup', () => { on = false; settle(); });
  draw();
  return el('div', { class: 'row dt' }, el('label', {}, label), el('div', { class: 'ctl' }, num, c));
}

export function fileButton(label, accept, multiple, onfiles, cls = '') {
  const inp = el('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  inp.addEventListener('change', () => { if (inp.files.length) onfiles([...inp.files]); inp.value = ''; });
  return el('label', { class: 'btn ' + cls }, label, inp);
}

// ---- streamlining: folding sections, "More" toggles and chip choices ----
// Open / closed state is remembered per key (on this device).
let folds = {};
try { folds = JSON.parse(localStorage.getItem('nv-folds') || '{}'); } catch { folds = {}; }
const saveFolds = () => { try { localStorage.setItem('nv-folds', JSON.stringify(folds)); } catch { /* private mode */ } };
const isOpen = (key, def) => (key in folds ? folds[key] : def);

// A section whose body folds away. note = short text shown after the title (e.g. the current choice).
export function fold(key, title, def, note, ...kids) {
  const open = isOpen(key, def);
  const body = el('div', { class: 'fold-body' }, ...kids);
  const head = el('h4', { class: 'fold-head' }, secIcon(key), title, note ? el('small', {}, note) : el('small', {}), el('i', { class: 'chev' }, icon('chev', 14)));
  const sec = el('section', { class: 'sec fold' + (open ? ' open' : ''), 'data-fold': key, 'data-title': title }, head, body);
  head.addEventListener('click', () => { const o = !sec.classList.contains('open'); sec.classList.toggle('open', o); folds[key] = o; saveFolds(); });
  return sec;
}

// Advanced settings inside a section, hidden behind "More".
export function more(key, ...kids) {
  const items = kids.flat().filter(Boolean); if (!items.length) return null;
  const open = isOpen('more:' + key, false);
  const body = el('div', { class: 'more-body' }, ...items);
  const txt = el('span', {}, open ? 'Less' : 'More');
  const btn = el('button', { class: 'more-btn' }, txt, icon('down', 13));
  const wrap = el('div', { class: 'more' + (open ? ' open' : '') }, btn, body);
  btn.addEventListener('click', () => { const o = !wrap.classList.contains('open'); wrap.classList.toggle('open', o); txt.textContent = o ? 'Less' : 'More'; folds['more:' + key] = o; saveFolds(); });
  return wrap;
}

// One choice out of many, as wrapping chips (for lists too long for a segmented control).
export function choice(label, options, get, set) {
  const wrap = el('div', { class: 'chips' }, ...options.map(([val, text]) =>
    el('button', { class: 'chip2' + (get() === val ? ' on' : ''), onclick: () => commit(() => set(val)) }, text)));
  return label ? el('div', { class: 'crow' }, el('label', {}, label), wrap) : wrap;
}

export const setFold = (key, open) => { folds[key] = open; saveFolds(); };
export const foldOpen = isOpen;

// One card in an object's effects stack: folds like a section, with on/off (◉) and remove (✕).
export function fxCard(key, title, note, on, setOn, remove, ...kids) {
  const open = isOpen(key, true);
  const body = el('div', { class: 'fold-body' }, ...kids);
  const head = el('h4', { class: 'fold-head' }, el('b', { class: 'sic' }, icon('fx', 14)), title, note ? el('small', {}, note) : el('small', {}),
    el('button', { class: 'fx-on' + (on ? ' on' : ''), title: on ? 'Turn off (keeps the settings)' : 'Turn on', onclick: (e) => { e.stopPropagation(); commit(() => setOn(!on)); } }, icon('power', 14)),
    el('button', { class: 'fx-x', title: 'Remove effect', onclick: (e) => { e.stopPropagation(); commit(remove); } }, icon('x', 14)),
    el('i', { class: 'chev' }, icon('chev', 14)));
  const sec = el('section', { class: 'sec fold fx' + (open ? ' open' : '') + (on ? ' live' : ' off'), 'data-fold': key, 'data-title': title }, head, body);
  head.addEventListener('click', () => { const o = !sec.classList.contains('open'); sec.classList.toggle('open', o); folds[key] = o; saveFolds(); });
  return sec;
}

// After Effects-style stopwatch: a small ◆ beside a control. Filled = keyed at this cue.
export function keyButton(rowEl, state, onclick) {
  const b = el('button', { class: 'keybtn' + (state === 'here' ? ' here' : state === 'other' ? ' other' : ''), title: state === 'here' ? 'Remove the key at this cue' : 'Key this value at the current cue', onclick }, state === 'here' ? '◆' : '◇');
  rowEl.querySelector('.ctl').append(b);
  if (state) rowEl.classList.add('animated');
  return rowEl;
}
