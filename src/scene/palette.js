// Color palettes: a few built-in sets, or five colors pulled from any image. Applying one colors
// the objects, background, floor and light emitters in one step (and can be undone).
export const PALETTES = {
  sorbet: { label: 'Sorbet', colors: ['#ffb3c7', '#ffd8a8', '#b8e0ff', '#7d6bd8', '#241c3a'] },
  lagoon: { label: 'Lagoon', colors: ['#d9fff4', '#5fe0c8', '#1c8fa8', '#0e3a5c', '#071526'] },
  ember: { label: 'Ember', colors: ['#ffe0b0', '#ff8a3d', '#e0304a', '#5a0f2e', '#140810'] },
  lilac: { label: 'Chrome Lilac', colors: ['#f4f0ff', '#c9b8ff', '#8e8bb0', '#3e3a52', '#121118'] },
  moss: { label: 'Moss', colors: ['#f0ecd8', '#b9c47a', '#5c7a3a', '#26361f', '#0d120b'] },
  night: { label: 'Night Neon', colors: ['#ff3fb0', '#2de2ff', '#9b5cff', '#1a0f3a', '#06040d'] },
  sand: { label: 'Sand', colors: ['#fbf5ea', '#e7d3b5', '#c49a74', '#6e4f3a', '#231a14'] },
  mono: { label: 'Graphite', colors: ['#f2f2f2', '#b5b5b8', '#6c6c72', '#2c2c31', '#0c0c0e'] },
};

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
