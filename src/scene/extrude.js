// Outlines → extruded 3D meshes. Sources: font glyphs (3D text), PNG alpha (logos/artwork), SVG (rasterized then traced).
import { MeshBuilder, Mesh, Vector3, VertexBuffer, TransformNode } from '@babylonjs/core';
import earcut from 'earcut';
import { parse as parseFont } from 'opentype.js';

import antonUrl from '@fontsource/anton/files/anton-latin-400-normal.woff?url';
import orbitronUrl from '@fontsource/orbitron/files/orbitron-latin-900-normal.woff?url';
import rubikUrl from '@fontsource/rubik-mono-one/files/rubik-mono-one-latin-400-normal.woff?url';
import unboundedUrl from '@fontsource/unbounded/files/unbounded-latin-900-normal.woff?url';
import interUrl from '@fontsource/inter/files/inter-latin-900-normal.woff?url';

export const FONTS = {
  anton: { label: 'Anton (tall, bold)', url: antonUrl },
  unbounded: { label: 'Unbounded (wide)', url: unboundedUrl },
  orbitron: { label: 'Orbitron (sci-fi)', url: orbitronUrl },
  rubik: { label: 'Rubik Mono (chunky)', url: rubikUrl },
  inter: { label: 'Inter Black (clean)', url: interUrl },
};
const fontCache = new Map();
export async function loadFont(key, customBlob) {
  const k = customBlob ? 'custom:' + key : key;
  if (fontCache.has(k)) return fontCache.get(k);
  const buf = customBlob ? await customBlob.arrayBuffer() : await (await fetch((FONTS[key] || FONTS.anton).url)).arrayBuffer();
  const f = parseFont(buf); fontCache.set(k, f); return f;
}

// ---- geometry helpers ----
const area = (pts) => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]); return a / 2; };
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function simplify(pts, eps) { // Ramer–Douglas–Peucker on a closed loop
  if (pts.length < 8) return pts;
  const rdp = (a, b) => {
    let idx = -1, dmax = 0; const [x1, y1] = pts[a], [x2, y2] = pts[b]; const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > dmax) { dmax = d; idx = i; } }
    return dmax > eps ? [...rdp(a, idx).slice(0, -1), ...rdp(idx, b)] : [pts[a], pts[b]];
  };
  const mid = Math.floor(pts.length / 2);
  return [...rdp(0, mid).slice(0, -1), ...rdp(mid, pts.length - 1).slice(0, -1)];
}
// Group loops into {outer, holes[]} by containment depth (works for any winding).
function groupLoops(loops) {
  const L = loops.filter((l) => l.length >= 3 && Math.abs(area(l)) > 1e-6).map((pts) => ({ pts, a: Math.abs(area(pts)), depth: 0, parent: null }));
  L.sort((x, y) => y.a - x.a);
  for (let i = 0; i < L.length; i++) for (let j = i - 1; j >= 0; j--) {
    if (L[j].a > L[i].a && inside(L[i].pts[0], L[j].pts)) { L[i].parent = L[j]; L[i].depth = L[j].depth + 1; break; }
  }
  const groups = [];
  for (const l of L) if (l.depth % 2 === 0) groups.push({ outer: l.pts, holes: L.filter((h) => h.parent === l && h.depth % 2 === 1).map((h) => h.pts) });
  return groups;
}

// Build one extruded mesh from 2D loops (in units; y up). Front faces -Z (toward camera), depth along +Z.
export function extrudeLoops(name, loops, depth, scene, uvBox) {
  const parts = [];
  for (const g of groupLoops(loops)) {
    const ccw = (pts, want) => ((area(pts) > 0) === want ? pts : [...pts].reverse());
    const shape = ccw(g.outer, true).map(([x, y]) => new Vector3(x, 0, y));
    const holes = g.holes.map((h) => ccw(h, false).map(([x, y]) => new Vector3(x, 0, y)));
    try {
      const m = MeshBuilder.ExtrudePolygon(name, { shape, holes, depth, sideOrientation: Mesh.DOUBLESIDE }, scene, earcut);
      parts.push(m);
    } catch (e) { console.warn('extrude failed for a shape', e); }
  }
  if (!parts.length) return null;
  const mesh = parts.length > 1 ? Mesh.MergeMeshes(parts, true, true) : parts[0];
  // Stand it up: polygon plane XZ → XY, extrusion (-Y) → +Z (away from camera).
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    pos[i] = x; pos[i + 1] = z; pos[i + 2] = -y;
    if (uvBox) { uv[(i / 3) * 2] = (x - uvBox.x0) / uvBox.w; uv[(i / 3) * 2 + 1] = (z - uvBox.y0) / uvBox.h; }
  }
  mesh.setVerticesData(VertexBuffer.PositionKind, pos, true);
  if (uvBox) mesh.setVerticesData(VertexBuffer.UVKind, uv, true);
  mesh.createNormals(true);
  return mesh;
}

// ---- Fonts ----
function glyphLoops(path, step = 0.08) {
  const loops = []; let cur = [], x = 0, y = 0, sx = 0, sy = 0;
  const push = (px, py) => cur.push([px, -py]);
  for (const c of path.commands) {
    if (c.type === 'M') { if (cur.length > 2) loops.push(cur); cur = []; x = sx = c.x; y = sy = c.y; push(x, y); }
    else if (c.type === 'L') { x = c.x; y = c.y; push(x, y); }
    else if (c.type === 'Q') { const n = 6; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; push(u * u * x + 2 * u * t * c.x1 + t * t * c.x, u * u * y + 2 * u * t * c.y1 + t * t * c.y); } x = c.x; y = c.y; }
    else if (c.type === 'C') { const n = 8; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; push(u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x, u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y); } x = c.x; y = c.y; }
    else if (c.type === 'Z') { if (cur.length > 2) loops.push(cur); cur = []; x = sx; y = sy; }
  }
  if (cur.length > 2) loops.push(cur);
  // drop duplicate closing points
  return loops.map((l) => { const a = l[0], b = l[l.length - 1]; return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 ? l.slice(0, -1) : l; });
}

// Returns a TransformNode with one child node per letter (each centered, for per-letter animation).
export async function buildText(id, text, opts, scene) {
  const font = await loadFont(opts.font, opts.customFont);
  const size = 1; const depth = opts.depth;
  const root = new TransformNode(id + '-text', scene);
  const letters = [];
  let pen = 0; const spacing = opts.spacing * size;
  const lines = String(text || ' ').split('\n');
  const lineH = size * 1.15;
  let li = 0;
  for (const line of lines) {
    pen = 0;
    const glyphs = font.stringToGlyphs(line);
    const lineLetters = [];
    for (let gi = 0; gi < glyphs.length; gi++) {
      const g = glyphs[gi];
      const path = g.getPath(pen, 0, size);
      const loops = glyphLoops(path).map((l) => l.map(([x, y]) => [x, y - li * lineH]));
      const adv = (g.advanceWidth / font.unitsPerEm) * size;
      if (loops.length) {
        const mesh = extrudeLoops(id + '-L' + letters.length, loops, depth, scene);
        if (mesh) {
          mesh.computeWorldMatrix(true);
          const bb = mesh.getBoundingInfo().boundingBox;
          const c = bb.center.clone();
          const node = new TransformNode(id + '-n' + letters.length, scene);
          node.parent = root; node.position = c; mesh.parent = node; mesh.position = c.scale(-1);
          letters.push({ node, mesh, rest: c.clone() }); lineLetters.push(node);
        }
      }
      if (gi < glyphs.length - 1) pen += adv + spacing + (font.getKerningValue(g, glyphs[gi + 1]) / font.unitsPerEm) * size;
      else pen += adv;
    }
    // center the line horizontally
    for (const n of lineLetters) n.position.x -= pen / 2;
    li++;
  }
  for (const l of letters) l.rest = l.node.position.clone();
  return { root, letters };
}

// ---- Images: alpha → loops (marching squares) ----
export async function imageLoops(blob, isSvg) {
  const url = URL.createObjectURL(blob);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const MAX = 360;
  let w = img.naturalWidth || 512, h = img.naturalHeight || 512;
  if (isSvg && (!img.naturalWidth || img.naturalWidth < 256)) { const k = 512 / Math.max(w, h); w *= k; h *= k; }
  const k = Math.min(1, MAX / Math.max(w, h)); const W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
  const c = document.createElement('canvas'); c.width = W + 2; c.height = H + 2;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 1, 1, W, H);
  // keep a texture-sized copy for the front face
  const tex = document.createElement('canvas'); const tk = Math.min(1, 1024 / Math.max(w, h));
  tex.width = Math.round(w * tk); tex.height = Math.round(h * tk); tex.getContext('2d').drawImage(img, 0, 0, tex.width, tex.height);
  URL.revokeObjectURL(url);
  const data = g.getImageData(0, 0, W + 2, H + 2).data;
  const on = (x, y) => (x < 0 || y < 0 || x >= W + 2 || y >= H + 2 ? 0 : data[(y * (W + 2) + x) * 4 + 3] > 110 ? 1 : 0);
  // marching squares on cell corners; edges at midpoints
  const segs = new Map(); const key = (p) => p[0] + ',' + p[1];
  const addSeg = (a, b) => { segs.set(key(a), b); };
  for (let y = -1; y < H + 2; y++) for (let x = -1; x < W + 2; x++) {
    const tl = on(x, y), tr = on(x + 1, y), br = on(x + 1, y + 1), bl = on(x, y + 1);
    const cs = (tl << 3) | (tr << 2) | (br << 1) | bl;
    const T = [x + 0.5, y], R = [x + 1, y + 0.5], B = [x + 0.5, y + 1], Lf = [x, y + 0.5];
    const T2 = [2 * x + 1, 2 * y], R2 = [2 * x + 2, 2 * y + 1], B2 = [2 * x + 1, 2 * y + 2], L2 = [2 * x, 2 * y + 1]; // doubled ints as keys
    switch (cs) {
      case 1: addSeg(B2, L2); break; case 2: addSeg(R2, B2); break; case 3: addSeg(R2, L2); break;
      case 4: addSeg(T2, R2); break; case 5: addSeg(T2, L2); addSeg(B2, R2); break; case 6: addSeg(T2, B2); break;
      case 7: addSeg(T2, L2); break; case 8: addSeg(L2, T2); break; case 9: addSeg(B2, T2); break;
      case 10: addSeg(L2, B2); addSeg(R2, T2); break; case 11: addSeg(R2, T2); break; case 12: addSeg(L2, R2); break;
      case 13: addSeg(B2, R2); break; case 14: addSeg(L2, B2); break;
    }
  }
  const loops = []; const seen = new Set();
  for (const [k0] of segs) {
    if (seen.has(k0)) continue;
    const loop = []; let k = k0, guard = 0;
    while (k && !seen.has(k) && guard++ < 200000) {
      seen.add(k); const [px, py] = k.split(',').map(Number); loop.push([px / 2 - 1, py / 2 - 1]);
      const nx = segs.get(k); k = nx ? key(nx) : null;
    }
    if (loop.length > 8) loops.push(loop);
  }
  // to units: largest side = 1.5, centered, y up
  const s = 1.5 / Math.max(W, H);
  const out = loops.map((l) => simplify(l, 0.7).map(([x, y]) => [(x - W / 2) * s, (H / 2 - y) * s])).filter((l) => l.length >= 3 && Math.abs(area(l)) > 4 * s * s);
  return { loops: out, uvBox: { x0: -W / 2 * s, y0: -H / 2 * s, w: W * s, h: H * s }, texCanvas: tex };
}
