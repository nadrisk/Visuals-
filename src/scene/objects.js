// Scene objects: primitives, imported models, image cards. Placement guardrails live here:
// grounded objects always sit exactly on the floor; floating objects can never dip below it.
import {
  MeshBuilder, TransformNode, Matrix, Quaternion, PBRMaterial, Color3, Vector3, Texture, DynamicTexture, FilesInputStore, ImportMeshAsync,
} from '@babylonjs/core';
import '@babylonjs/loaders/OBJ/index.js';
import '@babylonjs/loaders/glTF/index.js';
import '@babylonjs/loaders/STL/index.js';
import { pv, OBJECT_PARAMS, MATERIAL_PARAMS, ARRAY_PARAMS } from '../core/params.js';
import { evalMotion } from './motion.js';
import { buildText, extrudeLoops, imageLoops } from './extrude.js';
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

// ---- Instancing (copies) ----
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const arrayOn = (o) => o.array && o.array.type && o.array.type !== 'none';
// Offsets (x, y, z) relative to the object's base spot, plus per-copy random turn / size.
function arrayLayout(o, t) {
  const A = o.array, N = Math.round(A.count), sp = pv(A, 'spacing', ARRAY_PARAMS, t), r = rng(A.seed || 1);
  const out = []; const floating = o.mode === 'floating';
  for (let i = 0; i < N; i++) {
    let x = 0, y = 0, z = 0, face = 0;
    switch (A.type) {
      case 'line': x = (i - (N - 1) / 2) * sp; break;
      case 'grid': { const c = Math.ceil(Math.sqrt(N)), rows = Math.ceil(N / c); x = ((i % c) - (c - 1) / 2) * sp; z = (Math.floor(i / c) - (rows - 1) / 2) * sp; break; }
      case 'ring': { const R = Math.max(sp, (sp * N) / (2 * Math.PI)), a = (i / N) * Math.PI * 2; x = R * Math.sin(a); z = R * Math.cos(a); face = a; break; }
      case 'spiral':
        if (floating) { const a = i * 0.55, R = sp * 1.2; x = R * Math.sin(a); z = R * Math.cos(a); y = i * sp * 0.22; face = a; }
        else { const a = i * 2.39996, R = sp * 0.55 * Math.sqrt(i + 0.5); x = R * Math.sin(a); z = R * Math.cos(a); face = a; }
        break;
      case 'scatter': { const R = sp * Math.sqrt(N) * 0.55, a = r() * Math.PI * 2, d = R * Math.sqrt(r()); x = d * Math.sin(a); z = d * Math.cos(a); break; }
      case 'cloud': { const R = sp * Math.cbrt(N) * 0.6; let px, py, pz; do { px = r() * 2 - 1; py = r() * 2 - 1; pz = r() * 2 - 1; } while (px * px + py * py + pz * pz > 1);
        x = px * R; z = pz * R; y = floating ? (py + 1) * R : 0; break; }
    }
    out.push({ x, y, z, face, turn: (r() * 2 - 1) * Math.PI * A.randTurn, size: 1 + (r() * 2 - 1) * 0.6 * A.randSize, tumble: [r() * 6.28, r() * 6.28] });
  }
  return out;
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
      const sig = [o.kind, o.shape, o.asset, o.text, o.font, o.fontAsset, o.depth, o.spacing].join('|');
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
    else if (o.kind === 'text') {
      let custom = null;
      if (o.font === 'custom' && o.fontAsset) { const fa = await assetGet(o.fontAsset); custom = fa && fa.files[0].blob; }
      const r = await buildText(o.id, o.text, { font: o.font, customFont: custom, depth: o.depth ?? 0.25, spacing: o.spacing ?? 0.04 }, scene);
      r.root.parent = pivot; meshes = r.letters.map((l) => l.mesh); n.letters = r.letters;
      if (!meshes.length) throw new Error('No letters to show');
    } else if (o.kind === 'extrude') {
      const a = await assetGet(o.asset);
      if (!a) throw new Error('Image file missing on this device');
      const f = a.files[0];
      const r = await imageLoops(f.blob, /\.svg$/i.test(f.name) || (f.blob.type || '').includes('svg'));
      const m = extrudeLoops(o.id + '-ex', r.loops, o.depth ?? 0.2, scene, r.uvBox);
      if (!m) throw new Error('Could not find a shape in that image (it needs a transparent background)');
      m.parent = pivot; meshes = [m];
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
      let r = n.r * s; let cy = o.mode === 'floating' ? pv(o, 'height', OBJECT_PARAMS) + n.hh * s : n.hh * s;
      if (arrayOn(o)) {
        let ext = 0, top = 0; for (const L of arrayLayout(o)) { ext = Math.max(ext, Math.hypot(L.x, L.z)); top = Math.max(top, L.y); }
        r += Math.hypot(ext, top / 2); cy += top / 2;
      }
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
      if (arrayOn(o)) { this.evaluateArray(o, n, t, dur); continue; }
      if (n.arrayCount) this.clearArray(n);
      const stagger = n.letters && n.letters.length > 1 ? (o.stagger ?? 0.06) : 0;
      const mo = stagger > 0 ? evalMotion({ ...o, motion: { ...o.motion, in: { type: 'none' }, out: { type: 'none' }, loop: { type: 'none' } } }, t, dur) : evalMotion(o, t, dur);
      if (stagger > 0) this.letterMotion(o, n, t, dur, stagger);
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
      if (!stagger) for (const m of n.meshes) m.visibility = mo.alpha;
      if (n.mat) {
        const mat = o.material;
        n.mat.roughness = pv(mat, 'rough', MATERIAL_PARAMS, t);
        const glow = pv(mat, 'glow', MATERIAL_PARAMS, t);
        n.mat.emissiveColor = n.baseColor.scale(glow * (mat.preset === 'neon' || mat.preset === 'wire' ? 2.5 : 1.2));
      }
    }
  }

  clearArray(n) {
    for (const m of n.meshes) { m.thinInstanceSetBuffer('matrix', null); m.alwaysSelectAsActiveMesh = false; }
    n.arrayCount = 0;
  }

  // Each copy gets its own motion (delayed per copy) and its own floor guardrail.
  evaluateArray(o, n, t, dur) {
    const A = o.array, lay = arrayLayout(o, t), N = lay.length;
    const P = (k) => pv(o, k, OBJECT_PARAMS, t);
    n.root.setEnabled(true);
    n.root.position.setAll(0); n.root.rotation.setAll(0); n.root.scaling.setAll(1);
    n.root.computeWorldMatrix(true);
    if (n.arrayCount !== N) {
      for (const m of n.meshes) {
        m.computeWorldMatrix(true);
        m._nvLocal = m.getWorldMatrix().clone(); m._nvInv = m._nvLocal.clone().invert();
        m._nvBuf = new Float32Array(16 * N);
        m.thinInstanceSetBuffer('matrix', m._nvBuf, 16, false);
        m.alwaysSelectAsActiveMesh = true; m.thinInstanceEnablePicking = true;
      }
      n.arrayCount = N;
    }
    const floating = o.mode === 'floating';
    const bx = P('x'), bz = P('z'), size = P('size'), turn = P('turn') * D2R;
    const W = new Matrix(), T = new Matrix(), q = new Quaternion(), sc = new Vector3(), tr = new Vector3();
    const overall = evalMotion(o, t, dur);
    for (let i = 0; i < N; i++) {
      const L = lay[i];
      const mo = evalMotion(o, t - i * (A.delay ?? 0.05), dur);
      const s = size * L.size * mo.s;
      let rx = mo.rx, ry = turn + L.turn + mo.ry + (A.type === 'ring' || A.type === 'spiral' ? L.face : 0), rz = mo.rz;
      let y;
      if (floating) {
        const period = Math.max(0.05, (o.bobRate * 60) / audio.bpm), ph = (t / period) * Math.PI * 2 + i * 0.7;
        ry += P('spin') * D2R * t; const tilt = P('tilt') * D2R;
        rx += tilt * Math.sin(ph * 0.5 + L.tumble[0]); rz += tilt * Math.sin(ph * 0.5 + L.tumble[1]);
        y = P('height') + n.hh * s * mo.sy + L.y + P('bob') * 0.5 * Math.sin(ph) + mo.dy;
        y = Math.max(y, n.r * s + 0.02); // guardrail: whole copy stays above the floor
      } else {
        y = n.hh * s * mo.sy + Math.max(0, mo.dy); // sits on the floor (lifted by bounce/drop)
        // tilted copies: lift by the extra reach of the tilt
        y += Math.min(n.r - n.hh, n.r * Math.max(Math.abs(Math.sin(rx)), Math.abs(Math.sin(rz)))) * s;
      }
      sc.set(s * mo.sx, s * mo.sy, s * mo.sz);
      Quaternion.FromEulerAnglesToRef(rx, ry, rz, q);
      // offsets rotate with the object's Turn so the whole arrangement turns
      const ox = L.x * Math.cos(turn) + L.z * Math.sin(turn), oz = -L.x * Math.sin(turn) + L.z * Math.cos(turn);
      tr.set(bx + ox + mo.dx, y, bz + oz + mo.dz);
      Matrix.ComposeToRef(mo.visible ? sc : sc.setAll(0), q, tr, W);
      for (const m of n.meshes) {
        m._nvLocal.multiplyToRef(W, T); T.multiplyToRef(m._nvInv, T);
        T.copyToArray(m._nvBuf, i * 16);
      }
    }
    for (const m of n.meshes) { m.thinInstanceBufferUpdated('matrix'); m.visibility = overall.alpha; }
    if (n.mat) {
      const mat = o.material;
      n.mat.roughness = pv(mat, 'rough', MATERIAL_PARAMS, t);
      const glow = pv(mat, 'glow', MATERIAL_PARAMS, t);
      n.mat.emissiveColor = n.baseColor.scale(glow * (mat.preset === 'neon' || mat.preset === 'wire' ? 2.5 : 1.2));
    }
  }

  // Per-letter In / Loop / Out with a delay between letters (like After Effects text animators).
  letterMotion(o, n, t, dur, stagger) {
    n.letters.forEach((L, i) => {
      const m = evalMotion(o, t - i * stagger, dur);
      // keep letters visible after the whole word has started (the word's own start/end still applies)
      L.node.setEnabled(m.visible);
      if (!m.visible) return;
      L.node.position.set(L.rest.x + m.dx * 0.3, L.rest.y + m.dy * 0.5, L.rest.z + m.dz * 0.3);
      L.node.rotation.set(m.rx, m.ry, m.rz);
      L.node.scaling.set(m.s * m.sx, m.s * m.sy, m.s * m.sz);
      L.mesh.visibility = m.alpha;
    });
  }

  setHighlight(id, on = true) {
    this.selected = id;
    for (const [oid, n] of this.nodes) for (const m of n.meshes) {
      m.renderOutline = on && oid === id; m.outlineColor = new Color3(1, 0.24, 0.6); m.outlineWidth = 0.015;
    }
  }
}
