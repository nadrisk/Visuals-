// Small UI kit: every control writes into a plain-JSON holder and calls live()/commit().
import { modSourceList } from '../core/audio.js';
import { live, commit } from '../core/state.js';

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

const fmt = (v, s) => {
  const d = s.step >= 1 ? 0 : s.step >= 0.1 ? 1 : 2;
  return Number(v).toFixed(d) + (s.unit === '°' ? '°' : '');
};

export function row(label, ...ctl) { return el('div', { class: 'row' }, el('label', {}, label), el('div', { class: 'ctl' }, ...ctl)); }

// Slider bound to holder[key] with schema guardrails; optional audio connection button.
export function slider(holder, key, schema, opts = {}) {
  const s = schema[key];
  const val = holder[key] ?? s.def;
  const out = el('span', { class: 'val' }, fmt(val, s));
  const input = el('input', { type: 'range', min: s.min, max: s.max, step: s.step, value: val });
  input.addEventListener('input', () => { holder[key] = parseFloat(input.value); out.textContent = fmt(holder[key], s); opts.onInput && opts.onInput(); live(); });
  input.addEventListener('change', () => { commit(); opts.onChange && opts.onChange(); });
  const wrap = el('div', {});
  const label = s.label + (s.unit && s.unit !== '°' ? ` (${s.unit})` : '');
  const r = row(label, input, out);
  wrap.append(r);
  if (s.mod && !opts.noMod) {
    holder.mods = holder.mods || {};
    const btn = el('button', { class: 'mod-btn', title: 'Connect to audio / LFO' }, '∿');
    const has = () => holder.mods[key] && holder.mods[key].src !== 'none';
    btn.classList.toggle('on', !!has());
    let open = false, modRow = null;
    btn.addEventListener('click', () => {
      open = !open;
      if (open) { modRow = modEditor(holder, key, () => btn.classList.toggle('on', !!has())); wrap.append(modRow); }
      else if (modRow) { modRow.remove(); modRow = null; }
    });
    r.querySelector('.ctl').append(btn);
  }
  return wrap;
}

function modEditor(holder, key, refresh) {
  const m = holder.mods[key] || { src: 'none', amt: 0.3 };
  const sel = el('select', {}, ...modSourceList().map(([v, l]) => el('option', { value: v, selected: v === m.src }, l)));
  const amt = el('input', { type: 'range', min: -1, max: 1, step: 0.01, value: m.amt });
  const amtVal = el('span', { class: 'val' }, (m.amt * 100).toFixed(0) + '%');
  const save = (c) => {
    const src = sel.value, a = parseFloat(amt.value);
    if (src === 'none') delete holder.mods[key]; else holder.mods[key] = { src, amt: a };
    amtVal.textContent = (a * 100).toFixed(0) + '%'; refresh(); c ? commit() : live();
  };
  sel.addEventListener('change', () => save(true));
  amt.addEventListener('input', () => save(false));
  amt.addEventListener('change', () => save(true));
  return el('div', { class: 'mod-row' }, row('Driven by', sel), row('Amount', amt, amtVal),
    el('div', { class: 'hint' }, 'Negative amount pushes the value down instead of up.'));
}

export function select(label, value, options, onChange) {
  const s = el('select', {}, ...options.map(([v, l]) => el('option', { value: v, selected: String(v) === String(value) }, l)));
  s.addEventListener('change', () => onChange(s.value));
  return label ? row(label, s) : s;
}

export function seg(label, value, options, onChange) {
  const box = el('div', { class: 'seg' });
  for (const [v, l] of options) {
    const b = el('button', { class: String(v) === String(value) ? 'on' : '' }, l);
    b.addEventListener('click', () => { box.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange(v); });
    box.append(b);
  }
  return label ? row(label, box) : box;
}

export function color(holder, key, label, onCommit) {
  const i = el('input', { type: 'color', value: holder[key] });
  i.addEventListener('input', () => { holder[key] = i.value; live(); });
  i.addEventListener('change', () => { holder[key] = i.value; commit(); onCommit && onCommit(); });
  return row(label, i);
}

export function toggle(label, value, onChange) {
  return seg(label, value ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => onChange(v === 1));
}

export function button(text, onClick, cls = '') { return el('button', { class: 'btn ' + cls, onclick: onClick }, text); }
export function card(...kids) { return el('div', { class: 'card' }, ...kids); }
export function h3(t) { return el('h3', {}, t); }
export function hint(t) { return el('div', { class: 'hint' }, t); }

// A button that opens the file picker (the hidden input lives inside the button's wrapper).
export function fileButton(text, accept, multiple, onFiles, cls = '') {
  const i = el('input', { type: 'file', accept, multiple, style: 'display:none' });
  i.addEventListener('change', () => { if (i.files.length) onFiles([...i.files]); i.value = ''; });
  const b = el('button', { class: 'btn ' + cls, onclick: () => i.click() }, text);
  return el('span', {}, b, i);
}
