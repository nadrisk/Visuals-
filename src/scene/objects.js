// Scene objects and their placement rules.
// Every object is normalized (largest side = 1, centered) so Size means the same for everything.
// Placement: ground = sits exactly on the floor, plinth = sits on its own plinth, float = hovers at a
// height that can never reach the floor. Objects only turn around the vertical axis, so these
// rules are exact.
import {
  MeshBuilder, TransformNode, PBRMaterial, Color3, Vector3, Texture, FilesInputStore, ImportMeshAsync, VertexBuffer,
} from '@babylonjs/core';
import '@babylonjs/loaders/OBJ/index.js';
import '@babylonjs/loaders/glTF/index.js';
import '@babylonjs/loaders/STL/index.js';
import { buildText, extrudeLoops, imageLoops } from './extrude.js';
import { makeMaterial, applySurface } from './materials.js';
import { assetGet } from '../core/store.js';

const D2R = Math.PI / 180;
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
    for (const n of this.nodes.values()) { out.push(...n.meshes); if (n.plinth) out.push(n.plinth); }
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
  footprint(o) {
    const n = this.nodes.get(o.id);
    const hx = n ? n.hx : 0.5, hy = n ? n.hy : 0.5, hz = n ? n.hz : 0.5, s = o.size;
    const r = Math.hypot(hx, hz) * s;
    const base = baseHeight(o);
    return { r: o.place === 'plinth' ? r * 1.15 : r, y0: o.place === 'float' ? base : 0, y1: base + hy * 2 * s, hy: hy * s, base };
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

  evaluate(project) {
    for (const o of project.objects) {
      const n = this.nodes.get(o.id); if (!n || !n.ready) continue;
      n.root.setEnabled(!o.hidden);
      if (n.plinth) n.plinth.setEnabled(!o.hidden);
      if (o.hidden) continue;
      const f = this.footprint(o);
      n.root.scaling.setAll(o.size);
      n.root.rotation.set(0, o.turn * D2R, 0);
      n.root.position.set(o.x, f.base + f.hy, o.z);
      if (n.plinth) { n.plinth.scaling.set(f.r, o.plinth, f.r); n.plinth.position.set(o.x, o.plinth / 2, o.z); }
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
  const list = project.objects.filter((o) => !o.hidden);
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
}
