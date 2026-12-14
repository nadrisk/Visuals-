// Paint: zones, splits, patterns and gradients on an object's surface.
// The surface is divided into up to 4 zones (A is the object's own material, B-D live in
// o.zones). A split decides which zone each point belongs to: bands, rings, slices, cells... or a
// formula you type. Each zone has its own surface, colors, gradient, pattern and detail amount.
// Spots (tapped onto the object) paint a zone and/or grow detail in a small round area.
// Everything is computed on the graphics card from the object's own rest position, so it sticks
// to the surface, works on any model (no texture coordinates needed) and follows deforms.
// A zone whose surface differs from zone A is drawn by an extra copy of the meshes (a "pass")
// that only keeps the pixels of its zones.
import { Color3 } from './bjs.js';
import { surfaceColors, lin } from './materials.js';
import { keyValue } from './motion.js';
import { modV } from './lfo.js';
import { trig } from './rhythm.js';

export const MAX_ZONES = 4, MAX_SPOTS = 6;
export const ZONE_NAMES = ['A', 'B', 'C', 'D'];

export const SPLITS = [
  ['none', 'None'], ['bands', 'Bands'], ['height', 'Height'], ['rings', 'Rings'], ['slices', 'Slices'], ['spiral', 'Spiral'],
  ['checker', 'Checker'], ['cells', 'Cells'], ['blobs', 'Blobs'], ['formula', 'Formula'],
];
export const SPLIT_HINT = {
  bands: 'Stripes of zones across the object. Angle tilts them, Twist winds them around.',
  height: 'Bottom, middle and top: one zone each.',
  rings: 'Circles going out from the middle.',
  slices: 'Wedges around the middle, like an orange.',
  spiral: 'Slices that wind up the object like a candy cane.',
  checker: 'A 3D checkerboard of zones.',
  cells: 'Random crystal-like cells.',
  blobs: 'Soft organic patches.',
  formula: 'Your own math. The whole number of the result picks the zone: 0 → A, 1 → B…, and it wraps around.',
};
const SPLIT_ID = { none: 0, bands: 1, height: 2, rings: 3, slices: 4, spiral: 5, checker: 6, cells: 7, blobs: 8, formula: 9 };
export const defaultSplit = () => ({ kind: 'bands', count: 4, angle: 0, twist: 0, wobble: 0, random: 0, edge: 0, seam: 0, seamColor: '#111111', shift: 0, move: 0, order: 'cycle', formula: 'sin(y*6 + a*2)' });

export const PATTERNS = [
  ['none', 'None'], ['dots', 'Dots'], ['stripes', 'Stripes'], ['checker', 'Checker'], ['grid', 'Grid'], ['waves', 'Waves'],
  ['zigzag', 'Zigzag'], ['diamonds', 'Diamonds'], ['rings', 'Rings'], ['hexagons', 'Hexagons'], ['blotches', 'Blotches'],
];
const PAT_ID = { none: 0, dots: 1, stripes: 2, checker: 3, grid: 4, waves: 5, zigzag: 6, diamonds: 7, rings: 8, hexagons: 9, blotches: 10 };
export const defaultPattern = () => ({ kind: 'none', color: '#ffffff', scale: 4, angle: 0, thick: 0.5, multi: false });
export const GRADS = [['none', 'Solid'], ['height', 'Up'], ['around', 'Around'], ['radial', 'Out']];
const GRAD_ID = { none: 0, height: 1, around: 2, radial: 3 };

export const zonesOf = (o) => [o.material, ...(o.zones || [])];
export const newZone = (from) => ({ preset: from.preset === 'original' ? 'gloss' : from.preset, color: from.color, gloss: from.gloss ?? 0.6 });
const hasPat = (z) => z.pattern && z.pattern.kind && z.pattern.kind !== 'none';
const hasGrad = (z) => z.grad && z.grad !== 'none';
const splitOn = (o) => !!(o.split && o.split.kind !== 'none' && (o.zones || []).length);
const detWhere = (o) => (o.material.detail && o.material.detail.where) || 'all';
// Does this object need the paint shader at all?
export function paintActive(o) {
  return splitOn(o) || (o.spots || []).length > 0 || zonesOf(o).some((z) => hasPat(z) || hasGrad(z)) || detWhere(o) !== 'all';
}

// ---- formula: a tiny safe math language turned into shader code ----
const FUNCS = { sin: 1, cos: 1, tan: 1, abs: 1, floor: 1, fract: 1, sqrt: 1, exp: 1, sign: 1, round: 1, min: 2, max: 2, pow: 2, mod: 2, step: 2, atan: 2, mix: 3, clamp: 3, smoothstep: 3, noise: [1, 3] };
const VARS = { x: 'p.x', y: 'p.y', z: 'p.z', r: 'length(p.xz)', d: 'length(p)', a: 'atan(p.z, p.x)', h: '(p.y * 0.5 + 0.5)', t: 'psC.w', beat: 'psD.x', kick: 'psD.y', pi: '3.14159265' };
export function compileFormula(src) {
  const toks = []; const re = /\s*(?:(\d+\.?\d*|\.\d+)|([a-zA-Z_]\w*)|(\*\*|[-+*/^(),%]))/y; let m; re.lastIndex = 0;
  const s = String(src || '').trim(); if (!s) return { error: 'Type a formula' };
  if (s.length > 300) return { error: 'Too long' };
  while (re.lastIndex < s.length) {
    const at = re.lastIndex; m = re.exec(s);
    if (!m || m.index !== at) return { error: `Don't understand "${s.slice(at).trim().slice(0, 8)}"` };
    toks.push(m[1] ? { n: m[1] } : m[2] ? { id: m[2] } : { op: m[3] === '**' ? '^' : m[3] });
  }
  let i = 0;
  const peek = () => toks[i], take = (op) => (toks[i] && toks[i].op === op ? (i++, true) : false);
  const num = (t) => (t.includes('.') ? t : t + '.0');
  function primary() {
    const t = toks[i++]; if (!t) throw new Error('Unfinished formula');
    if (t.n) return num(t.n.startsWith('.') ? '0' + t.n : t.n);
    if (t.op === '(') { const e = expr(); if (!take(')')) throw new Error('Missing )'); return `(${e})`; }
    if (t.op === '-') return `(-${unary()})`;
    if (t.id) {
      const name = t.id.toLowerCase();
      if (VARS[name]) return VARS[name];
      if (FUNCS[name]) {
        if (!take('(')) throw new Error(`${name} needs ( )`);
        const args = []; if (!take(')')) { do args.push(expr()); while (take(',')); if (!take(')')) throw new Error('Missing )'); }
        const want = FUNCS[name], ok = Array.isArray(want) ? args.length >= want[0] && args.length <= want[1] : args.length === want;
        if (!ok) throw new Error(`${name} takes ${Array.isArray(want) ? want.join('–') : want} value${want === 1 ? '' : 's'}`);
        if (name === 'noise') return `pzNoise(vec3(${args[0]}, ${args[1] || '0.0'}, ${args[2] || '0.0'}))`;
        return `${name}(${args.join(', ')})`;
      }
      throw new Error(`Unknown name "${t.id}"`);
    }
    throw new Error(`Unexpected "${t.op}"`);
  }
  function unary() { if (take('-')) return `(-${unary()})`; if (take('+')) return unary(); return power(); }
  function power() { const b = primary(); if (take('^')) return `pow(abs(${b}), ${unary()})`; return b; }
  function term() { let a = unary(); for (;;) { if (take('*')) a = `(${a} * ${unary()})`; else if (take('/')) a = `(${a} / ${unary()})`; else if (take('%')) a = `mod(${a}, ${unary()})`; else return a; } }
  function expr() { let a = term(); for (;;) { if (take('+')) a = `(${a} + ${term()})`; else if (take('-')) a = `(${a} - ${term()})`; else return a; } }
  try {
    const g = expr(); if (i < toks.length) throw new Error(`Unexpected "${toks[i].op || toks[i].id || toks[i].n}"`);
    return { glsl: g };
  } catch (e) { return { error: e.message }; }
}
const formulaIds = new Map(), lastGood = new Map();
export function formulaId(glsl) { if (!formulaIds.has(glsl)) formulaIds.set(glsl, formulaIds.size + 1); return formulaIds.get(glsl); }

// ---- values for the shader, per frame ----
const scratch = () => ({ preset: '', sheen: {}, subSurface: {}, clearCoat: {} });
const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// The color a zone's surface really draws with (each surface lightens or darkens its color).
function zoneAlbedo(preset, hex, gloss) {
  const m = scratch(); m.preset = preset; surfaceColors(m, { color: hex, gloss });
  const a = m.albedoColor || lin(hex), e = m.emissiveColor ? luma(m.emissiveColor) / Math.max(1e-3, luma(a)) : 0;
  return { a, e };
}
// Which surface passes an object needs: zone A's surface first, then each other surface a zone
// that can show uses. presets = the surface each zone draws with.
export function passesOf(o, presets) {
  const zs = zonesOf(o), used = new Set([0]);
  if (splitOn(o)) zs.forEach((z, i) => used.add(i));
  for (const s of o.spots || []) if (s.zone >= 0 && s.zone < zs.length) used.add(s.zone);
  const list = [presets[0]], zonePass = zs.map(() => 0);
  zs.forEach((z, i) => {
    if (!used.has(i)) return;
    let k = list.indexOf(presets[i]); if (k < 0) { list.push(presets[i]); k = list.length - 1; }
    zonePass[i] = k;
  });
  return { list, zonePass };
}

// Everything the shader needs for one object at time t. presetA = the surface zone A draws with
// right now (it can be keyed at cues); colorOf maps a color through color motion.
export function paintValues(project, o, t, ctx, mods, presetA, colorOf, palette) {
  const zs = zonesOf(o), nz = splitOn(o) ? zs.length : Math.min(zs.length, 1 + (o.spots || []).reduce((m, s) => Math.max(m, s.zone), 0));
  const Sp = o.split || defaultSplit(), on = splitOn(o);
  const pa = [], pb = [], pp = [], pq = [], pe = [0, 0, 0, 0], pk = [0, 0, 0, 0], pd = [1, 1, 1, 1];
  for (let i = 0; i < MAX_ZONES; i++) {
    const z = zs[i] || zs[0], preset = i === 0 ? presetA : z.preset, keep = preset === 'original';
    const c1 = colorOf(z.color), A = keep ? { a: new Color3(1, 1, 1), e: 0 } : zoneAlbedo(preset, c1, z.gloss);
    const B = hasGrad(z) ? zoneAlbedo(keep ? 'gloss' : preset, colorOf(z.color2 || '#ffffff'), z.gloss) : A;
    const P = z.pattern || defaultPattern(), Pc = hasPat(z) ? zoneAlbedo(keep ? 'gloss' : preset, colorOf(P.color || '#ffffff'), z.gloss) : A;
    pa.push(A.a.r, A.a.g, A.a.b, GRAD_ID[z.grad || 'none'] || 0);
    pb.push(B.a.r, B.a.g, B.a.b, 0);
    pp.push(hasPat(z) ? PAT_ID[P.kind] : 0, P.scale ?? 4, ((P.angle || 0) * Math.PI) / 180, P.thick ?? 0.5);
    pq.push(Pc.a.r, Pc.a.g, Pc.a.b, P.multi ? 1 : 0);
    pe[i] = A.e; pk[i] = keep ? 1 : 0;
    const dw = detWhere(o); pd[i] = dw === 'all' ? 1 : dw === 'zones' ? (z.det === false ? 0 : 1) : 0;
  }
  const bpm = (ctx && ctx.bpm) || 120, beats = (t - ((ctx && ctx.offset) || 0)) * bpm / 60;
  const kick = ctx && ctx.hits ? (() => { const h = trig(ctx, 'kick', t, false); return h.dt < 1e8 ? h.v * Math.exp(-h.dt / 0.2) : 0; })() : 0;
  const kv = (k, base, sc = 1) => keyValue(project, o.id, 'split.' + k, t, base) + sc * modV(mods, `obj.${o.id}.split${k[0].toUpperCase()}${k.slice(1)}`);
  const count = Math.max(1, kv('count', Sp.count, 4)), twist = kv('twist', Sp.twist), shift = kv('shift', Sp.shift, 2) + (Sp.move || 0) * beats / 4;
  const seamC = zoneAlbedo('gloss', colorOf(Sp.seamColor || '#111111'), 0.5).a;
  const pal = (palette && palette.length ? palette : ['#ff4f9a', '#ffd23a', '#3ad1ff', '#c6ff3a']).slice(0, 4);
  while (pal.length < 4) pal.push(pal[pal.length % Math.max(1, pal.length)] || '#ffffff');
  const palM = []; for (const h of pal) { const c = lin(colorOf(h)); palM.push(c.r, c.g, c.b, 1); }
  const spots = (o.spots || []).slice(0, MAX_SPOTS), sp = [], sz = [], sd = [];
  for (let k = 0; k < 8; k++) { const s = spots[k]; sp.push(...(s ? [s.p[0], s.p[1], s.p[2], s.r || 0.25] : [0, 0, 0, 0])); sz.push(s ? (s.zone ?? -1) : -1); sd.push(s && s.det ? 1 : 0); }
  let fid = 0, glsl = null;
  if (on && Sp.kind === 'formula') { const f = compileFormula(Sp.formula); glsl = f.glsl || lastGood.get(o.id) || null; if (glsl) { lastGood.set(o.id, glsl); fid = formulaId(glsl); } }
  return {
    zA: pa, zB: pb, zP: pp, zQ: pq, zE: pe, zK: pk, zDet: pd,
    sA: [on ? SPLIT_ID[Sp.kind] || 0 : 0, count, ((Sp.angle || 0) * Math.PI) / 180, twist],
    sB: [Sp.wobble || 0, Sp.random || 0, Sp.edge || 0, shift],
    sC: [Sp.seam || 0, Sp.order === 'random' ? 1 : 0, Math.max(1, nz), t],
    sD: [beats, kick, 0, 1], seam: [seamC.r, seamC.g, seamC.b], pal: palM,
    sp0: sp.slice(0, 16), sp1: sp.slice(16, 32), spZ: sz.slice(0, 4), spZ2: sz.slice(4, 8), spD: sd.slice(0, 4), spD2: sd.slice(4, 8),
    formula: glsl, fid,
  };
}

// ---- shader code, shared by the vertex and fragment stages ----
export const PAINT_UNIFORMS = [
  ['pzA', 16, 'mat4'], ['pzB', 16, 'mat4'], ['pzP', 16, 'mat4'], ['pzQ', 16, 'mat4'], ['pzPal', 16, 'mat4'],
  ['pzE', 4, 'vec4'], ['pzK', 4, 'vec4'], ['pzDet', 4, 'vec4'], ['pzPass', 4, 'vec4'],
  ['psA', 4, 'vec4'], ['psB', 4, 'vec4'], ['psC', 4, 'vec4'], ['psD', 4, 'vec4'], ['psE', 4, 'vec4'], ['psS', 3, 'vec3'],
  ['pSp0', 16, 'mat4'], ['pSp1', 16, 'mat4'], ['pSpZ', 4, 'vec4'], ['pSpZ2', 4, 'vec4'], ['pSpD', 4, 'vec4'], ['pSpD2', 4, 'vec4'],
];
export const PAINT_DECL = PAINT_UNIFORMS.map(([n, , t]) => `uniform ${t} ${n};`).join('\n') + '\n';

export const paintFns = (formula) => `
#ifdef PAINT
float pzH1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float pzH3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float pzNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pzH3(i), pzH3(i + vec3(1, 0, 0)), f.x), mix(pzH3(i + vec3(0, 1, 0)), pzH3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(pzH3(i + vec3(0, 0, 1)), pzH3(i + vec3(1, 0, 1)), f.x), mix(pzH3(i + vec3(0, 1, 1)), pzH3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float pzFbm(vec3 p) { return 0.55 * pzNoise(p) + 0.3 * pzNoise(p * 2.1 + 5.3) + 0.15 * pzNoise(p * 4.3 + 1.7); }
float pzF(vec3 p) { return ${formula || '0.0'}; }
vec3 pzDir() { return vec3(sin(psA.z), cos(psA.z), 0.0); }
// the point after tilt, twist and wobble
vec3 pzWarp(vec3 p) {
  vec3 q = p;
  if (psA.w != 0.0) { float an = psA.w * 3.14159 * q.y * 0.5, c = cos(an), s = sin(an); q.xz = vec2(c * q.x - s * q.z, s * q.x + c * q.z); }
  if (psB.x > 0.0) q += psB.x * 0.35 * (vec3(pzNoise(q * 1.7), pzNoise(q * 1.7 + 9.1), pzNoise(q * 1.7 + 4.7)) - 0.5) * 2.0;
  return q;
}
// one continuous value whose whole number is the division (bands, height, rings, slices, spiral, blobs, formula)
float pzV(vec3 p) {
  vec3 q = pzWarp(p), d = pzDir(); float k = psA.x, n = psA.y, v;
  if (k < 1.5) v = dot(q, d) * n * 0.5;
  else if (k < 2.5) v = clamp(dot(q, d) * 0.5 + 0.5, 0.0, 0.999) * psC.z;
  else if (k < 3.5) v = length(q - d * dot(q, d)) * n;
  else if (k < 5.5) {
    vec3 e1 = vec3(cos(psA.z), -sin(psA.z), 0.0);
    float an = atan(q.z, dot(q, e1)) / 6.28318 + 0.5;
    v = an * max(1.0, floor(n + 0.5)); if (k > 4.5) v += dot(q, d) * n * 0.35;
  }
  else if (k < 8.5) v = pzFbm(q * n * 0.25 + 3.1) * psC.z * 1.7;
  else v = pzF(q);
  v += psB.w;
  if (psB.y > 0.0) v += psB.y * 0.4 * sin(v * 2.3 + 1.3);
  return v;
}
float pzZone(float id) { return psC.y > 0.5 ? floor(pzH1(id) * psC.z) : mod(floor(id), psC.z); }
// zone of the division a point is in, the neighbor across the nearest border, distance to that border
vec3 pzSplit(vec3 p) {
  float k = psA.x;
  if (k < 0.5) return vec3(0.0, 0.0, 9.0);
  if (k > 5.5 && k < 6.5) {
    vec3 c = pzWarp(p) * psA.y * 0.5 + psB.w, i = floor(c), f = fract(c), dd = min(f, 1.0 - f);
    float m = min(dd.x, min(dd.y, dd.z)), id = i.x + i.y + i.z;
    return vec3(pzZone(id), pzZone(id + 1.0), m / (psA.y * 0.5));
  }
  if (k > 6.5 && k < 7.5) {
    vec3 c = pzWarp(p) * psA.y * 0.4 + psB.w, i = floor(c); float d1 = 9.0, d2 = 9.0; vec3 c1 = i, c2 = i;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 cc = i + vec3(float(x), float(y), float(z));
      vec3 pt = cc + 0.15 + 0.7 * vec3(pzH3(cc), pzH3(cc + 31.7), pzH3(cc + 57.3)) * (0.3 + 0.7 * (1.0 - psB.y * 0.0));
      float d = length(c - pt);
      if (d < d1) { d2 = d1; c2 = c1; d1 = d; c1 = cc; } else if (d < d2) { d2 = d; c2 = cc; }
    }
    float ia = floor(pzH3(c1 + 3.3) * 997.0), ib = floor(pzH3(c2 + 3.3) * 997.0);
    return vec3(pzZone(ia), pzZone(ib), (d2 - d1) * 0.5 / (psA.y * 0.4));
  }
  float v = pzV(p), id = floor(v), f = v - id;
  return vec3(pzZone(id), pzZone(f < 0.5 ? id - 1.0 : id + 1.0), min(f, 1.0 - f));
}
vec4 pzOne(float i) { return vec4(equal(vec4(i), vec4(0.0, 1.0, 2.0, 3.0))); }
vec4 pzSpot(int k) { return k < 4 ? pSp0[k] : pSp1[k - 4]; }
float pzSpotZ(int k) { return k < 4 ? pSpZ[k] : pSpZ2[k - 4]; }
float pzSpotD(int k) { return k < 4 ? pSpD[k] : pSpD2[k - 4]; }
// hard zone (for the vertex stage): which zone grows detail here, and how much
float pzDetMask(vec3 p) {
  vec3 s = pzSplit(p); float m = pzDet[int(s.x)];
  for (int k = 0; k < 8; k++) {
    vec4 sp = pzSpot(k); if (sp.w <= 0.0) continue;
    float ds = length(p - sp.xyz) - sp.w;
    float w = 1.0 - smoothstep(-sp.w * 0.5, 0.0, ds);
    if (pzSpotZ(k) >= 0.0) m = mix(m, pzDet[int(pzSpotZ(k))], w);
    if (pzSpotD(k) > 0.5) m = max(m, w);
  }
  return m;
}
#endif
`;

// Patterns (fragment only): mask 0..1 and a cell number (for palette colors).
export const PAINT_FRAG_FNS = `
#ifdef PAINT
vec2 pzRot(vec2 u, float a) { float c = cos(a), s = sin(a); return vec2(c * u.x - s * u.y, s * u.x + c * u.y); }
float pzAA(float x, float w) { float f = max(fwidth(x), 1e-4); return smoothstep(w - f, w + f, x); }
vec2 pzPat2(float k, vec2 u, float th) {
  if (k < 1.5) { vec2 g = fract(u) - 0.5; float r = 0.12 + 0.3 * th; return vec2(1.0 - pzAA(length(g), r), pzH3(vec3(floor(u), 1.0))); }
  if (k < 4.5) { vec2 g = abs(fract(u) - 0.5); float l = 0.5 - 0.22 * th; return vec2(pzAA(max(g.x, g.y), l), 0.0); }
  if (k < 7.5) { vec2 w = vec2(u.x + u.y, u.x - u.y) * 0.7071; vec2 i = floor(w); return vec2(mod(i.x + i.y, 2.0), pzH3(vec3(i, 7.0))); }
  // hexagons
  vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(u, r) - h, b = mod(u - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b; vec2 id = u - g;
  vec2 q = abs(g); float d = max(dot(q, normalize(vec2(1.0, 1.7320508))), q.x);
  return vec2(1.0 - pzAA(d, 0.5 - 0.2 * th), pzH3(vec3(floor(id * 2.0), 3.0)));
}
vec2 pzPattern(float k, vec3 p, vec3 n, vec4 P) {
  float s = P.y, th = P.w;
  vec3 q = p * s;
  if (k > 1.5 && k < 2.5 || k > 4.5 && k < 6.5) {
    // stripes / waves / zigzag: planes through the object, so they wrap all the way around
    vec3 d = vec3(sin(P.z), cos(P.z), 0.0), e = normalize(cross(d, vec3(0.0, 0.0, 1.0)) + vec3(0.0, 0.0, 0.001));
    float v = dot(q, d), u = atan(p.z, dot(p, e)) * s * 0.5;
    if (k > 4.5 && k < 5.5) v += sin(u * 2.0) * 0.25; else if (k > 5.5) v += abs(fract(u) - 0.5) * 0.8;
    return vec2(pzAA(abs(fract(v) - 0.5), 0.5 - 0.5 * th) * -1.0 + 1.0, floor(v));
  }
  if (k > 2.5 && k < 3.5) { vec3 i = floor(q + 0.001); return vec2(mod(i.x + i.y + i.z, 2.0), pzH3(i)); }
  if (k > 7.5 && k < 8.5) { float v = length(p) * s; return vec2(1.0 - pzAA(abs(fract(v) - 0.5), 0.5 - 0.5 * th), floor(v)); }
  if (k > 9.5) { float v = pzFbm(q * 0.6); return vec2(smoothstep(0.62 - th * 0.3, 0.64 - th * 0.3, v), floor(v * 9.0)); }
  // flat patterns, projected from the three sides and blended by the surface direction
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  vec2 a = pzPat2(k, pzRot(q.yz, P.z), th), b = pzPat2(k, pzRot(q.xz, P.z), th), c = pzPat2(k, pzRot(q.xy, P.z), th);
  float m = a.x * w.x + b.x * w.y + c.x * w.z;
  float id = w.x > w.y && w.x > w.z ? a.y : w.y > w.z ? b.y : c.y;
  return vec2(m, id);
}
vec3 pzZoneColor(int i, vec3 p, vec3 n, vec3 texF, vec3 base) {
  vec4 A = pzA[i];
  vec3 c = pzK[i] > 0.5 ? base : A.rgb * texF;
  if (A.w > 0.5) {
    float t = A.w < 1.5 ? p.y * 0.5 + 0.5 : A.w < 2.5 ? 0.5 + 0.5 * cos(atan(p.z, p.x)) : length(p) / 1.3;
    c = mix(c, pzB[i].rgb * texF, smoothstep(0.0, 1.0, clamp(t, 0.0, 1.0)));
  }
  vec4 P = pzP[i];
  if (P.x > 0.5) {
    vec2 m = pzPattern(P.x, p, n, P);
    vec3 pc = pzQ[i].w > 0.5 ? pzPal[int(mod(floor(m.y * 4.0 + 0.5), 4.0))].rgb : pzQ[i].rgb;
    c = mix(c, pc * texF, clamp(m.x, 0.0, 1.0));
  }
  return c;
}
#endif
`;

export const PAINT_FRAG = `
#ifdef PAINT
{
  vec3 pp = vPzPos, pn = normalize(vPzNrm);
  vec3 sv = pzSplit(pp);
  float ew = psB.z * 0.25, wB = ew > 0.0 && sv.y != sv.x ? 0.5 * (1.0 - smoothstep(0.0, ew, sv.z)) : 0.0;
  vec4 w = pzOne(sv.x) * (1.0 - wB) + pzOne(sv.y) * wB;
  for (int k = 0; k < 8; k++) {
    vec4 sp = pzSpot(k); float zk = pzSpotZ(k); if (sp.w <= 0.0 || zk < 0.0) continue;
    float ds = length(pp - sp.xyz) - sp.w;
    float ws = ew > 0.0 ? 1.0 - smoothstep(-ew, 0.0, ds) : step(ds, 0.0);
    w = mix(w, pzOne(zk), ws);
  }
  if (psD.w > 1.5) {
    // this pass keeps only its share of the pixel (dithered across soft edges)
    float lo = 0.0, hi = 0.0;
    for (int i = 0; i < 4; i++) { if (pzPass[i] < psD.z - 0.5) lo += w[i]; if (pzPass[i] < psD.z + 0.5) hi += w[i]; }
    float hs = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
    if (hs < lo - 1e-4 || hs >= hi - 1e-4) discard;
  }
  vec3 base = surfaceAlbedo, texF = psE.x > 0.5 ? vec3(1.0) : base, alb = vec3(0.0); float em = 0.0;
  for (int i = 0; i < 4; i++) { if (w[i] < 0.002) continue; alb += w[i] * pzZoneColor(i, pp, pn, texF, base); em += w[i] * pzE[i]; }
  float sw = psC.x * 0.05;
  if (sw > 0.0 && psA.x > 0.5) alb = mix(alb, psS, 1.0 - smoothstep(sw * 0.6, sw, sv.z));
  surfaceAlbedo = alb; pzEm = alb * em;
}
#endif
`;
