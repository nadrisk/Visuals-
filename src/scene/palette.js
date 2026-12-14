// Color palettes: built-in sets in two groups, your own saved ones, or five colors pulled from any
// image. Applying one colors the objects, background, floor and light emitters in one step.
const P = (label, colors) => ({ label, colors });
// Colors sampled from stills of Zawada's work (parades, posters, mushrooms, jungles), five each with
// a dark one for the background. Named by what they look like, not by the work.
const ZAWADA = {
  zParade: P('Parade Green', ['#e2d4ae', '#3a7d26', '#a33e2c', '#9a8030', '#14100f']),
  zRose: P('Rose Parade', ['#dca2b2', '#7a2a48', '#c85a30', '#a88f30', '#1a1210']),
  zPuppet: P('Puppet Night', ['#d49488', '#8a3a70', '#3a44b8', '#7a3418', '#0e1830']),
  zOrchid: P('Orchid Dusk', ['#dab0d8', '#6048b8', '#b070a8', '#6a3a70', '#200e40']),
  zMint: P('Mint Velvet', ['#8ecac0', '#6a50c0', '#b05060', '#408a80', '#200a3a']),
  zMustard: P('Mustard Indigo', ['#e0d050', '#307028', '#c08838', '#4448b0', '#1a1a38']),
  zLemon: P('Lemon Coral', ['#e2da58', '#a83a20', '#90c070', '#d07060', '#0e1838']),
  zUltra: P('Lime Ultramarine', ['#dcd458', '#80c870', '#c85a28', '#3e1290', '#102010']),
  zLilac: P('Lilac Moss', ['#c4aad4', '#489838', '#5cc05a', '#a83c20', '#0e2010']),
  zFern: P('Fern Rust', ['#e4dcc0', '#5cc050', '#3a8a3a', '#c05a2a', '#10200e']),
  zCandy: P('Candy Magenta', ['#e4b2d2', '#68c070', '#b840a0', '#a83030', '#200e0a']),
  zBlush: P('Blush Olive', ['#ecdcd0', '#b04850', '#d07080', '#5e7030', '#1c3858']),
  zLime: P('Lime Brick', ['#d2c2a0', '#a82a1a', '#84d454', '#8a7430', '#1a2060']),
  zTeal: P('Teal Flame', ['#d2c0a0', '#80d858', '#c04c22', '#3e9070', '#1a0a40']),
  zPastel: P('Gallery Pastel', ['#c4e4d4', '#d8d458', '#3064b8', '#a08840', '#0a080a']),
  zSky: P('Sky Butter', ['#e4e080', '#2c54a8', '#54a8d8', '#a8a050', '#0a0808']),
  zConcrete: P('Museum Concrete', ['#e0d2b4', '#c8b898', '#8a8068', '#5a5040', '#1c1814']),
  zFire: P('Museum Fire', ['#e0d0b0', '#e8a838', '#c86020', '#807040', '#1c1414']),
  zMushroom: P('Mushroom Pink', ['#f6cce6', '#e8a8d8', '#b06090', '#b0cc98', '#24202c']),
  zSpore: P('Spore Glow', ['#f6ccea', '#8a3070', '#e8a0d0', '#50d4d4', '#1e3460']),
  zHiviz: P('Hi-Viz', ['#faeac0', '#f03028', '#f4aa00', '#c0e868', '#3a1a10']),
  zToy: P('Toy Candy', ['#fef2cc', '#f040a0', '#ff8a30', '#ffe860', '#123010']),
  zSafety: P('Safety Orange', ['#ffe2c4', '#e01a1a', '#ff9050', '#f0d030', '#2a140c']),
  zArcade: P('Arcade', ['#f8ecc0', '#ff3838', '#90b840', '#ffd030', '#0a2a40']),
  zPoster: P('Poster Teal', ['#60ccaa', '#f03020', '#c02040', '#e090a0', '#383878']),
  zPosterN: P('Poster Night', ['#aad2c2', '#f03020', '#e090a0', '#a420a4', '#182050']),
  zJungle: P('Jungle Red', ['#bcbc8a', '#405010', '#c81c20', '#709060', '#0a160c']),
  zParrot: P('Parrot', ['#eaaabb', '#c4a440', '#286028', '#a80000', '#0a1a0c']),
  zCanopy: P('Canopy', ['#e2da9a', '#8a9a50', '#d42a10', '#5a6010', '#0a160c']),
};
const CLASSIC = {
  sorbet: P('Sorbet', ['#ffb3c7', '#ffd8a8', '#b8e0ff', '#7d6bd8', '#241c3a']),
  lagoon: P('Lagoon', ['#d9fff4', '#5fe0c8', '#1c8fa8', '#0e3a5c', '#071526']),
  ember: P('Ember', ['#ffe0b0', '#ff8a3d', '#e0304a', '#5a0f2e', '#140810']),
  lilac: P('Chrome Lilac', ['#f4f0ff', '#c9b8ff', '#8e8bb0', '#3e3a52', '#121118']),
  moss: P('Moss', ['#f0ecd8', '#b9c47a', '#5c7a3a', '#26361f', '#0d120b']),
  night: P('Night Neon', ['#ff3fb0', '#2de2ff', '#9b5cff', '#1a0f3a', '#06040d']),
  sand: P('Sand', ['#fbf5ea', '#e7d3b5', '#c49a74', '#6e4f3a', '#231a14']),
  mono: P('Graphite', ['#f2f2f2', '#b5b5b8', '#6c6c72', '#2c2c31', '#0c0c0e']),
};
export const PALETTE_GROUPS = [['zawada', 'Zawada-inspired', ZAWADA], ['classic', 'Classic', CLASSIC]];
export const PALETTES = { ...ZAWADA, ...CLASSIC };

// Your own palettes live on this device (the project keeps the palette it uses either way).
const MINE_KEY = 'nv-palettes';
export function myPalettes() { try { return JSON.parse(localStorage.getItem(MINE_KEY)) || []; } catch { return []; } }
const saveMine = (list) => { try { localStorage.setItem(MINE_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ } };
export function addMyPalette(colors, label) {
  const list = myPalettes(), same = list.find((m) => m.colors.join() === colors.join());
  if (same) return same;
  const m = { id: 'm' + Math.random().toString(36).slice(2, 8), label: label || `Mine ${list.length + 1}`, colors };
  saveMine([...list, m]); return m;
}
export const removeMyPalette = (id) => saveMine(myPalettes().filter((m) => m.id !== id));
// Which group and key the project's current palette comes from, if any.
export function findPalette(colors) {
  if (!colors) return null;
  const j = colors.join();
  for (const [g, , items] of PALETTE_GROUPS) for (const k in items) if (items[k].colors.join() === j) return { group: g, key: k, label: items[k].label };
  const m = myPalettes().find((x) => x.colors.join() === j);
  return m ? { group: 'mine', key: m.id, label: m.label } : { group: null, key: null, label: 'from image' };
}

const toRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const lum = (h) => { const [r, g, b] = toRGB(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (h) => { const c = toRGB(h), mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0; };
const mix = (a, b, t) => { const x = toRGB(a), y = toRGB(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };

export const swatchCSS = (cols) => `linear-gradient(90deg,${cols.map((c, i) => `${c} ${(i / cols.length) * 100}% ${((i + 1) / cols.length) * 100}%`).join(',')})`;

// Five representative colors from an image: k-means on a small copy, sorted light → dark.
export async function paletteFromImage(file) {
  const bmp = await createImageBitmap(file);
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i] / 255, d[i + 1] / 255, d[i + 2] / 255]);
  if (!px.length) throw new Error('no visible pixels in that image');
  const K = 5;
  // seeds spread by brightness so dark backgrounds and bright accents both get a center
  const sorted = [...px].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  let cent = Array.from({ length: K }, (_, k) => [...sorted[Math.floor(((k + 0.5) / K) * sorted.length)]]);
  for (let it = 0; it < 12; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let best = 0, bd = 1e9;
      cent.forEach((q, k) => { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; best = k; } });
      const s = sum[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    cent = cent.map((q, k) => (sum[k][3] ? sum[k].slice(0, 3).map((v) => v / sum[k][3]) : q));
  }
  return cent.map(toHex).sort((a, b) => lum(b) - lum(a));
}

// Darkest colors go to the background and floor, the most colorful ones to objects and lights.
export function applyPalette(p, colors) {
  const byLum = [...colors].sort((a, b) => lum(a) - lum(b));
  const bySat = [...colors].sort((a, b) => sat(b) + lum(b) * 0.3 - (sat(a) + lum(a) * 0.3));
  const dark = byLum[0], dark2 = byLum[1];
  p.world.bgBottom = mix(dark, '#000000', 0.35);
  p.world.bgTop = dark2;
  p.world.floorColor = mix(dark, '#000000', 0.2);
  const accents = bySat.filter((c) => c !== dark).slice(0, 3);
  p.objects.forEach((o, i) => { if (o.material) o.material.color = accents[i % accents.length]; });
  const light = byLum[byLum.length - 1];
  const lights = [...new Set([...accents, accents.includes(light) ? '#ffffff' : light])].map((c) => mix(c, '#ffffff', 0.15));
  (p.emitters || []).forEach((e, i) => { e.color = lights[i % lights.length]; });
  p.look.palette = colors;
}
