// Surface presets and detail maps. Each preset sets up a physically based material once; color,
// gloss and detail are applied every frame from the project, so sliders never rebuild anything.
import { PBRMaterial, Color3, Texture } from './bjs.js';

export const SURFACE_GROUPS = [['basic', 'Basic'], ['shiny', 'Shiny'], ['soft', 'Soft'], ['special', 'Special']];
export const SURFACES = {
  original: { label: 'Original', group: 'basic', swatch: 'linear-gradient(135deg,#888,#ccc)', models: true },
  matte: { label: 'Matte', group: 'basic', swatch: '#9a97a3' },
  ceramic: { label: 'Ceramic', group: 'basic', swatch: 'radial-gradient(circle at 30% 30%,#fff,#e8e4dc 35%,#9a958c)' },
  rubber: { label: 'Rubber', group: 'basic', swatch: 'radial-gradient(circle at 35% 30%,#6a6872,#2a2930 70%)' },
  image: { label: 'Image', group: 'basic', swatch: 'conic-gradient(#ff6f9c 0 25%,#ffd36a 0 50%,#4cc9ff 0 75%,#7ad67a 0)' },
  gloss: { label: 'Gloss', group: 'shiny', swatch: 'radial-gradient(circle at 30% 30%,#fff,#bbb 30%,#555)' },
  lacquer: { label: 'Lacquer', group: 'shiny', swatch: 'radial-gradient(circle at 30% 28%,#fff 0 6%,#ff5f8f 14%,#8a1035)' },
  chrome: { label: 'Chrome', group: 'shiny', swatch: 'linear-gradient(160deg,#fff,#666 45%,#eee 55%,#333)' },
  brushed: { label: 'Brushed', group: 'shiny', swatch: 'repeating-linear-gradient(90deg,#aaa 0 2px,#ccc 2px 3px,#999 3px 5px)' },
  velvet: { label: 'Velvet', group: 'soft', swatch: 'radial-gradient(circle at 70% 70%,#e0709a,#7a1a3d)' },
  wax: { label: 'Wax', group: 'soft', swatch: 'radial-gradient(circle at 35% 35%,#fff2d6,#e8b98a)' },
  flesh: { label: 'Flesh', group: 'soft', swatch: 'radial-gradient(circle at 35% 30%,#fff1ec 0 8%,#f0a8a0 30%,#b8505a 75%)' },
  pearl: { label: 'Pearl', group: 'soft', swatch: 'radial-gradient(circle at 35% 30%,#fff,#f3ecf2 30%,#cfd6e8 60%,#b8aec4)' },
  jelly: { label: 'Jelly', group: 'soft', swatch: 'radial-gradient(circle at 35% 30%,#fff,#7affc8aa 30%,#1a9a6acc)' },
  iridescent: { label: 'Iridescent', group: 'special', swatch: 'linear-gradient(135deg,#ffb3e6,#b3c7ff,#b3ffe0,#fff3b3)' },
  oilslick: { label: 'Oil slick', group: 'special', swatch: 'linear-gradient(135deg,#1a1030,#3a1a6a 30%,#0a6a6a 50%,#7a6a10 70%,#1a1030)' },
  glass: { label: 'Glass', group: 'special', swatch: 'linear-gradient(135deg,#ffffff55,#a8d8ff88,#ffffff33)' },
  neon: { label: 'Neon', group: 'special', swatch: 'radial-gradient(circle,#fff 0 15%,#ff3fb0 40%,#2a0018 75%)' },
};
// presets where the second slider means "glow" instead of "gloss"
export const GLOWS = new Set(['neon']);

export const DETAILS = [
  ['none', 'None'], ['spikes', 'Spikes'], ['studs', 'Studs'], ['scales', 'Scales'], ['stripes', 'Stripes'], ['moire', 'Moiré lines'],
  ['grain', 'Grain'], ['ribbed', 'Ribbed'], ['hammered', 'Hammered'], ['tiles', 'Tiles'], ['flow', 'Flow'], ['speckle', 'Speckle'],
];
export const DETAIL_HINT = {
  spikes: 'Thorns grow out of the surface. Smooth shapes show them best.',
  studs: 'Round nubs all over, like a toy or a sea creature.',
  scales: 'Overlapping snake scales. Try it with Oil slick or Iridescent.',
  stripes: 'Candy stripes in a second color.',
  moire: 'Fine wavy lines that shimmer as it moves, like the feathers in Zawada collages.',
};
export const DETAIL_KIND = { spikes: '3d', studs: '3d', stripes: 'paint', moire: 'paint' };
export const defaultDetail = () => ({ kind: 'none', scale: 4, strength: 0.6 });

export function makeMaterial(name, preset, scene) {
  const m = new PBRMaterial(name, scene);
  m.metallic = 0;
  switch (preset) {
    // no reflections at all: flat, chalky
    case 'matte': m.metallicF0Factor = 0; m.environmentIntensity = 0.55; break;
    case 'rubber': m.metallicF0Factor = 0.3; m.environmentIntensity = 0.4; m.sheen.isEnabled = true; m.sheen.intensity = 0.45; m.sheen.roughness = 0.8; break;
    case 'chrome': m.metallic = 1; break;
    // wet plastic: a mirror-sharp coat over a slightly softer body
    case 'gloss': m.metallicF0Factor = 1.5; m.clearCoat.isEnabled = true; m.clearCoat.intensity = 1; m.clearCoat.roughness = 0; break;
    case 'brushed': m.metallic = 1; m.anisotropy.isEnabled = true; m.anisotropy.intensity = 1; break;
    case 'iridescent':
      m.metallic = 1; m.iridescence.isEnabled = true; m.iridescence.intensity = 1;
      m.iridescence.indexOfRefraction = 1.3; m.iridescence.minimumThickness = 100; m.iridescence.maximumThickness = 800; break;
    case 'pearl':
      m.iridescence.isEnabled = true; m.iridescence.intensity = 0.8; m.iridescence.minimumThickness = 250; m.iridescence.maximumThickness = 500;
      m.sheen.isEnabled = true; m.sheen.intensity = 0.7; m.sheen.color = new Color3(1, 0.95, 1);
      m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0.05; break;
    // candy car paint: metallic flake color under a wet clear coat
    case 'lacquer': m.metallic = 0.55; m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; m.clearCoat.intensity = 1; break;
    // glazed: soft diffuse body under a perfectly sharp glaze
    case 'ceramic': m.metallicF0Factor = 0.3; m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; m.clearCoat.intensity = 0.7; m.sheen.isEnabled = true; m.sheen.intensity = 0.3; m.sheen.color = new Color3(1, 1, 1); break;
    // dark in the middle, bright soft edges
    case 'velvet': m.metallicF0Factor = 0; m.environmentIntensity = 0.35; m.sheen.isEnabled = true; m.sheen.intensity = 1.6; m.sheen.roughness = 0.45; break;
    case 'wax':
      m.metallicF0Factor = 0.5; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 1;
      m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.25; m.clearCoat.roughness = 0.35; break;
    // see-through: the body is mostly transparent, reflections stay bright on top
    case 'jelly':
      m.alpha = 0.6; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
      m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 1;
      m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; break;
    case 'glass':
      m.alpha = 0.18; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
      m.metallicF0Factor = 2; m.environmentIntensity = 1.6; break;
    case 'neon': m.metallicF0Factor = 0.2; m.environmentIntensity = 0.2; break;
    // skin: light passes through the thin parts, a wet sheen on top
    case 'flesh':
      m.metallicF0Factor = 0.6; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 0.9;
      m.sheen.isEnabled = true; m.sheen.intensity = 0.35; m.sheen.roughness = 0.5;
      m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.55; break;
    // dark metal with a rainbow film, like oil on water
    case 'oilslick':
      m.metallic = 1; m.iridescence.isEnabled = true; m.iridescence.intensity = 1; m.iridescence.indexOfRefraction = 1.6;
      m.iridescence.minimumThickness = 250; m.iridescence.maximumThickness = 1100; break;
    case 'image': m.metallicF0Factor = 0.4; break;
  }
  m.preset = preset;
  return m;
}

// Per-frame values. gloss 0..1 maps to a sensible roughness range for each surface.
export function applySurface(m, mat) { surfaceColors(m, mat); applyDetail(m, mat.detail); }
// Color and gloss only (no detail map), also used for the pieces of a sliced object.
export function surfaceColors(m, mat) {
  const col = Color3.FromHexString(mat.color), W = Color3.White();
  const g = mat.gloss ?? 0.5;
  switch (m.preset) {
    case 'matte': m.albedoColor = col; m.roughness = 1; break;
    case 'rubber': m.albedoColor = col.scale(0.5); m.sheen.color = Color3.Lerp(col, W, 0.3); m.roughness = 0.9 - g * 0.2; break;
    case 'velvet': m.albedoColor = col.scale(0.3); m.sheen.color = Color3.Lerp(col, W, 0.45); m.roughness = 1; break;
    case 'chrome': m.albedoColor = Color3.Lerp(col, W, 0.35); m.roughness = (1 - g) * 0.18; break;
    case 'iridescent': m.albedoColor = Color3.Lerp(col, W, 0.5); m.roughness = (1 - g) * 0.3; break;
    case 'brushed': m.albedoColor = col; m.roughness = 0.2 + (1 - g) * 0.35; break;
    case 'pearl': m.albedoColor = Color3.Lerp(col, W, 0.45); m.roughness = 0.25 + (1 - g) * 0.35; break;
    case 'lacquer': m.albedoColor = col; m.roughness = 0.3 + (1 - g) * 0.3; m.clearCoat.roughness = (1 - g) * 0.15; break;
    case 'ceramic': m.albedoColor = Color3.Lerp(col, W, 0.25); m.roughness = 0.85; m.clearCoat.roughness = (1 - g) * 0.25; break;
    case 'glass': m.albedoColor = col; m.roughness = (1 - g) * 0.25; break;
    case 'jelly': m.albedoColor = col; m.subSurface.tintColor = col; m.roughness = (1 - g) * 0.3; break;
    case 'wax': m.albedoColor = Color3.Lerp(col, W, 0.15); m.subSurface.tintColor = col; m.roughness = 0.7 - g * 0.3; break;
    case 'flesh': m.albedoColor = col; m.subSurface.tintColor = Color3.Lerp(col, new Color3(1, 0.25, 0.2), 0.5); m.sheen.color = Color3.Lerp(col, W, 0.6); m.roughness = 0.55 - g * 0.3; m.clearCoat.roughness = 0.35 - g * 0.3; break;
    case 'oilslick': m.albedoColor = col.scale(0.18); m.roughness = (1 - g) * 0.25; break;
    case 'image': m.albedoColor = Color3.Lerp(W, col, 0.25); m.roughness = 0.3 + (1 - g) * 0.6; break;
    case 'neon': m.albedoColor = col.scale(0.1); m.emissiveColor = col.scale(0.6 + g * 3); m.roughness = 0.35; break;
    default: m.albedoColor = col; m.roughness = 0.15 + (1 - g) * 0.4; if (m.clearCoat.isEnabled) m.clearCoat.roughness = (1 - g) * 0.2; // gloss
  }
}

// ---- Detail maps: tileable height fields painted on the CPU once, turned into normal maps ----
const N = 256;
const urls = {};
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// periodic value noise: period p cells across the tile, so the texture repeats seamlessly
function vnoise(u, v, p, s) {
  const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const a = (i, j) => hash(((xi + i) % p + p) % p, ((yi + j) % p + p) % p, s);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (a(0, 0) * (1 - sx) + a(1, 0) * sx) * (1 - sy) + (a(0, 1) * (1 - sx) + a(1, 1) * sx) * sy;
}
const fbm = (u, v, p, oct, s = 1) => { let t = 0, amp = 0.5, n = 0; for (let o = 0; o < oct; o++) { t += amp * vnoise(u, v, p << o, s + o); n += amp; amp *= 0.5; } return t / n; };

const HEIGHT = {
  grain: (u, v) => fbm(u, v, 32, 3),
  ribbed: (u, v) => 0.5 + 0.5 * Math.cos(v * Math.PI * 2 * 12),
  hammered: (u, v) => { // distance to nearest jittered cell point: round dents
    const p = 7; let d = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(u * p) + i, cy = Math.floor(v * p) + j, w = ((cx % p) + p) % p, h = ((cy % p) + p) % p;
      const px = (cx + 0.2 + 0.6 * hash(w, h, 7)) / p, py = (cy + 0.2 + 0.6 * hash(w, h, 9)) / p;
      d = Math.min(d, Math.hypot(u - px, v - py) * p);
    }
    return Math.min(1, d * d * 1.4);
  },
  tiles: (u, v) => { const g = 8, fx = (u * g) % 1, fy = (v * g) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy); return Math.min(1, e / 0.12); },
  flow: (u, v) => 0.5 + 0.5 * Math.sin((u + fbm(u, v, 4, 4, 3) * 0.6) * Math.PI * 2 * 5),
  scales: (u, v) => { // rows of overlapping round scales, each one sloping down to its edge
    const g = 9, y = v * g, j = Math.floor(y); let h = 0;
    for (const r of [j, j + 1]) {
      const off = (r % 2) * 0.5, x = u * g - off, i = Math.round(x), dx = x - i, dy = (y - r) * 1.15 + 0.15, d = Math.hypot(dx, dy);
      if (d < 0.62) h = Math.max(h, 0.25 + 0.75 * (1 - d / 0.62) * (0.6 + 0.4 * (1 - dy)));
    }
    return Math.min(1, h);
  },
  speckle: (u, v) => (fbm(u, v, 64, 1, 5) > 0.72 ? 1 : 0) * 0.8 + fbm(u, v, 16, 2, 11) * 0.2,
};

function detailUrl(kind) {
  if (urls[kind]) return urls[kind];
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = HEIGHT[kind](x / N, y / N);
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  const k = { grain: 8, speckle: 6, ribbed: 5, hammered: 10, tiles: 4, flow: 9, scales: 9 }[kind] || 6;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (urls[kind] = c.toDataURL('image/png'));
}

function applyDetail(m, d) {
  const kind = d && d.kind !== 'none' && HEIGHT[d.kind] ? d.kind : null;
  if (!kind) { if (m.bumpTexture) { m.bumpTexture.dispose(); m.bumpTexture = null; m.detailKind = null; } return; }
  if (m.detailKind !== kind) {
    if (m.bumpTexture) m.bumpTexture.dispose();
    m.bumpTexture = new Texture(detailUrl(kind), m.getScene()); // same url = one shared image
    m.detailKind = kind;
  }
  const t = m.bumpTexture; t.uScale = t.vScale = d.scale; t.level = d.strength * 1.5;
}
