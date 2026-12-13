// Scene objects and their placement rules.
// Every object is normalized (largest side = 1, centered) so Size means the same for everything.
// Placement: ground = sits exactly on the floor, plinth = sits on its own plinth, float = hovers at a
// height that can never reach the floor. Objects only turn around the vertical axis, so these
// rules are exact.
import {
  MeshBuilder, TransformNode, PBRMaterial, Color3, Vector3, Quaternion, Matrix, Texture, FilesInputStore, ImportMeshAsync, VertexBuffer,
} from './bjs.js';
import { buildText, extrudeLoops, imageLoops } from './extrude.js';
import { makeMaterial, applySurface } from './materials.js';
import { assetGet } from '../core/store.js';
import { arrayOffsets, keyState, reaction, swapState, spinAngle } from './motion.js';

const D2R = Math.PI / 180;
// Model importers are only downloaded the first time a model is used.
let loaders = null;
const loadLoaders = () => loaders || (loaders = Promise.all([
  import('@babylonjs/loaders/OBJ/index.js'), import('@babylonjs/loaders/glTF/index.js'), import('@babylonjs/loaders/STL/index.js'),
]));
const MODEL_EXT = /\.(glb|gltf|obj|stl)$/i;
export const MIN_FLOAT = 0.08; // smallest gap between a floating object and the floor
// Text letters and some models come without texture coordinates; detail maps need them.
// Box projection: each vertex uses the plane its normal faces most.
function ensureUVs(mesh, s) {
  if (mesh.isVerticesDataPresent(VertexBuffer.UVKind)) return;
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind), nor = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!pos || !nor) return;
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    const ax = Math.abs(nor[i]), ay = Math.abs(nor[i + 1]), az = Math.abs(nor[i + 2]);
    const [a, b] = ax >= ay && ax >= az ? [pos[i + 2], pos[i + 1]] : ay >= az ? [pos[i], pos[i + 2]] : [pos[i], pos[i + 1]];
    uv[j] = a * s; uv[j + 1] = b * s;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uv, false);
}
export const SHAPES = ['sphere', 'box', 'torus', 'knot', 'cylinder', 'cone', 'capsule', 'gem'];

// OBJ / STL bring "standard" materials; convert so they respond to light like everything else.
function toPBR(mat, scene) {
  if (mat && mat.getClassName() === 'PBRMaterial') return mat;
  const p = new PBRMaterial((mat ? mat.name : 'imported') + '-pbr', scene);
  p.metallic = 0; p.roughness = 0.55;
  if (mat) {
    if (mat.diffuseColor) p.albedoColor = mat.diffuseColor.clone();
    if (mat.diffuseTexture) p.albedoTexture = mat.diffuseTexture;
    if (mat.bumpTexture) p.bumpTexture = mat.bumpTexture;
    if (mat.opacityTexture) p.opacityTexture = mat.opacityTexture;
    if (mat.specularPower) p.roughness = Math.max(0.15, Math.min(0.9, 1 - Math.log2(mat.specularPower) / 10));
    p.alpha = mat.alpha ?? 1; p.backFaceCulling = mat.backFaceCulling;
  }
  return p;
}

function shapeMesh(shape, scene) {
  const M = MeshBuilder;
  switch (shape) {
    case 'box': return M.CreateBox('m', { size: 1 }, scene);
    case 'torus': { const m = M.CreateTorus('m', { diameter: 1, thickness: 0.36, tessellation: 64 }, scene); m.rotation.x = Math.PI / 2; return m; }
    case 'knot': return M.CreateTorusKnot('m', { radius: 0.42, tube: 0.14, radialSegments: 220, tubularSegments: 36 }, scene);
    case 'cylinder': return M.CreateCylinder('m', { height: 1, diameter: 0.75, tessellation: 64 }, scene);
    case 'cone': return M.CreateCylinder('m', { height: 1, diameterTop: 0, diameterBottom: 0.85, tessellation: 64 }, scene);
    case 'capsule': return M.CreateCapsule('m', { height: 1, radius: 0.27, tessellation: 32, capSubdivisions: 12 }, scene);
    case 'gem': return M.CreateIcoSphere('m', { radius: 0.6, subdivisions: 1, flat: true }, scene);
    default: return M.CreateSphere('m', { diameter: 1, segments: 64 }, scene);
  }
}

export class Objects {
  constructor(stage) {
    this.stage = stage; this.scene = stage.scene;
    this.nodes = new Map(); // id -> { root, meshes, mat, plinth, hx, hy, hz, sig, ready }
    this.onChange = () => {};
    this.errors = [];
  }

  casters() {
    const out = [];
    for (const n of this.nodes.values()) { out.push(...n.meshes); if (n.plinth) out.push(n.plinth); for (const c of n.copies || []) out.push(...c.insts); } // copies cast their own shadows
    return out;
  }

  async sync(project) {
    const ids = new Set(project.objects.map((o) => o.id));
    for (const [id, n] of this.nodes) if (!ids.has(id)) { this.dispose(n); this.nodes.delete(id); this.onChange(); }
    const jobs = [];
    for (const o of project.objects) {
      const sig = [o.kind, o.shape, o.asset, o.text, o.font, o.depth, o.spacing].join('|');
      let n = this.nodes.get(o.id);
      if (!n || n.sig !== sig) {
        if (n) this.dispose(n);
        n = { sig, ready: false, root: new TransformNode(o.id, this.scene), meshes: [], hx: 0.5, hy: 0.5, hz: 0.5 };
        this.nodes.set(o.id, n);
        jobs.push(this.build(o, n).then(() => this.onChange()).catch((e) => { this.errors.push(`${o.name}: ${e.message}`); console.warn(e); }));
      }
    }
    await Promise.all(jobs);
    for (const o of project.objects) { const n = this.nodes.get(o.id); if (n && n.ready) this.syncLook(o, n, project); }
  }

  dispose(n) {
    this.clearCopies(n);
    n.root.dispose(false, true);
    if (n.mat) n.mat.dispose();
    if (n.plinth) n.plinth.dispose();
  }

  async build(o, n) {
    const scene = this.scene;
    const pivot = new TransformNode(o.id + '-pivot', scene); pivot.parent = n.root;
    let meshes = [];
    if (o.kind === 'shape') {
      const m = shapeMesh(o.shape, scene); m.parent = pivot; meshes = [m];
    } else if (o.kind === 'model') {
      const a = await assetGet(o.asset); if (!a) throw new Error('model file missing on this device');
      FilesInputStore.FilesToLoad = {}; let main = null;
      for (const f of a.files) {
        const base = f.name.split(/[\\/]/).pop().toLowerCase();
        FilesInputStore.FilesToLoad[base] = f.blob instanceof File ? f.blob : new File([f.blob], base);
        if (!main && MODEL_EXT.test(base)) main = base;
      }
      if (!main) throw new Error('no .glb, .gltf, .obj or .stl file found');
      await loadLoaders();
      const res = await ImportMeshAsync(main, scene, { rootUrl: 'file:' });
      for (const node of [...res.meshes, ...(res.transformNodes || [])]) if (!node.parent) node.parent = pivot;
      for (const g of res.animationGroups || []) g.stop();
      meshes = res.meshes.filter((m) => m.getTotalVertices() > 0);
      for (const m of meshes) m.material = toPBR(m.material, scene);
      n.original = new Map(meshes.map((m) => [m, m.material]));
    } else if (o.kind === 'text') {
      const r = await buildText(o.id, o.text, { font: o.font, depth: o.depth, spacing: o.spacing }, scene);
      r.root.parent = pivot; meshes = r.letters.map((l) => l.mesh);
      if (!meshes.length) throw new Error('no letters to show');
    } else if (o.kind === 'extrude') {
      const a = await assetGet(o.asset); if (!a) throw new Error('image file missing on this device');
      const f = a.files[0];
      const r = await imageLoops(f.blob, /\.svg$/i.test(f.name) || (f.blob.type || '').includes('svg'));
      const m = extrudeLoops(o.id + '-ex', r.loops, o.depth, scene, r.uvBox);
      if (!m) throw new Error('no shape found in that image (it needs a transparent background)');
      const tex = new Texture(r.texCanvas.toDataURL('image/png'), scene, false, true);
      tex.hasAlpha = true; n.imageTex = tex;
      const pm = new PBRMaterial(o.id + '-img', scene); pm.albedoTexture = tex; pm.metallic = 0; pm.roughness = 0.5;
      m.material = pm; n.original = new Map([[m, pm]]);
      m.parent = pivot; meshes = [m];
    }
    for (const m of meshes) { m.metadata = { objId: o.id }; m.isPickable = true; m.receiveShadows = true; }
    // Normalize: center on the bounding box, largest side = 1.
    n.root.computeWorldMatrix(true);
    let { min, max } = n.root.getHierarchyBoundingVectors(true);
    const s = 1 / Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 1e-6);
    pivot.scaling.setAll(s);
    pivot.position = min.add(max).scale(-0.5 * s);
    n.root.computeWorldMatrix(true);
    ({ min, max } = n.root.getHierarchyBoundingVectors(true));
    n.hx = (max.x - min.x) / 2; n.hy = (max.y - min.y) / 2; n.hz = (max.z - min.z) / 2;
    for (const m of meshes) ensureUVs(m, s);
    n.meshes = meshes; n.matPreset = null; n.ready = true;
  }

  // Material + plinth; rebuilt only when the preset or placement kind changes.
  syncLook(o, n, project) {
    const preset = o.material.preset === 'original' && !n.original ? 'gloss' : o.material.preset;
    if (n.matPreset !== preset) {
      if (n.mat) { n.mat.dispose(); n.mat = null; }
      if (preset === 'original') for (const [m, mat] of n.original) m.material = mat;
      else { n.mat = makeMaterial(o.id + '-mat', preset, this.scene); for (const m of n.meshes) m.material = n.mat; }
      n.matPreset = preset;
    }
    const wantPlinth = o.place === 'plinth';
    if (wantPlinth && !n.plinth) {
      const p = MeshBuilder.CreateCylinder(o.id + '-plinth', { height: 1, diameter: 2, tessellation: 64 }, this.scene);
      p.metadata = { objId: o.id }; p.receiveShadows = true;
      p.material = this.plinthMaterial(); n.plinth = p; this.onChange();
    } else if (!wantPlinth && n.plinth) { n.plinth.dispose(); n.plinth = null; this.onChange(); }
    if (n.plinth) n.plinth.material.albedoColor = Color3.FromHexString(project.world.plinthColor);
  }
  plinthMaterial() {
    if (!this.plinthMat) {
      const m = (this.plinthMat = new PBRMaterial('plinthMat', this.scene));
      m.metallic = 0; m.roughness = 0.8;
    }
    return this.plinthMat;
  }

  // Footprint (circle on the floor) and vertical extent, for overlap checks and the floor pad.
  footprint(o, depth = 0) {
    const n = this.nodes.get(o.id);
    const hx = n ? n.hx : 0.5, hy = n ? n.hy : 0.5, hz = n ? n.hz : 0.5, s = o.size;
    const r1 = Math.hypot(hx, hz) * s * (o.place === 'plinth' ? 1.15 : 1), h = hy * 2 * s;
    const base = this.baseOf(o, depth);
    let r = r1, top = h;
    const offs = arrayOffsets(o.array, r1, h);
    if (offs.length > 1) for (const q of offs) { r = Math.max(r, Math.hypot(q.x, q.z) + r1); top = Math.max(top, q.y + h); }
    return { r, r1, offs, y0: o.place === 'float' || o.place === 'on' ? base : 0, y1: base + top, hy: hy * s, base };
  }
  // Height of an object's lowest point. 'on' = sits on top of another object.
  baseOf(o, depth = 0) {
    if (o.place === 'on') {
      const t = this.project && this.project.objects.find((x) => x.id === o.on);
      return t && depth < 8 ? this.footprint(t, depth + 1).y1 : 0;
    }
    return baseHeight(o);
  }

  // Bounds of everything visible: {C, R} for camera and lights.
  bounds(project, onlyId) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const o of project.objects) {
      if (o.hidden || (onlyId && o.id !== onlyId)) continue;
      const f = this.footprint(o);
      x0 = Math.min(x0, o.x - f.r); x1 = Math.max(x1, o.x + f.r);
      z0 = Math.min(z0, o.z - f.r); z1 = Math.max(z1, o.z + f.r);
      y0 = Math.min(y0, f.y0); y1 = Math.max(y1, f.y1);
    }
    if (x0 === Infinity) return { C: new Vector3(0, 0.5, 0), R: 1.2 };
    const C = new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return { C, R: Math.max(0.6, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2) };
  }

  // Instances for the copies of an object; rebuilt only when the number of copies changes.
  clearCopies(n) { for (const c of n.copies || []) c.node.dispose(); n.copies = []; }
  ensureCopies(n, count) {
    const want = count - 1;
    if ((n.copies || []).length === want && n.copyMeshes === n.meshes && n.copyPlinth === !!n.plinth) return;
    this.clearCopies(n); n.copyMeshes = n.meshes; n.copyPlinth = !!n.plinth;
    if (want <= 0) { this.onChange(); return; }
    // each mesh's transform relative to the object's root, so instances reproduce the hierarchy
    n.root.computeWorldMatrix(true);
    const inv = n.root.getWorldMatrix().clone().invert();
    const rel = n.meshes.map((m) => { m.computeWorldMatrix(true); return m.getWorldMatrix().multiply(inv); });
    for (let i = 0; i < want; i++) {
      const node = new TransformNode(n.root.name + '-copy' + i, this.scene), insts = [];
      n.meshes.forEach((m, j) => {
        const inst = m.createInstance(m.name + '-c' + i); inst.parent = node; inst.metadata = m.metadata; inst.isPickable = true;
        const sc = new Vector3(), q = new Quaternion(), tr = new Vector3(); rel[j].decompose(sc, q, tr);
        inst.scaling = sc; inst.rotationQuaternion = q; inst.position = tr; insts.push(inst);
      });
      const pl = n.plinth ? n.plinth.createInstance(n.plinth.name + '-c' + i) : null;
      if (pl) pl.metadata = n.plinth.metadata;
      n.copies.push({ node, insts, plinth: pl });
    }
    this.onChange(); // new copies → shadow and mirror lists
  }

  // Place everything for time t. ctx = { hits, bpm, offset } for beat reactions.
  evaluate(project, t = 0, ctx = { bpm: 120, offset: 0 }) {
    this.project = project;
    const swap = swapState(project, t, ctx);
    for (const o of project.objects) {
      const n = this.nodes.get(o.id); if (!n || !n.ready) continue;
      const f = this.footprint(o), offs = f.offs;
      this.ensureCopies(n, offs.length);
      const all = [{ node: n.root, plinth: n.plinth }, ...n.copies];
      if (o.hidden) { for (const c of all) { c.node.setEnabled(false); if (c.plinth) c.plinth.setEnabled(false); } continue; }
      const k = keyState(project, o.id, t), m = o.motion;
      let show = k.show;
      if (swap && m && m.mode === 'swap') show *= swap.on === o.id ? swap.pop : 0;
      const turn0 = o.turn + k.turn + spinAngle(m, t, ctx.bpm), a = turn0 * D2R, ca = Math.cos(a), sa = Math.sin(a);
      const ox = o.place === 'on' ? (project.objects.find((x) => x.id === o.on) || o).x : o.x;
      const oz = o.place === 'on' ? (project.objects.find((x) => x.id === o.on) || o).z : o.z;
      offs.forEach((q, i) => {
        const c = all[i]; if (!c) return;
        const r = reaction(m, t - i * (m ? m.ripple : 0), ctx);
        const sz = o.size * k.size * r.size * show;
        c.node.setEnabled(sz > 1e-3);
        if (c.plinth) c.plinth.setEnabled(show > 1e-3);
        if (sz <= 1e-3) return;
        const grow = k.size * r.size;
        const px = ox + (q.x * ca + q.z * sa) * grow, pz = oz + (-q.x * sa + q.z * ca) * grow;
        c.node.scaling.setAll(sz);
        c.node.rotation.set(0, (turn0 + q.rot + r.turn) * D2R, 0);
        c.node.position.set(px, f.base + k.lift + r.lift + q.y * grow + f.hy * k.size * r.size * show, pz);
        if (c.plinth) { c.plinth.scaling.set(f.r1, o.plinth, f.r1); c.plinth.position.set(px, o.plinth / 2, pz); }
      });
      if (n.mat) applySurface(n.mat, o.material);
    }
  }

  setHighlight(id) {
    for (const [oid, n] of this.nodes) for (const m of n.meshes) {
      m.renderOutline = oid === id; m.outlineColor = new Color3(0.18, 0.55, 0.92); m.outlineWidth = 0.012;
    }
  }
}

// Height of an object's lowest point.
export function baseHeight(o) {
  if (o.place === 'plinth') return o.plinth;
  if (o.place === 'float') return Math.max(MIN_FLOAT, o.height);
  return 0;
}

// Push objects apart so they never sit inside each other. `moving` gets moved; others stay put
// (if nothing is moving, overlapping pairs share the push).
export function separate(project, objects, moving) {
  if (project.allowOverlap) return;
  for (const o of project.objects) if (o.place === 'on') { const t = project.objects.find((x) => x.id === o.on); if (t) { o.x = t.x; o.z = t.z; } }
  const list = project.objects.filter((o) => !o.hidden && o.place !== 'on');
  const gap = 0.04;
  for (let it = 0; it < 12; it++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], fa = objects.footprint(a), fb = objects.footprint(b);
      if (fa.y1 <= fb.y0 || fb.y1 <= fa.y0) continue; // one is above the other
      let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      const need = fa.r + fb.r + gap;
      if (d >= need) continue;
      if (d < 1e-4) { dx = 1; dz = 0.3; d = Math.hypot(dx, dz); }
      const push = need - d, ux = dx / d, uz = dz / d;
      const wa = a.id === moving ? 1 : b.id === moving ? 0 : 0.5;
      a.x -= ux * push * wa; a.z -= uz * push * wa;
      b.x += ux * push * (1 - wa); b.z += uz * push * (1 - wa);
      moved = true;
    }
    if (!moved) break;
  }
  for (const o of list) { o.x = Math.round(o.x * 1000) / 1000; o.z = Math.round(o.z * 1000) / 1000; }
  for (const o of project.objects) if (o.place === 'on') { const t = project.objects.find((x) => x.id === o.on); if (t) { o.x = t.x; o.z = t.z; } }
}
