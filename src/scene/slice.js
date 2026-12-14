// Slice: cuts an object into pieces that can be colored one by one and float apart.
// Each piece is the whole object clipped to its own band by two clip planes, so it works on any
// shape or model and its shadow is cut the same way. Backfaces seen through a cut are painted flat
// in the piece's color, so pieces look solid. Pure functions of (settings, time): export matches.
import { MaterialPluginBase, Color3 } from './bjs.js';

export const SLICE_DIRS = [['layers', '≡ Layers'], ['slices', '‖ Slices'], ['wedges', '⊕ Wedges']];
export const SLICE_COLORS = [['surface', 'Surface'], ['palette', 'Palette'], ['alternate', 'Alternate'], ['rainbow', 'Rainbow']];
export const SLICE_STYLES = [['spread', 'Spread'], ['explode', 'Explode']];
export const MAX_PIECES = 24;
export const PIECE_BUDGET = 96; // pieces × copies, to stay smooth on phones
export const defaultSlice = () => ({
  dir: 'layers', count: 8, angle: 0, seam: 0.15, color: 'palette', style: 'spread',
  separate: 0, focus: 0, reach: 1, float: 0.4, shift: 0, twist: 0, burst: 0, trigger: 'kick', seed: 1,
});

const D2R = Math.PI / 180;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Bands in the object's own space (largest side 1, centered). hx/hy/hz = half extents.
// Each piece: axis (unit vector), band [lo, hi] along it, or wedge angles [a0, a1] around Y.
export function sliceLayout(S, N, hx, hy, hz) {
  const a = (S.angle || 0) * D2R, out = [];
  if (S.dir === 'wedges') {
    const w = (Math.PI * 2) / N, R = Math.hypot(hx, hz);
    for (let i = 0; i < N; i++) {
      const a0 = a + i * w, am = a0 + w / 2;
      out.push({ wedge: true, a0, a1: a0 + w, u: (i + 0.5) / N, dir: [Math.cos(am), 0, Math.sin(am)], R, thick: Math.min(R, R * w) });
    }
    return out;
  }
  const n = S.dir === 'layers' ? [Math.sin(a), Math.cos(a), 0] : [Math.cos(a), Math.sin(a), 0];
  const E = Math.abs(n[0]) * hx + Math.abs(n[1]) * hy, step = (2 * E) / N;
  for (let i = 0; i < N; i++) out.push({ axis: n, lo: -E + i * step, hi: -E + (i + 1) * step, u: (i + 0.5) / N, E, step });
  return out;
}

// How strongly each position (0..1 along the cut) comes apart. Focus -1..1 picks the spot
// (bottom/left .. top/right), reach 0..1 how much around it; reach 1 = everything.
export const focusWeight = (u, focus, reach) => 1 - smooth((Math.abs(u - (focus + 1) / 2) - reach) / 0.12);

// Offset (in object units) and rotation for every piece at this moment.
// v = { separate, focus, shift } after keys, LFOs and beat burst.
export function pieceMotion(S, L, v, t) {
  const N = L.length, out = L.map(() => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, w: 0 }));
  const sep = Math.max(0, v.separate), rand = rng(S.seed || 1);
  const R = L.map(() => [rand(), rand(), rand(), rand(), rand()]);
  if (!L[0].wedge && S.style === 'spread') {
    // gaps open between neighbours; layers grow upward from the floor, slices spread both ways
    const G = (4 * L[0].E) / Math.max(1, N - 1);
    let acc = 0; const offs = [0];
    for (let j = 0; j < N - 1; j++) { acc += sep * focusWeight((j + 1) / N, v.focus, v.reach) * G; offs.push(acc); }
    const mid = S.dir === 'layers' ? 0 : acc / 2, n = L[0].axis;
    offs.forEach((o, i) => { const d = o - mid; out[i].x = n[0] * d; out[i].y = n[1] * d; out[i].z = n[2] * d; });
  } else {
    // explode: each piece flies out from the center, upward-biased so nothing sinks into the floor
    L.forEach((p, i) => {
      const r = R[i], c = p.wedge ? p.dir.map((x) => x * p.R * 0.6) : p.axis.map((x) => x * (p.lo + p.hi) / 2);
      let dx = c[0] + (r[0] - 0.5) * 0.8, dy = Math.abs(c[1]) * 0.6 + 0.25 + r[1] * 0.4, dz = c[2] + (r[2] - 0.5) * 0.8;
      const l = Math.hypot(dx, dy, dz) || 1, s = sep * focusWeight(p.u, v.focus, v.reach) * (0.7 + 0.8 * r[3]);
      out[i].x = (dx / l) * s; out[i].y = (dy / l) * s; out[i].z = (dz / l) * s;
      out[i].rx = (r[4] - 0.5) * 70 * s; out[i].rz = (r[0] - 0.5) * 70 * s; out[i].ry = (r[2] - 0.5) * 50 * s;
    });
  }
  L.forEach((p, i) => {
    const o = out[i], w = Math.min(1, sep * focusWeight(p.u, v.focus, v.reach) * 3), r = R[i];
    o.w = w;
    if (S.float > 0 && w > 0) { // weightless bobbing once apart
      const ph = r[0] * 6.28, sp = 0.6 + r[1] * 0.6;
      o.y += Math.sin(t * sp + ph) * 0.05 * S.float * w;
      o.rx += Math.sin(t * sp * 0.7 + ph * 2) * 8 * S.float * w; o.rz += Math.cos(t * sp * 0.6 + ph) * 8 * S.float * w;
    }
    if (v.shift) { // alternate pieces slide sideways
      const d = (i % 2 ? 1 : -1) * v.shift * 0.35;
      if (p.wedge) o.y += (i % 2) * Math.abs(v.shift) * 0.3; else if (S.dir === 'layers') o.x += d; else o.z += d;
    }
    if (S.twist && N > 1) { const tw = (S.twist * i) / (N - 1); if (p.wedge) o.ry += 0; else if (S.dir === 'layers') o.ry += tw; else o.rx += tw; }
  });
  return out;
}

// ---- colors ----
const toRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const lum = (h) => { const [r, g, b] = toRGB(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function hsl2rgb(h, s, l) { const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
function hueOf(hex) { const [r, g, b] = toRGB(hex), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return ((h / 6) + 1) % 1; }
const at = (cols, u) => { // smooth through a list of colors, u 0..1 (wraps)
  u = ((u % 1) + 1) % 1; const x = u * cols.length, i = Math.floor(x), f = x - i;
  const a = toRGB(cols[i % cols.length]), b = toRGB(cols[(i + 1) % cols.length]);
  return toHex(a.map((v, k) => v + (b[k] - v) * f));
};
const FALLBACK = ['#ff6f9c', '#ffb454', '#4cc9ff', '#8a6bff'];
// Usable palette colors for pieces: the darkest one is left for the background.
export function slicePalette(project) {
  const p = project.look.palette;
  if (!p || p.length < 2) return FALLBACK;
  return p.length > 3 ? [...p].sort((a, b) => lum(a) - lum(b)).slice(1).sort((a, b) => p.indexOf(a) - p.indexOf(b)) : p;
}
// One color per piece (null = keep the surface's own). flow shifts colors along the pieces (0..1).
export function pieceColors(S, N, base, pal, flow = 0) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const u = N > 1 ? i / N : 0;
    if (S.color === 'palette') out.push(at(pal, u * (pal.length - 1) / pal.length + flow));
    else if (S.color === 'alternate') out.push(pal[(i + Math.floor(flow * N)) % 2]);
    else if (S.color === 'rainbow') out.push(toHex(hsl2rgb((hueOf(base) + u + flow) % 1, 0.7, 0.6)));
    else out.push(null);
  }
  return out;
}

// Paints faces seen from behind (the inside, visible through a cut) flat in the piece color.
export class SliceCapPlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'SliceCap', 200, { SLICECAP: false });
    this.color = new Color3(1, 1, 1);
    this._enable(true);
  }
  getClassName() { return 'SliceCapPlugin'; }
  prepareDefines(defines) { defines.SLICECAP = true; }
  getUniforms() { return { ubo: [{ name: 'sliceCap', size: 3, type: 'vec3' }], fragment: '#ifdef SLICECAP\nuniform vec3 sliceCap;\n#endif' }; }
  bindForSubMesh(ubo) { ubo.updateColor3('sliceCap', this.color); }
  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: '#ifdef SLICECAP\nif (!gl_FrontFacing) { finalColor = vec4(sliceCap, 1.0); }\n#endif' };
  }
}
