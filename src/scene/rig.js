// The light rig: visible fixtures with beams in the haze, plus the Front (glare) and Back (ambiance)
// light layers. Fixtures are placed around the scene from its bounds, always above the floor.
// Light on the objects comes from a few "wash" lights that sum up the fixtures, which keeps it fast.
import {
  MeshBuilder, StandardMaterial, Color3, Vector3, Matrix, TransformNode, PointLight, DynamicTexture, Mesh, Scene, Texture,
} from '@babylonjs/core';

export const RIGS = {
  none: { label: 'None', swatch: '#161616' },
  halo: { label: 'Halo', swatch: 'radial-gradient(circle,#0000 40%,#fff 42%,#fff0 48%), #161616' },
  backline: { label: 'Backline', swatch: 'repeating-linear-gradient(90deg,#161616 0 9px,#fff 9px 12px)' },
  overhead: { label: 'Overhead', swatch: 'radial-gradient(circle at 25% 25%,#fff 8%,#0000 9%),radial-gradient(circle at 75% 25%,#fff 8%,#0000 9%),radial-gradient(circle at 50% 25%,#fff 8%,#0000 9%), #161616' },
  halobar: { label: 'Halo + Backline', swatch: 'repeating-linear-gradient(90deg,#161616 0 9px,#ddd 9px 11px), #161616' },
};

// Fixture layout for a scene with center C and radius R.
function layout(preset, C, R) {
  const out = [], top = Math.max(0.4, C.y + R * 1.1);
  if (preset === 'halo' || preset === 'halobar') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      out.push({ kind: 'spot', pos: new Vector3(C.x + Math.sin(a) * R * 1.8, top, C.z + Math.cos(a) * R * 1.8), aim: C.clone() });
    }
  }
  if (preset === 'backline' || preset === 'halobar') {
    for (let i = 0; i < 7; i++) {
      const x = C.x + (i / 6 - 0.5) * R * 3.6;
      out.push({ kind: 'bar', pos: new Vector3(x, R * 0.75, C.z + R * 2.1), aim: new Vector3(x, R * 0.75, C.z - 10), h: R * 1.5 });
    }
  }
  if (preset === 'overhead') {
    for (let i = 0; i < 9; i++) {
      const x = C.x + ((i % 3) - 1) * R * 0.95, z = C.z + (Math.floor(i / 3) - 1) * R * 0.95;
      out.push({ kind: 'spot', pos: new Vector3(x, Math.max(0.6, C.y + R * 2.1), z), aim: new Vector3(x * 0.5 + C.x * 0.5, 0, z * 0.5 + C.z * 0.5) });
    }
  }
  return out;
}
export const fixtureCount = (preset) => ({ none: 0, halo: 8, backline: 7, overhead: 9, halobar: 15 })[preset] || 0;

function gradientTex(scene, name, draw) {
  const t = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
  const g = t.getContext(); draw(g, 256); t.update(); t.hasAlpha = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return t;
}
function glowMaterial(scene, name, tex) {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
  m.opacityTexture = tex; m.alphaMode = 1; /* ADD */ m.disableDepthWrite = true; m.backFaceCulling = false;
  m.fogEnabled = false;
  return m;
}

export class Rig {
  constructor(stage) {
    this.stage = stage; const scene = (this.scene = stage.scene);
    this.root = new TransformNode('rig', scene);
    this.fixtures = []; this.sig = '';
    // textures
    this.beamTex = gradientTex(scene, 'beamTex', (g, N) => {
      const gr = g.createLinearGradient(0, 0, 0, N); gr.addColorStop(1, '#000'); gr.addColorStop(0.88, '#fff'); gr.addColorStop(0.5, '#aaa'); gr.addColorStop(0.2, '#444'); gr.addColorStop(0, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    this.beamTex.getAlphaFromRGB = true;
    const radial = (name, inner = 0) => gradientTex(scene, name, (g, N) => {
      const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
      gr.addColorStop(0, '#fff'); gr.addColorStop(inner, '#fff'); gr.addColorStop(0.5, '#555'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    this.softTex = radial('softTex', 0.05); this.softTex.getAlphaFromRGB = true;
    // wash lights (sum of the fixtures, left / right) + front + back
    this.washA = new PointLight('washA', Vector3.Zero(), scene);
    this.washB = new PointLight('washB', Vector3.Zero(), scene);
    this.front = new PointLight('frontL', Vector3.Zero(), scene);
    this.back = new PointLight('backL', Vector3.Zero(), scene);
    for (const l of [this.washA, this.washB, this.front, this.back]) { l.intensity = 0; l.specular = Color3.Black(); }
    this.front.specular = Color3.White(); this.back.specular = Color3.White();
    // front glare: a veil just in front of the camera (drawn on top of everything)
    const glareTex = gradientTex(scene, 'glareTex', (g, N) => {
      const gr = g.createRadialGradient(N * 0.5, N * 0.42, 0, N * 0.5, N * 0.42, N * 0.75);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#777'); gr.addColorStop(0.7, '#1a1a1a'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
      const st = g.createLinearGradient(0, 0, N, 0); st.addColorStop(0, '#0000'); st.addColorStop(0.5, '#fffa'); st.addColorStop(1, '#0000');
      g.fillStyle = st; g.fillRect(0, N * 0.405, N, N * 0.03);
    });
    glareTex.getAlphaFromRGB = true;
    this.glare = MeshBuilder.CreatePlane('glare', { size: 1 }, scene);
    this.glare.material = glowMaterial(scene, 'glareM', glareTex);
    this.glare.parent = stage.camera; this.glare.position.set(0, 0, 1); this.glare.renderingGroupId = 1;
    this.glare.isPickable = false;
    // back ambiance: a big soft glow behind the subject (objects in front become silhouettes)
    this.backGlow = MeshBuilder.CreatePlane('backGlow', { size: 1 }, scene);
    this.backGlow.material = glowMaterial(scene, 'backGlowM', this.softTex);
    this.backGlow.billboardMode = Mesh.BILLBOARDMODE_ALL; this.backGlow.isPickable = false;
  }

  build(preset, C, R) {
    const sig = [preset, C.x.toFixed(2), C.y.toFixed(2), C.z.toFixed(2), R.toFixed(2)].join('|');
    if (sig === this.sig) return; this.sig = sig;
    // dispose materials one by one: the beam/soft textures are shared and must survive a rebuild
    for (const f of this.fixtures) { new Set(f.node.getChildMeshes().map((m) => m.material)).forEach((m) => m && m.dispose(false, false)); f.node.dispose(); }
    this.fixtures = [];
    const scene = this.scene;
    for (const [i, f] of layout(preset, C, R).entries()) {
      const node = new TransformNode('fx' + i, scene); node.parent = this.root; node.position = f.pos;
      const body = new StandardMaterial('fxBody' + i, scene); body.diffuseColor = new Color3(0.05, 0.05, 0.06); body.specularColor = new Color3(0.2, 0.2, 0.2);
      const lens = new StandardMaterial('fxLens' + i, scene); lens.disableLighting = true; lens.emissiveColor = Color3.Black(); lens.fogEnabled = false;
      let beam = null, glow = null;
      if (f.kind === 'spot') {
        const can = MeshBuilder.CreateCylinder('can', { height: R * 0.22, diameter: R * 0.12, tessellation: 20 }, scene);
        can.rotation.x = Math.PI / 2; can.material = body; can.parent = node; can.position.z = -R * 0.11;
        const face = MeshBuilder.CreateDisc('lens', { radius: R * 0.05, tessellation: 20 }, scene);
        face.rotation.y = Math.PI; face.material = lens; face.parent = node; face.position.z = 0.002;
        beam = MeshBuilder.CreateCylinder('beam', { height: 1, diameterTop: 1, diameterBottom: 0.02, tessellation: 24, cap: Mesh.NO_CAP }, scene);
        beam.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2).multiply(Matrix.Translation(0, 0, 0.5)));
        beam.material = glowMaterial(scene, 'beamM' + i, this.beamTex); beam.parent = node;
        const len = Vector3.Distance(f.pos, f.aim) * 1.15;
        beam.scaling.set(len * 0.32, len * 0.32, len);
        for (const m of [can, face, beam]) m.isPickable = false;
      } else {
        const bar = MeshBuilder.CreateBox('bar', { width: R * 0.07, height: f.h, depth: R * 0.07 }, scene);
        bar.material = lens; bar.parent = node; bar.isPickable = false;
        glow = MeshBuilder.CreatePlane('barGlow', { width: R * 0.9, height: f.h * 1.5 }, scene);
        glow.material = glowMaterial(scene, 'barGlowM' + i, this.softTex); glow.parent = node; glow.position.z = R * 0.05; glow.isPickable = false;
        glow.billboardMode = Mesh.BILLBOARDMODE_Y;
      }
      node.lookAt(f.aim);
      this.fixtures.push({ ...f, node, lens, beam, glow, base: f.aim.clone() });
    }
  }

  // L = evalLight() result, b = scene bounds, haze 0..1, world = project.world
  update(L, b, haze, cam, bgHex) {
    const scene = this.scene, R = b.R, C = b.C;
    const cA = new Color3(0, 0, 0), cB = new Color3(0, 0, 0), pA = Vector3.Zero(), pB = Vector3.Zero();
    let sA = 0, sB = 0, total = 0, avg = new Color3(0, 0, 0);
    this.fixtures.forEach((f, i) => {
      const v = L.fix[i] || 0, col = L.col[i] || Color3.White();
      f.lens.emissiveColor = col.scale(0.15 + v * 3.5);
      if (f.beam) {
        f.beam.material.emissiveColor = col; f.beam.material.alpha = Math.min(1, v * (0.07 + haze * 0.3));
        f.beam.setEnabled(v * haze > 0.01 || v > 0.05);
        if (L.sweep) {
          const d = f.base.subtract(f.pos), a = (L.sweep * Math.PI) / 180 * (i % 2 ? 1 : -1);
          f.node.lookAt(f.pos.add(new Vector3(d.x * Math.cos(a) - d.z * Math.sin(a), d.y, d.x * Math.sin(a) + d.z * Math.cos(a))));
        } else f.node.lookAt(f.base);
      }
      if (f.glow) { f.glow.material.emissiveColor = col; f.glow.material.alpha = Math.min(1, v * (0.15 + haze * 0.5)); }
      const w = v; total += v; avg.addInPlace(col.scale(v));
      if (f.pos.x < C.x) { sA += w; cA.addInPlace(col.scale(w)); pA.addInPlace(f.pos.scale(w)); }
      else { sB += w; cB.addInPlace(col.scale(w)); pB.addInPlace(f.pos.scale(w)); }
    });
    const wash = (light, s, c, p, fallback) => {
      if (s > 1e-4) { light.position.copyFrom(p.scale(1 / s)); light.diffuse = c.scale(1 / s); }
      else light.position.copyFrom(fallback);
      const d = Vector3.Distance(light.position, C);
      light.intensity = Math.min(3, s * 0.35) * 3 * d * d;
    };
    wash(this.washA, sA, cA, pA, C.add(new Vector3(-R * 2, R, 0)));
    wash(this.washB, sB, cB, pB, C.add(new Vector3(R * 2, R, 0)));
    // front: light from the camera side + glare veil
    const toC = C.subtract(cam.position), dist = toC.length(), dir = toC.normalize();
    const fc = Color3.FromHexString(L.front.c), fi = L.front.i;
    this.front.position.copyFrom(cam.position.add(dir.scale(dist * 0.25)).add(new Vector3(0, R * 0.3, 0)));
    this.front.diffuse = fc; this.front.specular = fc;
    this.front.intensity = fi * 2.5 * (dist * 0.75) ** 2;
    const h = 2 * Math.tan(cam.fov / 2) * 1.02, asp = this.stage.engine.getAspectRatio(cam);
    this.glare.scaling.set(h * asp, h, 1);
    this.glare.material.emissiveColor = fc; this.glare.material.alpha = Math.min(1, fi * 0.55);
    this.glare.setEnabled(fi > 0.003);
    // back: rim light from behind + soft glow behind the subject
    const bc = Color3.FromHexString(L.back.c), bi = L.back.i;
    this.back.position.copyFrom(C.add(dir.scale(R * 1.6)).add(new Vector3(0, R * 0.7, 0)));
    this.back.diffuse = bc; this.back.specular = bc;
    this.back.intensity = bi * 6 * (R * 1.75) ** 2;
    this.backGlow.position.copyFrom(C.add(dir.scale(R * 2.4)));
    this.backGlow.scaling.setAll(R * 7);
    this.backGlow.material.emissiveColor = bc; this.backGlow.material.alpha = Math.min(1, bi * 0.9);
    this.backGlow.setEnabled(bi > 0.003);
    // haze: light scattering in the air (fog tinted by the rig)
    if (haze > 0.001) {
      scene.fogMode = Scene.FOGMODE_EXP2; scene.fogDensity = (haze * 0.1) / Math.max(0.5, R);
      const base = Color3.FromHexString(bgHex);
      const lit = total > 0 ? avg.scale(1 / Math.max(1, total)) : Color3.Black();
      scene.fogColor = base.add(lit.scale(Math.min(1, total * 0.15) * haze)).add(bc.scale(bi * haze * 0.3));
    } else scene.fogMode = Scene.FOGMODE_NONE;
  }
}
