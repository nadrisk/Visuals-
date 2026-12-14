// Top-down map of the floor. Drag an object's circle to move it; it can't leave the floor or sit
// inside another object. Front of the scene is at the bottom; the blue wedge shows the camera.
import { el } from './dom.js';
import { live, settle, state } from '../core/state.js';
import { separate } from '../scene/objects.js';
import { clusterOf, layoutCluster } from '../scene/cluster.js';

export function floorPad(ctx) {
  const { world } = ctx, objs = world.objects;
  const c = el('canvas', { class: 'floorpad' });
  let range = 3, drag = null;

  const fitRange = () => {
    let m = 2.5;
    for (const o of state.project.objects) m = Math.max(m, Math.abs(o.x) + objs.footprint(o).r, Math.abs(o.z) + objs.footprint(o).r);
    return Math.ceil(m * 1.25 * 2) / 2;
  };
  const toPx = (x, z, W) => [W / 2 + (x / range) * (W / 2), W / 2 - (z / range) * (W / 2)];
  const toWorld = (px, py, W) => [((px - W / 2) / (W / 2)) * range, -((py - W / 2) / (W / 2)) * range];

  function draw() {
    const W = c.clientWidth || 260, dpr = 2;
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = W * dpr; }
    if (!drag) range = fitRange();
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#121217'; g.fillRect(0, 0, W, W);
    g.strokeStyle = '#1f1f27'; g.lineWidth = 1;
    for (let v = -Math.floor(range); v <= range; v += 0.5) {
      const [p] = toPx(v, 0, W), [, q] = toPx(0, v, W);
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.stroke();
      g.beginPath(); g.moveTo(0, q); g.lineTo(W, q); g.stroke();
    }
    g.strokeStyle = '#2c2c36'; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, W); g.moveTo(0, W / 2); g.lineTo(W, W / 2); g.stroke();
    g.fillStyle = '#666'; g.font = '10px system-ui'; g.textAlign = 'center'; g.fillText('FRONT', W / 2, W - 5);
    // camera wedge
    const cam = world.stage.camera.position, [cx, cy] = toPx(cam.x, cam.z, W);
    const a = Math.atan2(cy - W / 2, cx - W / 2), ex = W / 2 + Math.cos(a) * (W / 2 - 10), ey = W / 2 + Math.sin(a) * (W / 2 - 10);
    g.fillStyle = 'rgba(255,93,147,0.95)'; g.beginPath();
    g.moveTo(ex + Math.cos(a) * 8, ey + Math.sin(a) * 8);
    g.lineTo(ex + Math.cos(a + 2.6) * 9, ey + Math.sin(a + 2.6) * 9); g.lineTo(ex + Math.cos(a - 2.6) * 9, ey + Math.sin(a - 2.6) * 9); g.fill();
    for (const o of state.project.objects) {
      if (o.hidden) continue;
      const f = objs.footprint(o), [x, y] = toPx(o.x, o.z, W), r = Math.max(5, (f.r / range) * (W / 2));
      const sel = o.id === state.sel || o.cluster === state.sel;
      g.fillStyle = sel ? 'rgba(255,93,147,0.3)' : 'rgba(255,255,255,0.08)';
      g.strokeStyle = sel ? '#ff5d93' : o.place === 'float' ? '#888' : '#bbb';
      g.setLineDash(o.place === 'float' ? [3, 3] : []); g.lineWidth = sel ? 2 : 1.2;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]);
      const t = (o.turn * Math.PI) / 180;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sin(t) * r, y + Math.cos(t) * r); g.stroke();
      if (!o.cluster) { g.fillStyle = sel ? '#fff' : '#aaa'; g.font = '10px system-ui'; g.fillText(o.name.slice(0, 10), x, y - r - 3); }
    }
  }

  const hit = (e) => {
    const r = c.getBoundingClientRect(), W = r.width, [wx, wz] = toWorld(e.clientX - r.left, e.clientY - r.top, W);
    let best = null, bd = Infinity;
    for (const o of state.project.objects) {
      if (o.hidden) continue;
      const d = Math.hypot(o.x - wx, o.z - wz), f = objs.footprint(o);
      if (d < Math.max(f.r, (range * 14) / W) && d < bd) { bd = d; best = o; }
    }
    return { o: best, wx, wz };
  };
  c.addEventListener('pointerdown', (e) => {
    const h = hit(e), sel = state.project.objects.find((o) => o.id === state.sel || o.cluster === state.sel);
    if (h.o && h.o.id !== state.sel && h.o.cluster !== state.sel) { ctx.select(h.o.cluster || h.o.id); return; }
    const o = h.o || sel; if (!o) return;
    const r = c.getBoundingClientRect();
    drag = { id: o.id, ox: o.x - h.wx, oz: o.z - h.wz, W: r.width };
    if (!h.o) { drag.ox = 0; drag.oz = 0; move(e); }
    c.setPointerCapture(e.pointerId);
  });
  const move = (e) => {
    if (!drag) return;
    const r = c.getBoundingClientRect(), [wx, wz] = toWorld(e.clientX - r.left, e.clientY - r.top, drag.W);
    const lim = range * 0.95;
    live((p) => {
      const o = p.objects.find((x) => x.id === drag.id); if (!o) return;
      const nx = Math.max(-lim, Math.min(lim, wx + drag.ox)), nz = Math.max(-lim, Math.min(lim, wz + drag.oz));
      const C = clusterOf(p, o);
      if (C) { C.x += nx - o.x; C.z += nz - o.z; layoutCluster(p, objs, C); return; } // a piece drags its whole cluster
      o.x = nx; o.z = nz;
      separate(p, objs, o.id);
    });
    draw();
  };
  c.addEventListener('pointermove', move);
  c.addEventListener('pointerup', () => { if (drag) { drag = null; settle(); draw(); } });

  ctx.onTick(draw);
  requestAnimationFrame(draw);
  return c;
}
