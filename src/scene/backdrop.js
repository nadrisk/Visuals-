// Image backgrounds that build a place around the objects instead of a picture behind them.
// Any photo becomes a seamless 360° panorama: copies side by side, every other one mirrored so the
// seams match, with the sky and ground grown out of the image's own top and bottom edges. The same
// panorama is used for the sky dome (Surround), the walls and floor of a studio set (Backdrop) and
// the reflections, so shiny objects mirror the place they stand in.
import { Mesh, VertexData } from './bjs.js';

export const BUILDS = [['surround', 'Surround'], ['backdrop', 'Backdrop'], ['flat', 'Flat']];
export const BUILD_HINT = {
  surround: 'The image wraps all the way around like a sky. Turn or move the camera and you look into different parts of it.',
  backdrop: 'A curved studio wall carries the image and its floor continues it, so the objects stand inside the picture and cast shadows on it.',
  flat: 'The image fills the frame behind everything, like a poster.',
};
export const PANO_W = 2048, PANO_H = 1024;

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// soft blur that works on every browser (canvas filters do not exist on older iPhones): shrink, then grow back
function soften(src, w, h, k) {
  const a = canvas(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))), g = a.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, a.width, a.height);
  const b = canvas(Math.max(2, a.width * 4), Math.max(2, a.height * 4)), h2 = b.getContext('2d');
  h2.imageSmoothingQuality = 'high'; h2.drawImage(a, 0, 0, b.width, b.height);
  return b;
}

// The panorama: rows run from straight up (top) to straight down (bottom), the horizon in the middle.
export function buildPano(img) {
  const W = PANO_W, H = PANO_H, ia = img.width / img.height;
  // as many copies as needed so the image covers at most 80% of the height (portrait images repeat more)
  let n = 4; while ((W / n) / ia > H * 0.8) n += 2; // each copy about 90° wide: a normal lens sees most of the picture
  const cw = W / n, ch = cw / ia, top = Math.round(H * 0.5 - ch * 0.62), bot = top + ch; // horizon in the image's lower part
  const row = canvas(W, Math.ceil(ch)), r = row.getContext('2d');
  for (let i = 0; i < n; i++) {
    r.save();
    if (i % 2) { r.translate((i + 1) * cw, 0); r.scale(-1, 1); r.drawImage(img, 0, 0, cw, ch); } else r.drawImage(img, i * cw, 0, cw, ch);
    r.restore();
  }
  const out = canvas(W, H), g = out.getContext('2d');
  // grow the sky out of the top edge and the ground out of the bottom edge, then blur both a lot
  const grow = canvas(W, H), q = grow.getContext('2d');
  q.drawImage(row, 0, 0, W, 3, 0, 0, W, Math.max(1, top + 2));
  q.drawImage(row, 0, row.height - 3, W, 3, 0, bot - 2, W, H - bot + 2);
  q.drawImage(row, 0, top);
  g.drawImage(soften(grow, W, H, 1 / 48), 0, 0, W, H);
  // the image itself, faded in at its top and bottom so it melts into the grown sky and ground
  const band = canvas(W, row.height), b = band.getContext('2d');
  b.drawImage(row, 0, 0);
  const f = b.createLinearGradient(0, 0, 0, row.height), e = Math.min(0.18, 60 / row.height);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(e, '#000'); f.addColorStop(1 - e, '#000'); f.addColorStop(1, 'rgba(0,0,0,0)');
  b.globalCompositeOperation = 'destination-in'; b.fillStyle = f; b.fillRect(0, 0, W, row.height);
  g.drawImage(band, 0, top);
  return out;
}

// Average colors of the panorama: sky, middle, ground (hex), for the light, haze and floor.
export function panoColors(pano) {
  const c = canvas(8, 8), g = c.getContext('2d'); g.drawImage(pano, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data, avg = (y0, y1) => {
    const s = [0, 0, 0]; let k = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < 8; x++) { const i = (y * 8 + x) * 4; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; k++; }
    return '#' + s.map((v) => Math.round(v / k).toString(16).padStart(2, '0')).join('');
  };
  return { sky: avg(0, 3), mid: avg(3, 5), ground: avg(5, 8), all: avg(0, 8) };
}

// Draw the panorama (or the flat image) into a texture's canvas, blurred by 0..1.
export function drawBlurred(ctx, src, w, h, blur) {
  ctx.clearRect(0, 0, w, h);
  if (blur < 0.01) { ctx.drawImage(src, 0, 0, w, h); return; }
  const k = Math.max(1 / 64, Math.pow(1 - blur, 2.2) * 0.5);
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(soften(src, src.width, src.height, k), 0, 0, w, h);
}

// A surface of revolution whose texture coordinates follow the panorama as seen from an eye point
// on the axis: from the eye it looks exactly like the sky dome, but it is a real place with depth.
// profile: [[radius, height], ...] from the middle of the floor outwards and up.
export function revolve(name, scene, profile, eyeY, seg = 96) {
  const pos = [], uv = [], idx = [], nrm = [];
  profile.forEach(([r, y], i) => {
    const el = Math.atan2(y - eyeY, Math.max(1e-4, r)), v = 0.5 + el / Math.PI;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(1 - j / seg, v);
      if (i > 0 && j > 0) { const A = i * (seg + 1) + j, B = A - 1, C = A - (seg + 1), D = C - 1; idx.push(D, B, A, D, A, C); }
    }
  });
  VertexData.ComputeNormals(pos, idx, nrm);
  // normals face inwards (the camera is inside)
  for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i];
  const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv; vd.normals = nrm;
  const m = new Mesh(name, scene); vd.applyToMesh(m); m.isPickable = false;
  return m;
}
export const domeProfile = () => Array.from({ length: 33 }, (_, i) => { const a = -Math.PI / 2 + (i / 32) * Math.PI; return [Math.cos(a), Math.sin(a)]; });
// studio set, radius 1: flat floor, a soft curve up into a tall wall
export const roomProfile = () => {
  const p = [[0.001, 0]]; for (let i = 1; i <= 8; i++) p.push([i * 0.1, 0]);
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; p.push([0.8 + 0.2 * Math.sin(a), 0.2 - 0.2 * Math.cos(a)]); }
  p.push([1, 1.4]);
  return p;
};
export const ROOM_EYE = 0.12;
