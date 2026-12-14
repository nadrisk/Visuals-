// Surface presets and detail maps. Each preset sets up a physically based material once; color,
// gloss and detail are applied every frame from the project, so sliders never rebuild anything.
import { PBRMaterial, Color3, Texture } from './bjs.js';

export const SURFACE_GROUPS = [['basic', 'Basic'], ['shiny', 'Shiny'], ['soft', 'Soft'], ['clear', 'Clear'], ['special', 'Special']];
export const SURFACES = {
  original: { label: 'Original', group: 'basic', swatch: 'linear-gradient(135deg,#888,#ccc)', models: true },
  matte: { label: 'Matte', group: 'basic', swatch: '#9a97a3' },
  ceramic: { label: 'Ceramic', group: 'basic', swatch: 'radial-gradient(circle at 30% 28%,#fff 0 7%,#f1ede6 16%,#bdb6aa 70%)' },
  rubber: { label: 'Rubber', group: 'basic', swatch: 'radial-gradient(circle at 35% 30%,#5a5862,#1e1d22 70%)' },
  toon: { label: 'Toon', group: 'basic', swatch: 'linear-gradient(135deg,#ffd23a 0 45%,#e0a000 45% 75%,#8a5a00 75%)' },
  image: { label: 'Image', group: 'basic', swatch: 'conic-gradient(#ff6f9c 0 25%,#ffd36a 0 50%,#4cc9ff 0 75%,#7ad67a 0)' },
  gloss: { label: 'Plastic', group: 'shiny', swatch: 'radial-gradient(circle at 30% 30%,#fff 0 6%,#ff3d7a 14%,#a0103e)' },
  lacquer: { label: 'Car paint', group: 'shiny', swatch: 'radial-gradient(circle at 30% 28%,#fff 0 5%,#e0205a 12%,#5a0a40 60%,#1a0820)' },
  metal: { label: 'Metal', group: 'shiny', swatch: 'linear-gradient(160deg,#fff3c4,#d4a020 40%,#fff0b0 55%,#7a5200)' },
  chrome: { label: 'Chrome', group: 'shiny', swatch: 'linear-gradient(160deg,#fff,#666 45%,#eee 55%,#333)' },
  brushed: { label: 'Brushed', group: 'shiny', swatch: 'repeating-linear-gradient(90deg,#aaa 0 2px,#ccc 2px 3px,#999 3px 5px)' },
  glitter: { label: 'Glitter', group: 'shiny', swatch: 'radial-gradient(circle at 30% 30%,#fff 0 3%,transparent 4%),radial-gradient(circle at 70% 60%,#fff 0 3%,transparent 4%),radial-gradient(circle at 45% 75%,#fff 0 2%,transparent 3%),#c02a8a' },
  velvet: { label: 'Velvet', group: 'soft', swatch: 'radial-gradient(circle at 50% 50%,#3a0a1e 40%,#e0709a 95%)' },
  wax: { label: 'Wax', group: 'soft', swatch: 'radial-gradient(circle at 35% 35%,#fff6e0,#f0c890 60%,#d09050)' },
  flesh: { label: 'Flesh', group: 'soft', swatch: 'radial-gradient(circle at 35% 30%,#fff1ec 0 8%,#f0a8a0 30%,#b8505a 75%)' },
  pearl: { label: 'Pearl', group: 'soft', swatch: 'radial-gradient(circle at 35% 30%,#fff,#f6e8f0 30%,#d0f0e0 60%,#b8aec4)' },
  glass: { label: 'Glass', group: 'clear', swatch: 'linear-gradient(135deg,#ffffff55,#a8d8ff88,#ffffff33)' },
  frosted: { label: 'Frosted', group: 'clear', swatch: 'linear-gradient(135deg,#e8f0ffcc,#b8c8e0aa,#e8f0ffcc)' },
  jelly: { label: 'Jelly', group: 'clear', swatch: 'radial-gradient(circle at 35% 30%,#fff,#7affc8aa 30%,#0a7a4acc)' },
  iridescent: { label: 'Iridescent', group: 'special', swatch: 'linear-gradient(135deg,#ffb3e6,#b3c7ff,#b3ffe0,#fff3b3)' },
  holo: { label: 'Holo foil', group: 'special', swatch: 'linear-gradient(120deg,#ff9ad5,#9ad5ff 25%,#d5ff9a 50%,#ffd59a 75%,#c59aff)' },
  oilslick: { label: 'Oil slick', group: 'special', swatch: 'linear-gradient(135deg,#1a1030,#3a1a6a 30%,#0a6a6a 50%,#7a6a10 70%,#1a1030)' },
  neon: { label: 'Neon', group: 'special', swatch: 'radial-gradient(circle,#fff 0 15%,#ff3fb0 40%,#2a0018 75%)' },
};
// presets where the second slider means "glow" instead of "gloss"
export const GLOWS = new Set(['neon']);
// surfaces drawn with flat cartoon shading (and an outline)
export const TOON = new Set(['toon']);
// rainbow in the reflections: [style, amount, scale] (1 smooth film, 2 foil facets, 3 oily swirls)
export const RAINBOW = { iridescent: [1, 0.9, 1.2], holo: [2, 1, 2.5], oilslick: [3, 1, 1.6], pearl: [1, 0.35, 0.8], neon: [4, 1, 1] };

export const DETAILS = [
  ['none', 'None'], ['spikes', 'Spikes'], ['studs', 'Studs'], ['scales', 'Scales'], ['stripes', 'Stripes'], ['moire', 'Moiré lines'],
  ['grain', 'Grain'], ['ribbed', 'Ribbed'], ['hammered', 'Hammered'], ['tiles', 'Tiles'], ['flow', 'Flow'], ['speckle', 'Speckle'],
];
export const DETAIL_HINT = {
  spikes: 'Thorns grow out of the surface. Smooth shapes show them best.',
  studs: 'Round nubs all over, like a toy or a sea creature.',
  scales: 'Overlapping snake scales. Try it with Oil slick or Iridescent.',
  stripes: 'Candy stripes in a second color.',
  moire: 'Fine wavy lines that shimmer as it moves, like fine feathers.',
};
export const DETAIL_KIND = { spikes: '3d', studs: '3d', stripes: 'paint', moire: 'paint' };
export const defaultDetail = () => ({ kind: 'none', scale: 4, strength: 0.6 });

// Colors are picked as screen colors (sRGB); the renderer works in linear light.
export const lin = (hex) => Color3.FromHexString(hex || '#ffffff').toLinearSpace();
const tint = (c, k) => new Color3(c.r * k, c.g * k, c.b * k);

export function makeMaterial(name, preset, scene) {
  const m = new PBRMaterial(name, scene);
  m.metallic = 0;
  switch (preset) {
    // chalk: no reflection at all, light falls off softly (rough diffuse)
    case 'matte': m.metallicF0Factor = 0; m.environmentIntensity = 1; m.baseDiffuseRoughness = 1; break;
    // deep color, a broad dull sheen at the edges
    case 'rubber': m.metallicF0Factor = 0.3; m.environmentIntensity = 0.3; m.sheen.isEnabled = true; m.sheen.intensity = 1.1; m.sheen.roughness = 0.6; m.baseDiffuseRoughness = 0.6; break;
    // flat cartoon bands (see the paint plugin), no reflections
    case 'toon': m.metallicF0Factor = 0; m.environmentIntensity = 0; break;
    // mirror: bright, sharp studio reflections tinted by the color
    case 'chrome': m.metallic = 1; m.environmentIntensity = 1.5; break;
    // colored metal: gold, copper, anodized
    case 'metal': m.metallic = 1; m.environmentIntensity = 1.35; break;
    // toy plastic: saturated body, small sharp hotspot
    case 'gloss': m.metallicF0Factor = 1.4; m.environmentIntensity = 1.3; break;
    case 'brushed': m.metallic = 1; m.environmentIntensity = 1.4; m.anisotropy.isEnabled = true; m.anisotropy.intensity = 1; break;
    // metal flakes that catch the light one by one
    case 'glitter': m.metallic = 0.85; m.environmentIntensity = 1.4; break;
    case 'iridescent':
      m.metallic = 1; m.environmentIntensity = 1.5; m.iridescence.isEnabled = true; m.iridescence.intensity = 1;
      m.iridescence.indexOfRefraction = 1.3; m.iridescence.minimumThickness = 100; m.iridescence.maximumThickness = 800; break;
    // silver foil with rainbow facets
    case 'holo':
      m.metallic = 1; m.environmentIntensity = 1.6; m.iridescence.isEnabled = true; m.iridescence.intensity = 1;
      m.iridescence.indexOfRefraction = 1.8; m.iridescence.minimumThickness = 150; m.iridescence.maximumThickness = 1400; break;
    // milky with a pink / green shimmer
    case 'pearl':
      m.environmentIntensity = 1.1; m.iridescence.isEnabled = true; m.iridescence.intensity = 1; m.iridescence.indexOfRefraction = 1.45;
      m.iridescence.minimumThickness = 280; m.iridescence.maximumThickness = 560;
      m.sheen.isEnabled = true; m.sheen.intensity = 0.6; m.sheen.color = new Color3(1, 0.92, 0.96);
      m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0.08; m.clearCoat.intensity = 0.8; break;
    // car paint: metallic flakes under a wet clear coat; the color deepens at the edges
    case 'lacquer':
      m.metallic = 0.6; m.environmentIntensity = 1.2; m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; m.clearCoat.intensity = 1;
      m.clearCoat.isTintEnabled = true; m.clearCoat.tintThickness = 0.6; m.clearCoat.tintColorAtDistance = 1.5; break;
    // glazed: soft body under a perfectly sharp glaze
    case 'ceramic': m.metallicF0Factor = 0; m.environmentIntensity = 1.5; m.baseDiffuseRoughness = 1; m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; m.clearCoat.intensity = 1.6; break;
    // dark core, glowing soft edges
    case 'velvet': m.metallicF0Factor = 0; m.environmentIntensity = 0.12; m.baseDiffuseRoughness = 1; m.sheen.isEnabled = true; m.sheen.intensity = 2.4; m.sheen.roughness = 0.5; break;
    // light glows through it; creamy and soft
    case 'wax':
      m.metallicF0Factor = 0.4; m.environmentIntensity = 0.8; m.baseDiffuseRoughness = 0.8; m.sheen.isEnabled = true; m.sheen.intensity = 0.5; m.sheen.roughness = 0.7;
      m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.35; m.clearCoat.roughness = 0.35; break;
    // skin: light passes through the thin parts, a wet sheen on top
    case 'flesh':
      m.metallicF0Factor = 0.5; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 1;
      m.sheen.isEnabled = true; m.sheen.intensity = 0.4; m.sheen.roughness = 0.5;
      m.clearCoat.isEnabled = true; m.clearCoat.intensity = 0.6; break;
    // dark metal with a rainbow film, like oil on water
    case 'oilslick':
      m.metallic = 1; m.environmentIntensity = 1.6; m.iridescence.isEnabled = true; m.iridescence.intensity = 1; m.iridescence.indexOfRefraction = 1.7;
      m.iridescence.minimumThickness = 300; m.iridescence.maximumThickness = 1200; break;
    // clear: the scene shows through, the edges catch bright reflections
    case 'glass':
      m.alpha = 0.14; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
      m.metallicF0Factor = 2.5; m.environmentIntensity = 2; break;
    case 'frosted':
      m.alpha = 0.6; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
      m.metallicF0Factor = 0.6; m.environmentIntensity = 1.1; m.baseDiffuseRoughness = 1; break;
    // see-through gummy: deep color inside, wet surface
    case 'jelly':
      m.alpha = 0.55; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
      m.metallicF0Factor = 1.5; m.environmentIntensity = 1.3; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 1;
      m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0; break;
    case 'neon': m.metallicF0Factor = 0.2; m.environmentIntensity = 0.2; break;
    case 'image': m.metallicF0Factor = 0.4; break;
  }
  if (FLAKES[preset]) { m.bumpTexture = new Texture(flakeUrl(FLAKES[preset].cells), scene); m.bumpTexture.uScale = m.bumpTexture.vScale = FLAKES[preset].tile; m.bumpTexture.level = FLAKES[preset].level; m.detailKind = '_flakes'; }
  m.preset = preset;
  return m;
}
// Flake normal maps: every cell a little mirror facing its own way.
const FLAKES = { glitter: { cells: 96, tile: 3, level: 1 }, lacquer: { cells: 128, tile: 4, level: 0.7 }, holo: { cells: 10, tile: 2, level: 0.6 } };

// Per-frame values. gloss 0..1 maps to a sensible roughness range for each surface.
export function applySurface(m, mat) { surfaceColors(m, mat); applyDetail(m, mat.detail); }
// Color and gloss only (no detail map), also used for the pieces of a sliced object.
export function surfaceColors(m, mat) {
  const col = lin(mat.color), W = Color3.White();
  const g = mat.gloss ?? 0.5;
  switch (m.preset) {
    case 'matte': m.albedoColor = col; m.roughness = 1; break;
    case 'rubber': m.albedoColor = tint(col, 0.32); m.sheen.color = Color3.Lerp(col, W, 0.25); m.roughness = 0.85 - g * 0.25; break;
    case 'toon': m.albedoColor = col; m.roughness = 1; break;
    case 'velvet': m.albedoColor = tint(col, 0.06); m.sheen.color = Color3.Lerp(col, W, 0.25); m.roughness = 1; break;
    case 'chrome': m.albedoColor = Color3.Lerp(col, W, 0.7); m.roughness = (1 - g) * 0.15; break;
    case 'metal': m.albedoColor = col; m.roughness = 0.08 + (1 - g) * 0.45; break;
    case 'glitter': m.albedoColor = col; m.roughness = 0.12 + (1 - g) * 0.25; break;
    case 'iridescent': m.albedoColor = Color3.Lerp(col, W, 0.55); m.roughness = (1 - g) * 0.25; break;
    case 'holo': m.albedoColor = Color3.Lerp(col, W, 0.85); m.roughness = 0.05 + (1 - g) * 0.2; break;
    case 'brushed': m.albedoColor = Color3.Lerp(col, W, 0.3); m.roughness = 0.2 + (1 - g) * 0.35; break;
    case 'pearl': m.albedoColor = Color3.Lerp(col, W, 0.35); m.roughness = 0.3 + (1 - g) * 0.35; break;
    case 'lacquer': m.albedoColor = col; m.clearCoat.tintColor = tint(col, 0.6); m.roughness = 0.35 + (1 - g) * 0.25; m.clearCoat.roughness = (1 - g) * 0.12; break;
    case 'ceramic': m.albedoColor = Color3.Lerp(col, W, 0.12); m.roughness = 0.9; m.clearCoat.roughness = (1 - g) * 0.2; break;
    case 'glass': m.albedoColor = col; m.roughness = (1 - g) * 0.12; break;
    case 'frosted': m.albedoColor = Color3.Lerp(col, W, 0.55); m.roughness = 0.45 + (1 - g) * 0.4; break;
    case 'jelly': m.albedoColor = col; m.subSurface.tintColor = col; m.roughness = (1 - g) * 0.2; break;
    case 'wax': m.albedoColor = Color3.Lerp(col, W, 0.25); m.emissiveColor = tint(col, 0.1); m.sheen.color = Color3.Lerp(col, W, 0.7); m.roughness = 0.6 - g * 0.3; break;
    case 'flesh': m.albedoColor = col; m.subSurface.tintColor = tint(col, 0.8); m.sheen.color = Color3.Lerp(col, W, 0.6); m.roughness = 0.55 - g * 0.3; m.clearCoat.roughness = 0.35 - g * 0.3; break;
    case 'oilslick': m.albedoColor = tint(col, 0.12); m.roughness = (1 - g) * 0.2; break;
    case 'image': m.albedoColor = Color3.Lerp(W, col, 0.25); m.roughness = 0.3 + (1 - g) * 0.6; break;
    case 'neon': m.albedoColor = tint(col, 0.05); m.emissiveColor = tint(col, 0.6 + g * 1.6); m.roughness = 0.35; break;
    default: m.albedoColor = col; m.roughness = 0.08 + (1 - g) * 0.4; // plastic
  }
}

// Flake map: random facet normals per jittered cell (glitter, car paint, foil).
const flakeUrls = {};
function flakeUrl(cells) {
  if (flakeUrls[cells]) return flakeUrls[cells];
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N), cs = N / cells;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ci = Math.floor(x / cs), cj = Math.floor(y / cs), a = hash(ci, cj, 3) * Math.PI * 2, t = Math.pow(hash(ci, cj, 5), 0.7) * 0.75;
    const nx = Math.cos(a) * t, ny = Math.sin(a) * t, nz = Math.sqrt(1 - t * t), i = (y * N + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (flakeUrls[cells] = c.toDataURL('image/png'));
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
  if (!kind) {
    const F = FLAKES[m.preset];
    if (F && m.detailKind !== '_flakes') { if (m.bumpTexture) m.bumpTexture.dispose(); m.bumpTexture = new Texture(flakeUrl(F.cells), m.getScene()); m.bumpTexture.uScale = m.bumpTexture.vScale = F.tile; m.bumpTexture.level = F.level; m.detailKind = '_flakes'; }
    else if (!F && m.bumpTexture) { m.bumpTexture.dispose(); m.bumpTexture = null; m.detailKind = null; }
    return;
  }
  if (m.detailKind !== kind) {
    if (m.bumpTexture) m.bumpTexture.dispose();
    m.bumpTexture = new Texture(detailUrl(kind), m.getScene()); // same url = one shared image
    m.detailKind = kind;
  }
  const t = m.bumpTexture; t.uScale = t.vScale = d.scale; t.level = d.strength * 1.5;
}
