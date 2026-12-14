// Scene objects and their placement rules.
// Every object is normalized (largest side = 1, centered) so Size means the same for everything.
// Placement: ground = sits exactly on the floor, float = hovers at a height that can never reach the floor. Objects only turn around the vertical axis, so these
// rules are exact.
import {
  MeshBuilder, TransformNode, PBRMaterial, Color3, Vector3, Quaternion, Matrix, Texture, FilesInputStore, ImportMeshAsync, VertexBuffer, Plane, ShadowDepthWrapper,
} from './bjs.js';
import { buildText, extrudeLoops, imageLoops } from './extrude.js';
import { makeMaterial, applySurface, surfaceColors, RAINBOW } from './materials.js';
import { assetGet } from '../core/store.js';
import { arrayOffsets, keyState, keyValue, keyChoice, reaction, swapState, spinAngle } from './motion.js';
import { setEvolve } from './evolve.js';
import { modV, modUp, lfoMods } from './lfo.js';
import { activeArray, activeMotion, activeSlice, activeDeform, activeEcho, activeBloom } from './effects.js';
import { deformOf, deformValues, detailValues } from './deform.js';
import { memberPose } from './cluster.js';
import { paintActive, paintValues, passesOf, zonesOf } from './paint.js';
import { flowColors, along, hueTurn } from './colormotion.js';
import { sliceLayout, pieceMotion, pieceColors, slicePalette, SliceCapPlugin, MAX_PIECES, PIECE_BUDGET } from './slice.js';
import { trig } from './rhythm.js';
import { sortedCues } from './camera.js';

const D2R = Math.PI / 180;
const HL_COL = new Color3(1, 0.36, 0.58), INK = new Color3(0.04, 0.03, 0.06), WHITE = new Color3(1, 1, 1);
// Put a unit (object, copy or echo) where poses() says.
function place(node, p) {
  node.setEnabled(p.sz > 1e-3); if (!(p.sz > 1e-3)) return;
  node.scaling.setAll(p.sz); node.rotation.set(p.rx || 0, p.ry, p.rz || 0); node.position.set(p.x, p.y, p.z);
}
// Shadows are drawn with a plain shader that knows nothing of bends, spikes or slice cuts, so a
// changed shape would cast the shadow of the untouched model (a dark ghost of it). While a material
// changes the shape, its shadow is drawn with the material's own shader instead. Off otherwise: it costs more.
function shadowFollow(m, on) {
  if (on && !m.shadowDepthWrapper) m.shadowDepthWrapper = new ShadowDepthWrapper(m, m.getScene());
  else if (!on && m.shadowDepthWrapper) { m.shadowDepthWrapper.dispose(); m.shadowDepthWrapper = null; }
}
function setDeform(m, D, dv, n, bv = null, det = null) {
  const k3 = det ? det.k3 : 0, kp = det ? det.kp : 0;
  const toon = m.preset === 'toon', rb = RAINBOW[m.preset];
  shadowFollow(m, !!(m.cap || dv || bv || k3));
  if (!dv && !bv && !k3 && !kp && !toon && !rb) { if (m.deform) { m.deform.on = false; m.deform.pat = false; m.deform.toon = false; m.deform.setRainbow(null); } return; }
  const P = deformOf(m), a = ((D && D.angle) || 0) * D2R;
  P.on = !!(dv || bv || k3); P.pat = !!kp; P.toon = toon; P.setRainbow(rb ? [rb[0], rb[1], rb[2], 0] : null); P.h = [n.hx, n.hy, n.hz];
  P.p = dv ? [dv.kind, dv.amount, dv.phase, 0] : [9, 0, 0, 0]; P.dir = [Math.cos(a), Math.sin(a)];
  P.a = bv ? [bv.bass, bv.mid, bv.high, bv.petals] : [0, 0, 0, 6]; P.b = bv ? [bv.amount, bv.spin, 0, 0] : [0, 0, 0, 0];
  P.c = k3 ? [k3, det.amount, det.scale, 0] : [0, 0, 4, 0];
  if (kp) { const c = Color3.FromHexString(det.col || '#ffffff').toLinearSpace(); P.pa = [kp, det.scale, Math.min(1, det.amount), 0]; P.pc = [c.r, c.g, c.b]; }
}
// The second color of a painted detail: its own, or the next palette color.
function detailColor(project, o, cm) {
  const d = o.material.detail; let c = d && d.color;
  if (!c) { const pal = project.look.palette && project.look.palette.length > 1 ? project.look.palette : ['#ff4f9a', '#c6ff3a', '#3ad1ff']; c = pal.find((x) => x.toLowerCase() !== (o.material.color || '').toLowerCase()) || '#ffffff'; }
  return cm && cm.on('objects') ? cm(c, 'solid', 1) : c;
}
// Sound bloom: petals swell with the bass, ripples with the mids, spikes with the highs.
function bloomValues(o, t, ctx, mods) {
  const B = activeBloom(o); if (!B) return null;
  const s = ctx && ctx.bands ? ctx.bands(t) : { bass: 0.5, mid: 0.3, high: 0.2 };
  return { ...s, petals: Math.round(B.petals ?? 6), amount: Math.max(0, (B.amount ?? 0.7) + modV(mods, `obj.${o.id}.bloom`)), spin: ((t * ((ctx && ctx.bpm) || 120)) / 240) * (B.spin ?? 0.25) * Math.PI * 2 };
}
// Model importers are only downloaded the first time a model is used.
let loaders = null;
const loadLoaders = () => loaders || (loaders = Promise.all([
  import('@babylonjs/loaders/OBJ/index.js'), import('@babylonjs/loaders/glTF/index.js'), import('@babylonjs/loaders/STL/index.js'),
]));
const MODEL_EXT = /\.(glb|gltf|obj|stl)$/i;
let modelQueue = Promise.resolve();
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
export const SHAPES = ['sphere', 'box', 'torus', 'knot', 'cylinder', 'cone', 'capsule', 'gem', 'bloom'];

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
    case 'box': { const m = M.CreateBox('m', { size: 1 }, scene); m.increaseVertices(10); return m; }
    case 'torus': { const m = M.CreateTorus('m', { diameter: 1, thickness: 0.36, tessellation: 64 }, scene); m.rotation.x = Math.PI / 2; return m; }
    case 'knot': return M.CreateTorusKnot('m', { radius: 0.42, tube: 0.14, radialSegments: 220, tubularSegments: 36 }, scene);
    case 'cylinder': return M.CreateCylinder('m', { height: 1, diameter: 0.75, tessellation: 64, subdivisions: 24 }, scene);
    case 'cone': return M.CreateCylinder('m', { height: 1, diameterTop: 0, diameterBottom: 0.85, tessellation: 64, subdivisions: 24 }, scene);
    case 'capsule': return M.CreateCapsule('m', { height: 1, radius: 0.27, tessellation: 64, capSubdivisions: 16, subdivisions: 24 }, scene);
    case 'gem': { const m = M.CreateIcoSphere('m', { radius: 0.6, subdivisions: 1, flat: true }, scene); m.increaseVertices(6); return m; }
    case 'bloom': return M.CreateIcoSphere('m', { radius: 0.5, subdivisions: 24 }, scene);
    default: return M.CreateSphere('m', { diameter: 1, segments: 64 }, scene);
  }
}

export class Objects {
  constructor(stage) {
    this.stage = stage; this.scene = stage.scene;
    this.nodes = new Map(); // id -> { root, meshes, mat, hx, hy, hz, sig, ready }
    this.onChange = () => {};
    this.errors = [];
  }

  casters() {
    const out = [];
    for (const n of this.nodes.values()) { out.push(...n.meshes); for (const c of n.copies || []) out.push(...c.insts); for (const P of n.pieces || []) out.push(...P.meshes); if (n.echoSolid) for (const E of n.echoes || []) for (const u of E.units) out.push(...u.meshes); } // copies and slices cast their own shadows
    return out;
  }

  async sync(project) {
    const ids = new Set(project.objects.map((o) => o.id));
    for (const [id, n] of this.nodes) if (!ids.has(id)) { this.dispose(n); this.nodes.delete(id); this.onChange(); }
    const jobs = [];
    for (const o of project.objects) {
      const sig = [o.kind, o.shape, o.asset, o.text, o.font, o.depth, o.spacing, (o.kind === 'text' || o.kind === 'model') && !!(activeDeform(o) || activeBloom(o))].join('|');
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
    this.clearEchoes(n);
    this.clearPieces(n);
    this.clearCopies(n);
    this.clearTwin(n);
    this.clearLayers(n);
    n.root.dispose(false, true);
    for (const m of (n.cache || new Map()).values()) m.dispose(false, false);
    if (n.imgTex) n.imgTex.dispose();
  }

  async build(o, n) {
    const scene = this.scene;
    const pivot = new TransformNode(o.id + '-pivot', scene); pivot.parent = n.root;
    let meshes = [];
    if (o.kind === 'shape') {
      const m = shapeMesh(o.shape, scene); m.parent = pivot; meshes = [m];
    } else if (o.kind === 'model') {
      const a = await assetGet(o.asset); if (!a) throw new Error('model file missing on this device');
      // the loaders read files from one shared store, so models load one at a time
      const prev = modelQueue; let done, res; modelQueue = new Promise((r) => { done = r; }); await prev;
      try {
        FilesInputStore.FilesToLoad = {}; let main = null;
        for (const f of a.files) {
          const base = f.name.split(/[\\/]/).pop().toLowerCase();
          FilesInputStore.FilesToLoad[base] = f.blob instanceof File ? f.blob : new File([f.blob], base);
          if (!main && MODEL_EXT.test(base)) main = base;
        }
        if (!main) throw new Error('no .glb, .gltf, .obj or .stl file found');
        await loadLoaders();
        res = await ImportMeshAsync(main, scene, { rootUrl: 'file:' });
      } finally { done(); }
      for (const node of [...res.meshes, ...(res.transformNodes || [])]) if (!node.parent) node.parent = pivot;
      for (const g of res.animationGroups || []) g.stop();
      // Models that repeat a part (petals, bolts) load those repeats as instances, which always draw
      // with the original's material: slices, zones and surface changes would skip them and leave a
      // ghost. Make each repeat a real mesh (the shape data is still shared).
      const real = res.meshes.map((m) => {
        if (m.getClassName() !== 'InstancedMesh') return m;
        const c = m.sourceMesh.clone(m.name, m.parent, true);
        c.position.copyFrom(m.position); c.scaling.copyFrom(m.scaling); c.rotation.copyFrom(m.rotation);
        c.rotationQuaternion = m.rotationQuaternion ? m.rotationQuaternion.clone() : null;
        c.material = m.sourceMesh.material; c.isVisible = true; c.setEnabled(true);
        for (const ch of m.getChildren()) ch.parent = c;
        m.dispose(); return c;
      });
      meshes = real.filter((m) => m.getTotalVertices() > 0);
      for (const m of meshes) m.material = toPBR(m.material, scene);
      if (activeDeform(o) || activeBloom(o)) for (const m of meshes) if (m.getClassName() === 'Mesh' && m.getTotalVertices() < 3000 && m.getIndices()) m.increaseVertices(3); // low-poly models get more points to bend
      n.original = new Map(meshes.map((m) => [m, m.material]));
    } else if (o.kind === 'text') {
      const r = await buildText(o.id, o.text, { font: o.font, depth: o.depth, spacing: o.spacing }, scene);
      r.root.parent = pivot; meshes = r.letters.map((l) => l.mesh);
      if (!meshes.length) throw new Error('no letters to show');
      if (activeDeform(o) || activeBloom(o)) for (const m of meshes) m.increaseVertices(4); // more points to bend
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
    // each mesh's transform into the object's own space (deforms work there)
    n.root.computeWorldMatrix(true);
    const rinv = n.root.getWorldMatrix().clone().invert();
    for (const m of meshes) { m.computeWorldMatrix(true); const r = m.getWorldMatrix().multiply(rinv); m._dfRel = [r, r.clone().invert()]; }
    n.meshes = meshes; n.matPreset = null; n.ready = true;
  }

  // Materials: one per surface preset, kept once made, so a cue can switch surfaces instantly.
  syncLook(o, n) { this.useSurface(o, n, this.presetOf(o, n, o.material.preset)); }
  presetOf(o, n, p) { return p === 'original' && !n.original ? 'gloss' : p; }
  getMat(o, n, preset) {
    if (preset === 'original') return null;
    n.cache = n.cache || new Map();
    let m = n.cache.get(preset);
    if (!m) { m = makeMaterial(`${o.id}-${preset}`, preset, this.scene); n.cache.set(preset, m); }
    if (preset === 'image') this.ensureImage(o, n, m);
    return m;
  }
  useSurface(o, n, preset) {
    if (n.matPreset === preset) return;
    n.mat = this.getMat(o, n, preset);
    for (const m of n.meshes) m.material = n.mat || n.original.get(m);
    n.matPreset = preset;
  }
  // Image surface: the picture is loaded once from the project's files and wrapped on the object.
  ensureImage(o, n, m) {
    const want = o.material.image || null;
    if (n.imgId !== want) {
      n.imgId = want;
      if (n.imgTex) { n.imgTex.dispose(); n.imgTex = null; }
      if (want) assetGet(want).then((a) => {
        if (!a || n.imgId !== want) return;
        const url = URL.createObjectURL(a.files[0].blob);
        n.imgTex = new Texture(url, this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE, () => URL.revokeObjectURL(url));
      });
    }
    if (m.albedoTexture !== n.imgTex) m.albedoTexture = n.imgTex;
  }

  // ---- evolve: a second set of the object's meshes carrying the incoming surface ----
  clearTwin(n) { if (n.twin) { n.twin.node.dispose(false, false); for (const u of n.twin.units.slice(1)) u.node.dispose(false, false); } n.twin = null; }
  ensureTwin(o, n, units) {
    const sig = [units.length, n.meshes.length, units.map((u) => u.node.uniqueId).join(',')].join('|');
    if (n.twin && n.twin.sig === sig) return n.twin;
    this.clearTwin(n);
    const list = units.map((u, i) => {
      const node = new TransformNode(`${o.id}-twin${i}`, this.scene); node.parent = u.node;
      const meshes = n.meshes.map((m, k) => {
        let cl;
        if (i === 0) {
          const sc = new Vector3(), q = new Quaternion(), tr = new Vector3(); m._dfRel[0].decompose(sc, q, tr);
          cl = m.clone(`${m.name}-tw`, null, true); cl.scaling = sc; cl.rotationQuaternion = q; cl.position = tr; cl._dfRel = m._dfRel; cl.src = m;
        } else {
          const b = n.twinBase[k]; cl = b.createInstance(`${b.name}-tw${i}`);
          cl.scaling = b.scaling.clone(); cl.rotationQuaternion = b.rotationQuaternion.clone(); cl.position = b.position.clone();
        }
        cl.parent = node; cl.isPickable = false; cl.receiveShadows = true; cl.renderOutline = false; cl.isVisible = true;
        return cl;
      });
      if (i === 0) n.twinBase = meshes;
      return { node, meshes };
    });
    n.twin = { sig, node: list[0].node, units: list };
    return n.twin;
  }
  // Show the change from the current surface to `to` (u = 0..1), or hide it (to = null).
  evolve(o, n, units, to, u, colorMat) {
    const cur = this.matsOf(n, false);
    if (!to) {
      if (n.twin) for (const U of n.twin.units) U.node.setEnabled(false);
      for (const m of cur) setEvolve(m, null);
      n.twinMats = null; return;
    }
    const T = this.ensureTwin(o, n, units), tm = this.getMat(o, n, to);
    for (const U of T.units) U.node.setEnabled(true);
    n.twinBase.forEach((cl) => { cl.material = tm || n.original.get(cl.src); });
    if (tm) applySurface(tm, colorMat);
    n.twinMats = tm ? [tm] : [...new Set(n.original.values())];
    for (const m of cur) setEvolve(m, 1, u);
    for (const m of n.twinMats) setEvolve(m, 2, u);
  }

  // Footprint (circle on the floor) and vertical extent, for overlap checks and the floor pad.
  footprint(o, depth = 0) {
    const n = this.nodes.get(o.id);
    const hx = n ? n.hx : 0.5, hy = n ? n.hy : 0.5, hz = n ? n.hz : 0.5, s = o.size;
    const r1 = Math.hypot(hx, hz) * s, h = hy * 2 * s;
    const base = this.baseOf(o, depth);
    let r = r1, top = h;
    const offs = arrayOffsets(activeArray(o), r1, h);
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
      const S = activeSlice(o), sx = S ? sliceReach(project, o) : 0; // room for pieces that fly apart
      x0 = Math.min(x0, o.x - f.r - sx * 1.6); x1 = Math.max(x1, o.x + f.r + sx * 1.6);
      z0 = Math.min(z0, o.z - f.r - sx * 1.6); z1 = Math.max(z1, o.z + f.r + sx * 1.6);
      y0 = Math.min(y0, f.y0); y1 = Math.max(y1, f.y1 + sx * 2);
    }
    if (x0 === Infinity) return { C: new Vector3(0, 0.5, 0), R: 1.2 };
    const C = new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return { C, R: Math.max(0.6, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2) };
  }

  // Instances for the copies of an object; rebuilt only when the number of copies changes.
  clearCopies(n) { for (const c of n.copies || []) c.node.dispose(); n.copies = []; }
  ensureCopies(n, count) {
    const want = count - 1;
    if ((n.copies || []).length === want && n.copyMeshes === n.meshes) return;
    this.clearCopies(n); n.copyMeshes = n.meshes;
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
      n.copies.push({ node, insts });
    }
    this.onChange(); // new copies → shadow and mirror lists
  }

  // Place everything for time t. ctx = { hits, bpm, offset } for beat reactions.
  // Where every unit (the object and its copies) is at time t: [{ sz, x, y, z, ry }] (sz 0 = hidden).
  poses(project, o, f, t, ctx, mods) {
    const swap = swapState(project, t, ctx);
    const k = keyState(project, o.id, t), m = activeMotion(o);
    k.lift += o.lift || 0;
    if (mods) { // LFOs on this object
      k.turn += 180 * modV(mods, `obj.${o.id}.turn`); k.size *= Math.max(0.05, 1 + 0.5 * modV(mods, `obj.${o.id}.size`)); k.lift += 0.5 * modUp(mods, `obj.${o.id}.lift`);
    }
    const mp = memberPose(project, this, o, t, ctx, mods); // cluster members sit where their cluster puts them
    if (mp) { k.size *= mp.scale; }
    const tilt = mp ? [mp.rx, mp.rz] : o.tilt || null;
    let show = k.show;
    if (swap && m && m.mode === 'swap') show *= swap.on === o.id ? swap.pop : 0;
    const turn0 = o.turn + k.turn + spinAngle(m, t, ctx.bpm) + (mp ? mp.turn : 0), a = turn0 * D2R, ca = Math.cos(a), sa = Math.sin(a);
    let ox = o.place === 'on' ? (project.objects.find((x) => x.id === o.on) || o).x : o.x;
    let oz = o.place === 'on' ? (project.objects.find((x) => x.id === o.on) || o).z : o.z;
    if (mp) { ox = mp.x; oz = mp.z; }
    if (mods) { ox += 1.5 * modV(mods, `obj.${o.id}.x`); oz += 1.5 * modV(mods, `obj.${o.id}.z`); }
    return f.offs.map((q, i) => {
      const r = reaction(m, t - i * (m ? m.ripple : 0), ctx), v = q.s || 1;
      const grow = k.size * r.size, sz = o.size * grow * show * v;
      if (sz <= 1e-3) return { sz: 0 };
      const sp = grow * (r.spread || 1);
      return {
        sz, ry: (turn0 + q.rot + r.turn) * D2R, rx: tilt ? tilt[0] * D2R : 0, rz: tilt ? tilt[1] * D2R : 0,
        x: ox + (q.x * ca + q.z * sa) * sp, z: oz + (-q.x * sa + q.z * ca) * sp,
        y: (mp ? mp.y : f.base + f.hy * grow * show * v) + k.lift + r.lift + q.y * sp,
      };
    });
  }

  // Place everything for time t. ctx = { hits, bpm, offset } for beat reactions.
  evaluate(project, t = 0, ctx = { bpm: 120, offset: 0 }, mods = null) {
    this.project = project;
    for (const o of project.objects) {
      const n = this.nodes.get(o.id); if (!n || !n.ready) continue;
      const f = this.footprint(o), offs = f.offs;
      this.ensureCopies(n, offs.length);
      const all = [{ node: n.root }, ...n.copies];
      if (o.hidden) { for (const c of all) c.node.setEnabled(false); this.clearEchoes(n); continue; }
      const P = this.poses(project, o, f, t, ctx, mods);
      P.forEach((p, i) => { const c = all[i]; if (c) place(c.node, p); });
      const cm = ctx.cm, mc = o.material.color;
      n.col = cm && mc && cm.on('objects') ? cm(mc) : mc; // color motion
      const hs = modV(mods, `obj.${o.id}.hue`); if (hs && n.col) n.col = hueTurn(n.col, 0.5 * hs);
      const kc = keyChoice(project, o.id, 'surface', t, o.material.preset); // surface keyed at cues
      this.useSurface(o, n, this.presetOf(o, n, kc.v));
      if (n.matPreset === 'image') this.ensureImage(o, n, n.mat);
      const colorMat = n.col === mc ? o.material : { ...o.material, color: n.col };
      if (n.mat) applySurface(n.mat, colorMat);
      const S = activeSlice(o), to = kc.to !== undefined && !S ? this.presetOf(o, n, kc.to) : null;
      this.evolve(o, n, all.slice(0, offs.length), to && to !== n.matPreset ? to : null, kc.u, colorMat);
      if (S && !o.hidden) { this.ensurePieces(o, n, all.slice(0, offs.length)); this.placePieces(project, o, n, t, ctx, mods); } else if (n.pieces && n.pieces.length) this.clearPieces(n);
      if (paintActive(o) && !S) this.paint(project, o, n, all.slice(0, offs.length), t, ctx, mods, hs); else if (n.paintOn) this.unpaint(n);
      const D = activeDeform(o), dv = D ? deformValues(project, o, t, ctx, mods) : null, bv = bloomValues(o, t, ctx, mods);
      const det = detailValues(o, t, ctx, mods, detailColor(project, o, ctx.cm));
      for (const m of this.matsOf(n)) setDeform(m, D, dv, n, bv, det);
      // outline: pink when selected, ink for Toon; none when deformed (it can't follow the bent shape)
      const bent = D || bv || (det && det.k3), hl = this.hlIds && this.hlIds.has(o.id), ink = n.matPreset === 'toon';
      for (const m of n.meshes) {
        m.renderOutline = !bent && (hl || ink);
        if (hl) { m.outlineColor = HL_COL; m.outlineWidth = 0.012; } else if (ink) { m.outlineColor = INK; m.outlineWidth = 0.018; }
      }
      const E = activeEcho(o);
      if (E) { this.ensureEchoes(o, n, E, offs.length); this.placeEchoes(project, o, n, E, f, t, ctx, mods); } else if (n.echoes && n.echoes.length) this.clearEchoes(n);
    }
  }

  // Every material the object draws with (its surface or the model's own, and slice pieces).
  matsOf(n, all = true) {
    const out = n.mat ? [n.mat] : n.original ? [...new Set(n.original.values())] : [];
    if (!all) return out;
    for (const P of n.pieces || []) out.push(...P.mats);
    if (n.twinMats) out.push(...n.twinMats);
    if (n.layerMats) out.push(...n.layerMats);
    return out;
  }

  // ---- paint: zones with their own surfaces, patterns and gradients (see paint.js) ----
  paint(project, o, n, units, t, ctx, mods, hs) {
    const cm = ctx.cm, colorOf = (h) => { let c = cm && h && cm.on('objects') ? cm(h) : h; if (hs && c) c = hueTurn(c, 0.5 * hs); return c; };
    const zs = zonesOf(o), presets = zs.map((z, i) => (i === 0 ? n.matPreset : this.presetOf(o, n, z.preset)));
    const { list, zonePass } = passesOf(o, presets);
    const v = paintValues(project, o, t, ctx, mods, n.matPreset, colorOf, project.look && project.look.palette);
    v.zonePass = [0, 1, 2, 3].map((i) => zonePass[i] ?? 0);
    const np = list.length, extra = list.slice(1);
    if (extra.length) this.ensureLayers(o, n, units, extra); else this.clearLayers(n);
    const use = (mats, pass, zone) => {
      for (const m of mats) {
        const own = !m.preset; // a model's own material keeps its colors
        if (!own) { if (zone) applySurface(m, { ...zone, color: colorOf(zone.color) }); m.albedoColor = WHITE; }
        deformOf(m).setPaint(v, [pass, np, own ? 1 : 0, own ? 0 : 1]);
      }
    };
    use(this.matsOf(n, false), 0, null);
    const lm = [];
    (n.layers || []).forEach((L, li) => {
      const tm = this.getMat(o, n, L.preset), zone = zs[zonePass.indexOf(li + 1)] || zs[0];
      L.base.forEach((cl) => { cl.material = tm || n.original.get(cl.src); });
      const mats = tm ? [tm] : [...new Set(n.original.values())];
      use(mats, li + 1, zone); lm.push(...mats);
    });
    n.layerMats = lm; n.paintOn = true;
  }
  unpaint(n) {
    this.clearLayers(n);
    for (const m of [...(n.cache ? n.cache.values() : []), ...(n.original ? n.original.values() : [])]) if (m.deform) m.deform.setPaint(null);
    n.paintOn = false;
  }
  clearLayers(n) {
    for (const L of n.layers || []) for (const u of L.units) u.node.dispose(false, false);
    n.layers = null; n.layerSig = null; n.layerMats = null;
  }
  // A copy of the meshes per extra surface (and per copy of the object), parented like the original.
  ensureLayers(o, n, units, presets) {
    const sig = [presets.join(','), units.length, n.meshes.length, units.map((u) => u.node.uniqueId).join(',')].join('|');
    if (n.layers && n.layerSig === sig) return n.layers;
    this.clearLayers(n);
    n.layers = presets.map((preset, li) => {
      let base = null;
      const list = units.map((u, i) => {
        const node = new TransformNode(`${o.id}-L${li}-${i}`, this.scene); node.parent = u.node;
        const meshes = n.meshes.map((m, k) => {
          let cl;
          if (i === 0) {
            const sc = new Vector3(), q = new Quaternion(), tr = new Vector3(); m._dfRel[0].decompose(sc, q, tr);
            cl = m.clone(`${m.name}-L${li}`, null, true); cl.scaling = sc; cl.rotationQuaternion = q; cl.position = tr; cl._dfRel = m._dfRel; cl.src = m;
          } else {
            const b = base[k]; cl = b.createInstance(`${b.name}-${i}`);
            cl.scaling = b.scaling.clone(); cl.rotationQuaternion = b.rotationQuaternion.clone(); cl.position = b.position.clone();
          }
          cl.parent = node; cl.isPickable = false; cl.receiveShadows = true; cl.renderOutline = false; cl.isVisible = true;
          return cl;
        });
        if (i === 0) base = meshes;
        return { node, meshes };
      });
      return { preset, base, units: list };
    });
    n.layerSig = sig;
    return n.layers;
  }

  // ---- echo trail: the object (and its copies) a little earlier in time ----
  clearEchoes(n) {
    for (const E of n.echoes || []) { E.node.dispose(false, false); for (const m of E.mats) { m.bumpTexture = null; m.dispose(false, true); } }
    if (n.echoes && n.echoes.length) this.onChange();
    n.echoes = []; n.echoSig = null; n.echoSolid = false;
  }
  ensureEchoes(o, n, E, units) {
    const N = Math.max(1, Math.min(8, E.count)), U = Math.min(units, Math.max(1, Math.floor(48 / N)));
    const cut = n.pieces && n.pieces.length ? n.pieces : null; // sliced: the trail echoes the slices, not the whole object
    const sig = [N, U, E.style, n.matPreset, n.mat ? n.mat.uniqueId : 'o', n.meshes.length, cut ? n.pieceSig : ''].join('|');
    if (n.echoSig === sig) return;
    this.clearEchoes(n);
    const ghost = E.style !== 'solid', echoes = [];
    if (cut) {
      const unitsOf = [...new Set(cut.map((P) => P.unit))];
      for (let j = 0; j < N; j++) {
        const node = new TransformNode(`${o.id}-echo${j}`, this.scene), list = [];
        for (let u = 0; u < Math.min(U, unitsOf.length); u++) {
          const un = new TransformNode(`${o.id}-e${j}-u${u}`, this.scene); un.parent = node; un.rotationQuaternion = null;
          const parts = [], meshes = [];
          for (const P of cut.filter((x) => x.unit === unitsOf[u])) {
            const pn = new TransformNode(`${o.id}-e${j}-p${P.i}`, this.scene); pn.parent = un; pn.rotationQuaternion = new Quaternion();
            for (const m of P.meshes) {
              const cl = m.clone(`${m.name}-e${j}`, pn, true); // shares the slice's material, so it is cut the same way
              cl.isPickable = false; cl.receiveShadows = !ghost; cl.renderOutline = false; cl.isVisible = true; meshes.push(cl);
            }
            parts.push({ node: pn, src: P.node });
          }
          list.push({ node: un, meshes, parts });
        }
        echoes.push({ node, units: list, mats: [], cut: true });
      }
      n.echoes = echoes; n.echoSig = sig; n.echoSolid = !ghost;
      this.onChange();
      return;
    }
    for (let j = 0; j < N; j++) {
      const node = new TransformNode(`${o.id}-echo${j}`, this.scene), mats = new Map(), list = [];
      for (let u = 0; u < U; u++) {
        const un = new TransformNode(`${o.id}-e${j}-u${u}`, this.scene); un.parent = node; un.rotationQuaternion = null;
        const meshes = [];
        n.meshes.forEach((m, k) => {
          let cl;
          if (u === 0) {
            const sc = new Vector3(), q = new Quaternion(), tr = new Vector3(); m._dfRel[0].decompose(sc, q, tr);
            cl = m.clone(`${m.name}-e${j}`, null, true); cl.scaling = sc; cl.rotationQuaternion = q; cl.position = tr; cl._dfRel = m._dfRel;
            let cm = mats.get(m.material);
            if (!cm) {
              const src = m.material; cm = src.clone(src.name + '-echo' + j);
              if (cm.bumpTexture) { cm.bumpTexture.dispose(); cm.bumpTexture = null; }
              cm.preset = src.preset; cm.src = src;
              if (ghost) { cm.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; cm.alpha = 0.4; }
              mats.set(src, cm);
            }
            cl.material = cm; cl.isVisible = true;
          } else {
            const base = list[0].meshes[k]; cl = base.createInstance(`${base.name}-u${u}`);
            cl.scaling = base.scaling.clone(); cl.rotationQuaternion = base.rotationQuaternion.clone(); cl.position = base.position.clone();
          }
          cl.parent = un; cl.isPickable = false; cl.receiveShadows = !ghost; cl.renderOutline = false;
          meshes.push(cl);
        });
        list.push({ node: un, meshes });
      }
      echoes.push({ node, units: list, mats: [...mats.values()] });
    }
    n.echoes = echoes; n.echoSig = sig; n.echoSolid = !ghost;
    this.onChange();
  }
  placeEchoes(project, o, n, E, f, t, ctx, mods) {
    const N = n.echoes.length, lag = (E.lag * 60) / (ctx.bpm || 120), D = activeDeform(o);
    const loop = E.style === 'solid' ? flowColors(project) : null;
    n.echoes.forEach((Ej, j) => {
      const tj = t - (j + 1) * lag, mj = mods ? lfoMods(project, tj, ctx) : null, P = this.poses(project, o, f, tj, ctx, mj), w = 1 - (j + 1) / (N + 1);
      const shrink = 1 - E.shrink * (j + 1) / N;
      Ej.units.forEach((u, i) => {
        const p = P[i];
        if (!p || !p.sz) { u.node.setEnabled(false); return; }
        place(u.node, { ...p, sz: p.sz * shrink, y: p.y - n.hy * p.sz * (1 - shrink) });
        if (Ej.cut) {
          for (const q of u.parts) { q.node.position.copyFrom(q.src.position); q.node.rotationQuaternion.copyFrom(q.src.rotationQuaternion); q.node.scaling.copyFrom(q.src.scaling); }
          const a = E.style === 'solid' ? 1 : Math.max(0.03, 0.6 * Math.pow(w, 0.5 + 1.5 * (E.fade ?? 0.5)));
          for (const m of u.meshes) m.visibility = a;
        }
      });
      const col = loop ? along(loop, (j + 1) / (N + 1) + (E.tint || 0)) : n.col;
      const dv = D ? deformValues(project, o, tj, ctx, mj) : null, bv = bloomValues(o, tj, ctx, mj);
      for (const cm of Ej.mats) {
        if (cm.preset && cm.src === n.mat) { surfaceColors(cm, { ...o.material, color: col || o.material.color }); cm.bumpTexture = n.mat.bumpTexture; }
        if (E.style !== 'solid') cm.alpha = Math.max(0.03, 0.6 * Math.pow(w, 0.5 + 1.5 * (E.fade ?? 0.5)));
        setDeform(cm, D, dv, n, bv, detailValues(o, tj, ctx, mj, detailColor(project, o, ctx.cm)));
      }
    });
  }

  // ---- slice ----
  showOriginals(n, on) {
    for (const m of n.meshes) m.isVisible = on;
    for (const c of n.copies || []) for (const i of c.insts) i.isVisible = on;
  }
  clearPieces(n) {
    for (const P of n.pieces || []) {
      P.node.dispose(false, false);
      for (const m of P.mats) { m.bumpTexture = null; m.dispose(false, true); }
    }
    if (n.pieces && n.pieces.length) { this.showOriginals(n, true); this.onChange(); }
    n.pieces = []; n.pieceSig = null;
  }
  // One clone of the object per piece (per copy), each with its own material to clip and color.
  ensurePieces(o, n, units) {
    const S = o.slice, N = Math.max(2, Math.min(S.count, MAX_PIECES, Math.floor(PIECE_BUDGET / units.length)));
    const sig = [N, units.length, n.matPreset, n.mat ? n.mat.uniqueId : 'o', n.meshes.length, units.map((u) => u.node.uniqueId).join(',')].join('|');
    if (n.pieceSig === sig) return;
    this.clearPieces(n);
    n.root.computeWorldMatrix(true);
    const inv = n.root.getWorldMatrix().clone().invert();
    const rel = n.meshes.map((m) => { m.computeWorldMatrix(true); return m.getWorldMatrix().multiply(inv); });
    const pieces = [];
    units.forEach((u, ui) => {
      for (let i = 0; i < N; i++) {
        const node = new TransformNode(`${o.id}-u${ui}-p${i}`, this.scene); node.parent = u.node; node.rotationQuaternion = new Quaternion();
        const mats = new Map(), meshes = [];
        n.meshes.forEach((m, j) => {
          const cl = m.clone(`${m.name}-s${ui}-${i}`, null, true); cl.parent = node; cl._dfRel = m._dfRel;
          const sc = new Vector3(), q = new Quaternion(), tr = new Vector3(); rel[j].decompose(sc, q, tr);
          cl.scaling = sc; cl.rotationQuaternion = q; cl.position = tr;
          let cm = mats.get(m.material);
          if (!cm) {
            const src = m.material; cm = src.clone(src.name + '-slice');
            if (cm.bumpTexture) { cm.bumpTexture.dispose(); cm.bumpTexture = null; }
            cm.preset = src.preset; cm.src = src; cm.backFaceCulling = false; cm.cap = new SliceCapPlugin(cm);
            mats.set(src, cm);
          }
          cl.material = cm; cl.metadata = m.metadata; cl.isPickable = true; cl.receiveShadows = true; cl.renderOutline = false; cl.isVisible = true;
          meshes.push(cl);
        });
        pieces.push({ node, meshes, mats: [...mats.values()], unit: u, i });
      }
    });
    n.pieces = pieces; n.pieceSig = sig; n.pieceN = N;
    this.showOriginals(n, false);
    this.onChange();
  }
  placePieces(project, o, n, t, ctx, mods) {
    const S = o.slice, N = n.pieceN, L = sliceLayout(S, N, n.hx, n.hy, n.hz);
    const v = sliceValues(project, o, t, ctx, mods);
    const mot = pieceMotion(S, L, v, t), cols = pieceColors(S, N, n.col, slicePalette(project)), cmap = ctx.cm;
    if (cmap && cmap.on('slices')) cols.forEach((c, i) => { if (c) cols[i] = cmap(c); });
    const D2 = Math.PI / 180;
    for (const P of n.pieces) {
      const p = L[P.i], m = mot[P.i], q = Quaternion.FromEulerAngles(m.rx * D2, m.ry * D2, m.rz * D2);
      const c = p.wedge ? new Vector3(p.dir[0] * p.R * 0.5, 0, p.dir[2] * p.R * 0.5) : new Vector3(...p.axis.map((x) => (x * (p.lo + p.hi)) / 2));
      const rc = c.applyRotationQuaternion(q); // turn each piece around its own middle
      P.node.position.set(m.x + c.x - rc.x, m.y + c.y - rc.y, m.z + c.z - rc.z); P.node.rotationQuaternion.copyFrom(q);
      P.unit.node.computeWorldMatrix(true); const W = P.node.computeWorldMatrix(true);
      let a, b;
      if (p.wedge) {
        const g = S.seam * 0.04;
        a = new Plane(Math.sin(p.a0), 0, -Math.cos(p.a0), g).transform(W);
        b = new Plane(-Math.sin(p.a1), 0, Math.cos(p.a1), g).transform(W);
      } else {
        const g = S.seam * p.step * 0.25, n3 = p.axis;
        const hi = P.i === N - 1 ? p.hi + 10 : p.hi - g, lo = P.i === 0 ? p.lo - 10 : p.lo + g;
        a = new Plane(n3[0], n3[1], n3[2], -hi).transform(W);
        b = new Plane(-n3[0], -n3[1], -n3[2], lo).transform(W);
      }
      const col = cols[P.i];
      for (const cm of P.mats) {
        cm.clipPlane3 = a; cm.clipPlane4 = b;
        if (cm.preset && cm.src === n.mat) { surfaceColors(cm, { ...o.material, color: col || n.col }); cm.bumpTexture = n.mat.bumpTexture; }
        else cm.albedoColor = col ? Color3.FromHexString(col) : cm.src.albedoColor;
        cm.cap.color = Color3.FromHexString(col || n.col || '#cccccc').scale(0.82);
      }
    }
  }

  // A picked point in the object's own space (the one zones and spots use: rest pose, half-height = 1).
  localPoint(pick) {
    const m = pick.pickedMesh, src = m.sourceMesh || m, rel = src._dfRel, id = m.metadata && m.metadata.objId, n = this.nodes.get(id);
    if (!rel || !n || !pick.pickedPoint) return null;
    const local = Vector3.TransformCoordinates(pick.pickedPoint, m.getWorldMatrix().clone().invert());
    const q = Vector3.TransformCoordinates(local, rel[0]).scale(1 / Math.max(1e-4, n.hy));
    return [q.x, q.y, q.z].map((v) => Math.round(v * 1000) / 1000);
  }
  setHighlight(id) {
    const ids = new Set([id]); // a cluster highlights all its pieces
    if (this.project && id) for (const o of this.project.objects) if (o.cluster === id) ids.add(o.id);
    for (const [oid, n] of this.nodes) for (const m of [...n.meshes, ...(n.pieces || []).flatMap((P) => P.meshes)]) {
      m.renderOutline = ids.has(oid); m.outlineColor = HL_COL; m.outlineWidth = 0.012;
    }
    this.hlIds = ids;
  }
}

// Slice values at time t: keyed on cues, moved by LFOs, plus the beat burst.
export function sliceValues(project, o, t, ctx, mods) {
  const S = o.slice, cues = sortedCues(project), id = o.id;
  const mv = (k) => (mods && mods[`obj.${id}.${k}`] ? mods[`obj.${id}.${k}`].v : 0);
  let separate = keyValue(project, id, 'slice.separate', t, S.separate, cues) + mv('separate') * 0.5;
  if (S.burst > 0 && ctx) { const h = trig(ctx, S.trigger, t, false); if (h.dt < 1e8) separate += S.burst * 0.8 * h.v * Math.exp(-h.dt / 0.22); }
  return {
    separate: Math.max(0, separate),
    focus: Math.max(-1, Math.min(1, keyValue(project, id, 'slice.focus', t, S.focus, cues) + mv('focus'))),
    reach: S.reach,
    shift: keyValue(project, id, 'slice.shift', t, S.shift, cues) + mv('shift') * 0.5,
  };
}
// The most a sliced object spreads (for camera framing), in world units.
function sliceReach(project, o) {
  const S = o.slice; let m = S.separate + S.burst * 0.8;
  for (const c of project.cues) { const k = c.objs && c.objs[o.id]; if (k && 'slice.separate' in k) m = Math.max(m, k['slice.separate'] + S.burst * 0.8); }
  return Math.min(2, m) * o.size;
}

// Height of an object's lowest point.
export function baseHeight(o) {
  if (o.place === 'float') return Math.max(MIN_FLOAT, o.height);
  return 0;
}

// Push objects apart so they never sit inside each other. `moving` gets moved; others stay put
// (if nothing is moving, overlapping pairs share the push).
export function separate(project, objects, moving) {
  if (project.allowOverlap) return;
  for (const o of project.objects) if (o.place === 'on') { const t = project.objects.find((x) => x.id === o.on); if (t) { o.x = t.x; o.z = t.z; } }
  const list = project.objects.filter((o) => !o.hidden && o.place !== 'on' && !o.cluster);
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
