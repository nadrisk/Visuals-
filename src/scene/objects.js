// Scene objects: primitives, imported models, image cards. Placement guardrails live here:
// grounded objects always sit exactly on the floor; floating objects can never dip below it.
import {
  MeshBuilder, TransformNode, PBRMaterial, Color3, Vector3, Texture, DynamicTexture, FilesInputStore, ImportMeshAsync,
} from '@babylonjs/core';
import '@babylonjs/loaders/OBJ/index.js';
import '@babylonjs/loaders/glTF/index.js';
import '@babylonjs/loaders/STL/index.js';
import { pv, OBJECT_PARAMS, MATERIAL_PARAMS } from '../core/params.js';
import { evalMotion } from './motion.js';
import { assetGet } from '../core/store.js';
import { audio } from '../core/audio.js';

const D2R = Math.PI / 180;
const MODEL_EXT = /\.(glb|gltf|obj|stl)$/i;

let stoneTex = null;
function stoneTexture(scene) {
  if (stoneTex) return stoneTex;
  const N = 256; const t = new DynamicTexture('stone', { width: N, height: N }, scene, true);
  const ctx = t.getContext(); const img = ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N, y = (i / N) | 0;
    const v = 150 + 60 * Math.sin(x * 0.07 + Math.sin(y * 0.05) * 3) * Math.sin(y * 0.09 + x * 0.013) + (Math.random() - 0.5) * 70;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, v)); img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); t.update(); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  return (stoneTex = t);
}

const texCache = new Map();
async function loadTexture(scene, assetId) {
  if (texCache.has(assetId)) return texCache.get(assetId);
  const a = await assetGet(assetId); if (!a) return null;
  const url = URL.createObjectURL(a.files[0].blob);
  const tex = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.hasAlpha = /\.png$/i.test(a.files[0].name);
  texCache.set(assetId, tex);
  return tex;
}

// OBJ / STL come with "standard" materials; convert them so they react to lights and reflections
// exactly like everything else (keeps colors and textures).
const converted = new Map();
function toPBR(mat, scene) {
  if (mat && mat.getClassName() === 'PBRMaterial') return mat;
  if (mat && converted.has(mat)) return converted.get(mat);
  const p = new PBRMaterial((mat ? mat.name : 'imported') + '-pbr', scene);
  p.metallic = 0; p.roughness = 0.55;
  if (mat) {
    if (mat.diffuseColor) p.albedoColor = mat.diffuseColor.clone();
    if (mat.diffuseTexture) p.albedoTexture = mat.diffuseTexture;
    if (mat.bumpTexture) p.bumpTexture = mat.bumpTexture;
    if (mat.opacityTexture) p.opacityTexture = mat.opacityTexture;
    if (mat.emissiveTexture) p.emissiveTexture = mat.emissiveTexture;
    if (mat.emissiveColor) p.emissiveColor = mat.emissiveColor.clone();
    p.alpha = mat.alpha ?? 1;
    if (mat.specularPower) p.roughness = Math.max(0.15, Math.min(0.9, 1 - Math.log2(mat.specularPower) / 10));
    p.backFaceCulling = mat.backFaceCulling;
    converted.set(mat, p);
  }
  return p;
}

export class Objects {
  constructor(stage) {
    this.stage = stage; this.scene = stage.scene;
    this.nodes = new Map(); // id -> {root, pivot, meshes, mat, hh, r, sig, msig, ready}
    this.selected = null;
    this.onStructure = () => {};
  }

  casters() { const out = []; for (const n of this.nodes.values()) out.push(...n.meshes); return out; }

  async sync(project) {
    const ids = new Set(project.objects.map((o) => o.id));
    for (const [id, n] of this.nodes) if (!ids.has(id)) { n.root.dispose(false, true); this.nodes.delete(id); this.onStructure(); }
    const jobs = [];
    for (const o of project.objects) {
      const sig = [o.kind, o.shape, o.asset].join('|');
      const msig = [o.material.preset, o.material.color, o.material.tex].join('|');
      let n = this.nodes.get(o.id);
      if (!n || n.sig !== sig) {
        if (n) n.root.dispose(false, true);
        n = { sig, msig: null, ready: false, root: new TransformNode(o.id, this.scene), meshes: [] };
        this.nodes.set(o.id, n);
        jobs.push(this.build(o, n).then(() => this.applyMaterial(o, n)).then(() => this.onStructure()));
      } else if (n.ready && n.msig !== msig) jobs.push(this.applyMaterial(o, n));
    }
    await Promise.all(jobs);
  }

  async build(o, n) {
    const scene = this.scene;
    const pivot = new TransformNode(o.id + '-pivot', scene);
    pivot.parent = n.root; n.pivot = pivot;
    let meshes = [];
    if (o.kind === 'primitive') {
      const M = MeshBuilder; let m;
      switch (o.shape) {
        case 'box': m = M.CreateBox('m', { size: 1 }, scene); break;
        case 'torus': m = M.CreateTorus('m', { diameter: 1.1, thickness: 0.38, tessellation: 64 }, scene); m.rotation.x = Math.PI / 2; break;
        case 'knot': m = M.CreateTorusKnot('m', { radius: 0.42, tube: 0.14, radialSegments: 200, tubularSegments: 32 }, scene); break;
        case 'cylinder': m = M.CreateCylinder('m', { height: 1.1, diameter: 0.8, tessellation: 48 }, scene); break;
        case 'cone': m = M.CreateCylinder('m', { height: 1.2, diameterTop: 0, diameterBottom: 0.9, tessellation: 48 }, scene); break;
        case 'capsule': m = M.CreateCapsule('m', { height: 1.3, radius: 0.32, tessellation: 32 }, scene); break;
        case 'ico': m = M.CreateIcoSphere('m', { radius: 0.65, subdivisions: 1, flat: true }, scene); break;
        case 'plane': m = M.CreatePlane('m', { width: 1.2, height: 1.2, sideOrientation: 2 }, scene); break;
        default: m = M.CreateSphere('m', { diameter: 1.1, segments: 48 }, scene);
      }
      m.parent = pivot; meshes = [m];
    } else if (o.kind === 'model') {
      const a = await assetGet(o.asset);
      if (!a) throw new Error('Model file missing on this device');
      FilesInputStore.FilesToLoad = {};
      let main = null;
      for (const f of a.files) {
        const base = f.name.split(/[\\/]/).pop().toLowerCase();
        const file = f.blob instanceof File ? f.blob : new File([f.blob], base);
        FilesInputStore.FilesToLoad[base] = file;
        if (!main && MODEL_EXT.test(base)) main = base;
      }
      if (!main) throw new Error('No .glb, .gltf, .obj or .stl file found');
      const res = await ImportMeshAsync(main, scene, { rootUrl: 'file:' });
      for (const node of [...res.meshes, ...(res.transformNodes || [])]) if (!node.parent) node.parent = pivot;
      meshes = res.meshes.filter((m) => m.getTotalVertices() > 0);
      for (const g of res.animationGroups || []) g.stop();
      for (const m of meshes) m.material = toPBR(m.material, scene);
      // Normalize size: largest side = 1.5 units.
      pivot.computeWorldMatrix(true);
      const { min, max } = pivot.getHierarchyBoundingVectors(true);
      const dim = max.subtract(min); const s = 1.5 / Math.max(dim.x, dim.y, dim.z, 1e-6);
      pivot.scaling.setAll(s);
    }
    for (const m of meshes) { m.metadata = { objId: o.id }; m.isPickable = true; m.receiveShadows = true; }
    n.meshes = meshes;
    // Center the object on its root so rotations happen around its middle.
    n.root.position.setAll(0); n.root.rotation.setAll(0); n.root.scaling.setAll(1);
    pivot.position.setAll(0);
    n.root.computeWorldMatrix(true);
    const { min, max } = n.root.getHierarchyBoundingVectors(true);
    const c = min.add(max).scale(0.5);
    pivot.position = c.scale(-1);
    n.hh = (max.y - min.y) / 2; n.r = max.subtract(min).length() / 2;
    n.ready = true;
  }

  async applyMaterial(o, n) {
    const mo = o.material;
    n.msig = [mo.preset, mo.color, mo.tex].join('|');
    if (n.mat) { n.mat.dispose(); n.mat = null; }
    if (mo.preset === 'original' && o.kind === 'model') return;
    const scene = this.scene; const m = new PBRMaterial(o.id + '-mat', scene);
    const col = Color3.FromHexString(mo.color);
    m.albedoColor = col; m.metallic = 0; m.roughness = mo.rough;
    switch (mo.preset) {
      case 'chrome': case 'gold': case 'copper': m.metallic = 1; break;
      case 'brushed': m.metallic = 1; m.anisotropy.isEnabled = true; m.anisotropy.intensity = 0.8; break;
      case 'iridescent': m.metallic = 1; m.iridescence.isEnabled = true; m.iridescence.intensity = 1;
        m.iridescence.indexOfRefraction = 1.3; m.iridescence.minimumThickness = 120; m.iridescence.maximumThickness = 520; break;
      case 'glass': m.subSurface.isRefractionEnabled = true; m.subSurface.refractionIntensity = 1;
        m.subSurface.indexOfRefraction = 1.5; m.subSurface.tintColor = col; break;
      case 'jelly': m.subSurface.isRefractionEnabled = true; m.subSurface.refractionIntensity = 0.8; m.subSurface.indexOfRefraction = 1.2;
        m.subSurface.tintColor = col; m.subSurface.tintColorAtDistance = 0.6; m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = 0.8; break;
      case 'ceramic': m.clearCoat.isEnabled = true; m.clearCoat.roughness = 0.04; break;
      case 'stone': m.albedoTexture = stoneTexture(scene); break;
      case 'neon': m.albedoColor = col.scale(0.15); break;
      case 'wire': m.wireframe = true; m.unlit = true; m.albedoColor = Color3.Black(); break;
    }
    if (mo.tex) {
      const tex = await loadTexture(scene, mo.tex);
      if (tex) { m.albedoTexture = tex; m.albedoColor = Color3.White(); if (tex.hasAlpha) { m.useAlphaFromAlbedoTexture = true; m.transparencyMode = 1; } }
    }
    n.mat = m; n.baseColor = col;
    for (const mesh of n.meshes) mesh.material = m;
  }

  // Stable framing bounds (ignores animation so cameras don't "breathe").
  bounds(project) {
    let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity), any = false;
    for (const o of project.objects) {
      const n = this.nodes.get(o.id); if (!n || !n.ready) continue;
      const s = pv(o, 'size', OBJECT_PARAMS);
      const r = n.r * s; const cy = o.mode === 'floating' ? pv(o, 'height', OBJECT_PARAMS) + n.hh * s : n.hh * s;
      const c = new Vector3(pv(o, 'x', OBJECT_PARAMS), cy, pv(o, 'z', OBJECT_PARAMS));
      min = Vector3.Minimize(min, c.subtract(new Vector3(r, r, r)));
      max = Vector3.Maximize(max, c.add(new Vector3(r, r, r))); any = true;
    }
    if (!any) return { C: new Vector3(0, 0.6, 0), R: 1.5 };
    const C = min.add(max).scale(0.5);
    return { C, R: Math.max(1, max.subtract(min).length() / 2) };
  }

  liveSphere(id) {
    const n = this.nodes.get(id); if (!n || !n.ready) return null;
    return { c: n.root.getAbsolutePosition().clone(), r: n.r * Math.max(n.root.scaling.x, n.root.scaling.y, n.root.scaling.z) };
  }

  evaluate(project, t) {
    const dur = project.duration;
    for (const o of project.objects) {
      const n = this.nodes.get(o.id); if (!n || !n.ready) continue;
      const mo = evalMotion(o, t, dur);
      n.root.setEnabled(mo.visible);
      if (!mo.visible) continue;
      const P = (k) => pv(o, k, OBJECT_PARAMS, t);
      const s = P('size') * mo.s;
      n.root.scaling.set(s * mo.sx, s * mo.sy, s * mo.sz);
      let ry = P('turn') * D2R + mo.ry, rx = mo.rx, rz = mo.rz;
      let y;
      const floating = o.mode === 'floating';
      if (floating) {
        const period = Math.max(0.05, (o.bobRate * 60) / audio.bpm);
        const ph = (t / period) * Math.PI * 2;
        ry += P('spin') * D2R * t;
        const tilt = P('tilt') * D2R;
        rx += tilt * Math.sin(ph * 0.5 + 1.1); rz += tilt * Math.sin(ph * 0.5);
        y = P('height') + n.hh * s + P('bob') * 0.5 * Math.sin(ph) + mo.dy;
      } else y = 0;
      n.root.rotation.set(rx, ry, rz);
      n.root.position.set(P('x') + mo.dx, y, P('z') + mo.dz);
      // Guardrail: measure the real lowest point and correct.
      n.root.computeWorldMatrix(true);
      const minY = n.root.getHierarchyBoundingVectors(true).min.y;
      if (!floating) n.root.position.y += (0 + mo.dy) - minY; // sit on the floor (+ bounce/drop offsets)
      else if (minY < 0.02) n.root.position.y += 0.02 - minY;
      for (const m of n.meshes) m.visibility = mo.alpha;
      if (n.mat) {
        const mat = o.material;
        n.mat.roughness = pv(mat, 'rough', MATERIAL_PARAMS, t);
        const glow = pv(mat, 'glow', MATERIAL_PARAMS, t);
        n.mat.emissiveColor = n.baseColor.scale(glow * (mat.preset === 'neon' || mat.preset === 'wire' ? 2.5 : 1.2));
      }
    }
  }

  setHighlight(id, on = true) {
    this.selected = id;
    for (const [oid, n] of this.nodes) for (const m of n.meshes) {
      m.renderOutline = on && oid === id; m.outlineColor = new Color3(1, 0.24, 0.6); m.outlineWidth = 0.015;
    }
  }
}
