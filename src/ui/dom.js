// Small UI kit. Rows look like After Effects' Effect Controls: label on the left, control on the
// right, blue "scrubby" numbers you can drag sideways (or tap to type).
import { live, settle, commit } from '../core/state.js';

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
  return el('section', { class: 'sec' }, title ? el('h4', {}, title) : null, ...kids);
}
export function button(label, onclick, cls = '') { return el('button', { class: 'btn ' + cls, onclick }, label); }

const decimals = (step) => (String(step).split('.')[1] || '').length;

// Number with a slider. Dragging the blue number works like After Effects.
export function slider(label, get, set, { min = 0, max = 1, step = 0.01, unit = '' } = {}) {
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const fmt = (v) => Number(v).toFixed(decimals(step)) + unit;
  const range = el('input', { type: 'range', min, max, step, value: get() });
  const num = el('span', { class: 'scrub', title: 'Drag sideways, or tap to type' }, fmt(get()));
  const apply = (v) => { v = clamp(v); live(() => set(v)); range.value = v; num.textContent = fmt(v); };
  range.addEventListener('input', () => apply(parseFloat(range.value)));
  range.addEventListener('change', settle);
  let drag = null;
  num.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, v: get(), moved: false }; num.setPointerCapture(e.pointerId); });
  num.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.moved) apply(drag.v + (dx / 180) * (max - min) * (e.shiftKey ? 0.1 : 1));
  });
  num.addEventListener('pointerup', () => {
    if (drag && !drag.moved) {
      const inp = el('input', { type: 'number', value: get(), step, class: 'num-edit' });
      num.replaceWith(inp); inp.focus(); inp.select();
      const done = () => { const v = parseFloat(inp.value); if (!isNaN(v)) { apply(v); settle(); } inp.replaceWith(num); };
      inp.addEventListener('blur', done); inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
    } else settle();
    drag = null;
  });
  return row(label, range, num);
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
  return row(label, inp);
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
  const S = 64, c = el('canvas', { width: S * 2, height: S * 2, class: 'dial', style: { width: S + 'px', height: S + 'px' } });
  const num = el('span', { class: 'scrub' });
  const draw = () => {
    const g = c.getContext('2d'), a = (get() * Math.PI) / 180;
    g.clearRect(0, 0, S * 2, S * 2);
    g.lineWidth = 4; g.strokeStyle = '#3a3a3a'; g.beginPath(); g.arc(S, S, S - 8, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#2d8ceb'; g.lineWidth = 6; g.beginPath(); g.moveTo(S, S); g.lineTo(S + Math.sin(a) * (S - 14), S - Math.cos(a) * (S - 14)); g.stroke();
    g.fillStyle = '#2d8ceb'; g.beginPath(); g.arc(S, S, 6, 0, Math.PI * 2); g.fill();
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
  return row(label, c, num);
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
  const head = el('h4', { class: 'fold-head' }, el('i', {}, '▸'), title, note ? el('small', {}, note) : null);
  const sec = el('section', { class: 'sec fold' + (open ? ' open' : '') }, head, body);
  head.addEventListener('click', () => { const o = !sec.classList.contains('open'); sec.classList.toggle('open', o); folds[key] = o; saveFolds(); });
  return sec;
}

// Advanced settings inside a section, hidden behind "More".
export function more(key, ...kids) {
  const items = kids.flat().filter(Boolean); if (!items.length) return null;
  const open = isOpen('more:' + key, false);
  const body = el('div', { class: 'more-body' }, ...items);
  const btn = el('button', { class: 'more-btn' }, open ? 'Less ▴' : 'More ▾');
  const wrap = el('div', { class: 'more' + (open ? ' open' : '') }, btn, body);
  btn.addEventListener('click', () => { const o = !wrap.classList.contains('open'); wrap.classList.toggle('open', o); btn.textContent = o ? 'Less ▴' : 'More ▾'; folds['more:' + key] = o; saveFolds(); });
  return wrap;
}

// One choice out of many, as wrapping chips (for lists too long for a segmented control).
export function choice(label, options, get, set) {
  const wrap = el('div', { class: 'chips' }, ...options.map(([val, text]) =>
    el('button', { class: 'chip2' + (get() === val ? ' on' : ''), onclick: () => commit(() => set(val)) }, text)));
  return label ? el('div', { class: 'crow' }, el('label', {}, label), wrap) : wrap;
}

export const setFold = (key, open) => { folds[key] = open; saveFolds(); };

// One card in an object's effects stack: folds like a section, with on/off (◉) and remove (✕).
export function fxCard(key, title, note, on, setOn, remove, ...kids) {
  const open = isOpen(key, true);
  const body = el('div', { class: 'fold-body' }, ...kids);
  const head = el('h4', { class: 'fold-head' }, el('i', {}, '▸'), title, note ? el('small', {}, note) : el('small', {}),
    el('button', { class: 'fx-on' + (on ? ' on' : ''), title: on ? 'Turn off (keeps the settings)' : 'Turn on', onclick: (e) => { e.stopPropagation(); commit(() => setOn(!on)); } }, on ? '◉' : '○'),
    el('button', { class: 'fx-x', title: 'Remove effect', onclick: (e) => { e.stopPropagation(); commit(remove); } }, '✕'));
  const sec = el('section', { class: 'sec fold fx' + (open ? ' open' : '') + (on ? '' : ' off') }, head, body);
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
