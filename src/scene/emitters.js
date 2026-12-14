// Light emitters: shapeless sources of light. Each one is a colored light plus a soft glow in the
// air (no fixture, no beam). They sit behind, in front of, beside or above the subject, measured
// from the camera, so "behind" stays behind wherever the camera goes, and they can travel on a
// path to drag gradients and shine across the surfaces. "Front" lights flash into the lens.
import { MeshBuilder, StandardMaterial, Color3, Vector3, PointLight, DynamicTexture, Mesh, Scene, Texture } from './bjs.js';

const D2R = Math.PI / 180;
export const MAX_EMITTERS = 4;
export const PLACES = [['behind', 'Behind'], ['front', 'Front flash'], ['side', 'Side'], ['top', 'Top'], ['low', 'Low']];
export const PATHS = [['still', 'Still'], ['orbit', 'Orbit'], ['sweep', 'Sweep'], ['rise', 'Rise'], ['eight', 'Figure 8']];
export const GLOWS = [['soft', 'Soft'], ['ring', 'Ring'], ['none', 'Hidden']];
export const PATH_HINT = {
  still: 'Stays put.', orbit: 'Circles the subject. Negative speed goes the other way.', sweep: 'Swings from side to side.',
  rise: 'Rises from the floor to high above and back.', eight: 'Loops in a figure 8: shine slides across curved surfaces.',
};

export const newEmitter = (v = {}) => ({
  id: Math.random().toString(36).slice(2, 9), place: 'behind', path: 'still', glow: 'soft', color: '#ffffff', power: 1, size: 1, speed: 1, angle: 0, ...v,
});

// Starting points. Each also sets the base light (key, rim, ambient), which is what makes them
// look different: a backlight only reads as drama when the front of the subject goes dark.
// c = mood colors.
const E = newEmitter;
export const SETUPS = {
  none: { label: 'None', swatch: '#161616', make: () => [], look: { brightness: 1, rim: 1, ambient: 1 } },
  backlight: {
    label: 'Silhouette', swatch: 'radial-gradient(circle at 50% 50%,#000 0 18%,#fff 22%,#777 40%,#161616 70%)',
    make: (c) => [E({ place: 'behind', color: c[0], power: 2.2, size: 1.6 })], look: { brightness: 0.12, rim: 1.6, ambient: 0.3 },
  },
  halo: {
    label: 'Halo', swatch: 'radial-gradient(circle,#161616 0 26%,#fff 31%,#ff7ac8 36%,#161616 50%)',
    make: (c) => [E({ place: 'behind', glow: 'ring', color: c[0], power: 1.8, size: 1.3 }), E({ place: 'side', path: 'orbit', color: c[1 % c.length], power: 1.2, speed: 0.5, size: 0.8 })],
    look: { brightness: 0.35, rim: 1.2, ambient: 0.45 },
  },
  gradient: {
    label: 'Split color', swatch: 'linear-gradient(90deg,#ff4fa0,#ff4fa0 35%,#3ad6ff 65%,#3ad6ff)',
    make: (c) => [
      E({ place: 'behind', path: 'sweep', color: c[0], power: 1.8, size: 2.2, speed: 0.25, angle: -62 }),
      E({ place: 'behind', path: 'sweep', color: c[1 % c.length], power: 1.8, size: 2.2, speed: -0.25, angle: 62 }),
    ],
    look: { brightness: 0.22, rim: 0.5, ambient: 0.35 },
  },
  flash: {
    label: 'Front flash', swatch: 'radial-gradient(circle at 50% 50%,#fff,#bbb 30%,#333 70%)',
    make: (c) => [E({ place: 'front', color: '#ffffff', power: 1.3, size: 1 }), E({ place: 'behind', color: c[0], power: 0.6 })],
    look: { brightness: 0.3, rim: 0.4, ambient: 0.7, softness: 0 },
  },
  shine: {
    label: 'Moving shine', swatch: 'linear-gradient(160deg,#161616 30%,#fff 48%,#161616 62%)',
    make: (c) => [E({ place: 'top', path: 'eight', color: '#ffffff', power: 2.6, size: 0.45, speed: 0.8 }), E({ place: 'side', path: 'orbit', color: c[0], power: 0.9, size: 0.6, speed: -0.4 })],
    look: { brightness: 0.15, rim: 0.5, ambient: 0.25 },
  },
  under: {
    label: 'Under glow', swatch: 'linear-gradient(0deg,#ff2d95,#3a0a2a 45%,#161616)',
    make: (c) => [E({ place: 'low', color: c[0], power: 2, size: 1.2 }), E({ place: 'behind', color: c[1 % c.length], power: 0.7, size: 1.2 })],
    look: { brightness: 0.12, rim: 0.6, ambient: 0.3 },
  },
  flat: {
    label: 'Flat studio', swatch: 'linear-gradient(#cfcfd4,#9a9aa2)',
    make: () => [E({ place: 'front', color: '#ffffff', power: 0.5, size: 2, glow: 'none' }), E({ place: 'top', color: '#ffffff', power: 0.8, size: 2, glow: 'none' })],
    look: { brightness: 0.8, softness: 1, rim: 0.2, ambient: 1.4 },
  },
  // flat, even, slightly too clean: a pale backdrop and light from straight above
  uncanny: {
    label: 'Uncanny stage', swatch: 'linear-gradient(#e4e6da,#b9bcab 70%,#a3a695)',
    make: () => [E({ place: 'top', color: '#fbfff2', power: 0.9, size: 2.4, glow: 'none' }), E({ place: 'front', color: '#f2f6ff', power: 0.35, size: 2.4, glow: 'none' })],
    look: { brightness: 0.75, softness: 1, rim: 0.1, ambient: 1.6, keyHeight: 82 },
    world: { bg: 'gradient', bgTop: '#d9dccd', bgBottom: '#aeb1a0', floor: 'cyc', floorColor: '#c3c6b5' },
  },
  // one hard light from the side, nothing else: half the object falls into black
  side: {
    label: 'Side light on black', swatch: 'linear-gradient(90deg,#000 45%,#5a5a5a 70%,#fff)',
    make: () => [E({ place: 'side', color: '#ffffff', power: 1.2, size: 0.6, glow: 'none' })],
    look: { brightness: 1.3, softness: 0.1, rim: 0.15, ambient: 0.04, keyAngle: 88, keyHeight: 18 },
    world: { bg: 'solid', bgTop: '#000000', bgBottom: '#000000', floor: 'matte', floorColor: '#050505' },
  },
};
// what an old rig preset becomes
export const RIG_TO_SETUP = { none: 'none', halo: 'halo', backline: 'backlight', overhead: 'shine', halobar: 'gradient' };

// Base direction of each place, relative to the camera: yaw 0 = straight away from the camera.
const BASE = { low: [150, -4, 1.3], behind: [0, 6, 2.2], front: [180 - 28, 22, 1.5], side: [90, 12, 1.9], top: [20, 72, 1.9] };

// Where an emitter is at time t. C, R = subject bounds; fwdYaw = camera-to-subject heading.
export function emitterPos(e, t, C, R, fwdYaw, sweep = 0) {
  const s = e.speed ?? 1;
  let [yaw, elev, k] = BASE[e.place] || BASE.behind;
  yaw += e.angle || 0;
  switch (e.path) {
    case 'orbit': yaw += 40 * s * t; break;
    case 'sweep': yaw += 70 * Math.sin(t * s * 0.8); break;
    case 'rise': elev = -2 + 72 * (0.5 - 0.5 * Math.cos(t * s * 0.6)); break;
    case 'eight': yaw += 60 * Math.sin(t * s * 0.7); elev += 22 * Math.sin(t * s * 1.4); break;
    default:
  }
  yaw += sweep;
  const a = (fwdYaw + yaw) * D2R, el = Math.max(-5, Math.min(85, elev)) * D2R, d = R * k;
  return new Vector3(C.x + Math.sin(a) * Math.cos(el) * d, Math.max(0.15, C.y + Math.sin(el) * d), C.z + Math.cos(a) * Math.cos(el) * d);
}

function gradientTex(scene, name, draw) {
  const t = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
  const g = t.getContext(); draw(g, 256); t.update(); t.hasAlpha = true; t.getAlphaFromRGB = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return t;
}
function glowMaterial(scene, name, tex) {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
  m.opacityTexture = tex; m.alphaMode = 1; /* ADD */ m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false;
  return m;
}

export class Emitters {
  constructor(stage) {
    this.stage = stage; const scene = (this.scene = stage.scene);
    // soft falloff with no edge: reads as light in the air, not as an object
    this.softTex = gradientTex(scene, 'emitTex', (g, N) => {
      const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.08, '#ddd'); gr.addColorStop(0.3, '#555'); gr.addColorStop(0.65, '#121212'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    this.ringTex = gradientTex(scene, 'ringTex', (g, N) => {
      const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
      gr.addColorStop(0, '#000'); gr.addColorStop(0.38, '#151515'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(0.66, '#555'); gr.addColorStop(0.85, '#111'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    this.slots = [];
    for (let i = 0; i < MAX_EMITTERS; i++) {
      const light = new PointLight('emit' + i, Vector3.Zero(), scene); light.intensity = 0;
      const glow = MeshBuilder.CreatePlane('emitGlow' + i, { size: 1 }, scene);
      glow.material = glowMaterial(scene, 'emitGlowM' + i, this.softTex);
      glow.billboardMode = Mesh.BILLBOARDMODE_ALL; glow.isPickable = false; glow.setEnabled(false);
      this.slots.push({ light, glow });
    }
    // front flash: a veil of light over the lens (drawn on top of everything)
    const veilTex = gradientTex(scene, 'veilTex', (g, N) => {
      const gr = g.createRadialGradient(N * 0.5, N * 0.45, 0, N * 0.5, N * 0.45, N * 0.75);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#666'); gr.addColorStop(0.75, '#181818'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    this.veil = MeshBuilder.CreatePlane('veil', { size: 1 }, scene);
    this.veil.material = glowMaterial(scene, 'veilM', veilTex);
    this.veil.parent = stage.camera; this.veil.position.set(0, 0, 1); this.veil.renderingGroupId = 1; this.veil.isPickable = false;
    // the Front / Back light events of the timeline
    this.front = new PointLight('frontL', Vector3.Zero(), scene); this.front.intensity = 0;
    this.backGlow = MeshBuilder.CreatePlane('backGlow', { size: 1 }, scene);
    this.backGlow.material = glowMaterial(scene, 'backGlowM', this.softTex);
    this.backGlow.billboardMode = Mesh.BILLBOARDMODE_ALL; this.backGlow.isPickable = false;
  }

  // L = evalLight() result (levels per emitter + front/back events), b = scene bounds.
  update(list, L, t, b, haze, cam, bgHex) {
    const scene = this.scene, C = b.C, R = b.R;
    const toC = C.subtract(cam.position), dist = toC.length(), dir = toC.normalize();
    const fwdYaw = Math.atan2(dir.x, dir.z) / D2R;
    let flash = 0; const flashCol = new Color3(0, 0, 0), avg = new Color3(0, 0, 0); let total = 0;
    this.slots.forEach((s, i) => {
      const e = list[i], lv = e ? (L.fix[i] ?? 0) * e.power : 0;
      if (!e || lv <= 1e-3) { s.light.intensity = 0; s.glow.setEnabled(false); return; }
      const col = L.col[i] || Color3.FromHexString(e.color), pos = emitterPos(e, t, C, R, fwdYaw, L.sweep);
      s.light.position.copyFrom(pos); s.light.diffuse = col; s.light.specular = col;
      const d = Vector3.Distance(pos, C);
      s.light.intensity = lv * (e.place === 'behind' ? 3.5 : 4.5) * d * d;
      s.light.radius = R * 0.12 * e.size; // a soft source: broad, glossy highlights
      total += lv; avg.addInPlace(col.scale(lv));
      if (e.place === 'front') { if (e.glow !== 'none') { flash = Math.max(flash, lv * Math.min(1, e.size)); flashCol.copyFrom(col); } s.glow.setEnabled(false); return; }
      if (e.glow === 'none') { s.glow.setEnabled(false); return; }
      const tex = e.glow === 'ring' ? this.ringTex : this.softTex;
      if (s.glow.material.opacityTexture !== tex) s.glow.material.opacityTexture = tex;
      // behind: a big soft halo the subject stands against; others: a smaller glow in the air
      const big = e.place === 'behind' ? (e.glow === 'ring' ? 3.2 : 5) : 2;
      s.glow.position.copyFrom(pos); s.glow.scaling.setAll(R * big * e.size);
      // fade a glow that passes close to the lens, so it never fogs the whole frame
      const near = Vector3.Distance(pos, cam.position) / (R * big * e.size * 0.5);
      const fade = Math.max(0, Math.min(1, (near - 0.6) / 1.2));
      s.glow.material.emissiveColor = col; s.glow.material.alpha = Math.min(1, lv * 0.75) * fade * fade;
      s.glow.setEnabled(true);
    });
    // front light event and front-flash emitters: light from the camera side + veil on the lens
    const fe = L.front.i, fc = Color3.FromHexString(L.front.c);
    if (fe > flash * 0.6) flashCol.copyFrom(fc);
    flash = Math.max(flash * 0.6, fe);
    this.front.position.copyFrom(cam.position.add(dir.scale(dist * 0.25)).add(new Vector3(0, R * 0.3, 0)));
    this.front.diffuse = flashCol; this.front.specular = flashCol;
    this.front.intensity = fe * 2.5 * (dist * 0.75) ** 2;
    const h = 2 * Math.tan(cam.fov / 2) * 1.02, asp = this.stage.engine.getAspectRatio(cam);
    this.veil.scaling.set(h * asp, h, 1);
    this.veil.material.emissiveColor = flashCol; this.veil.material.alpha = Math.min(1, flash * 0.55);
    this.veil.setEnabled(flash > 0.003);
    // back light event: a soft glow behind the subject
    const bc = Color3.FromHexString(L.back.c), bi = L.back.i;
    this.backGlow.position.copyFrom(C.add(dir.scale(R * 2.4)));
    this.backGlow.scaling.setAll(R * 7);
    this.backGlow.material.emissiveColor = bc; this.backGlow.material.alpha = Math.min(1, bi * 0.9);
    this.backGlow.setEnabled(bi > 0.003);
    // haze: the air takes on the color of the light
    if (haze > 0.001) {
      scene.fogMode = Scene.FOGMODE_EXP2; scene.fogDensity = (haze * 0.07) / Math.max(0.5, R);
      const lit = total > 0 ? avg.scale(1 / Math.max(1, total)) : Color3.Black();
      scene.fogColor = Color3.FromHexString(bgHex).add(lit.scale(Math.min(1, total * 0.12) * haze)).add(bc.scale(bi * haze * 0.3));
    } else scene.fogMode = Scene.FOGMODE_NONE;
  }
}
