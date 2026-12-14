// Look lights: a key light (with shadows), a rim light from behind and a soft colored fill.
// Lights are placed on a dome around the scene, so they can never sink below the floor.
import { SpotLight, HemisphericLight, ShadowGenerator, Vector3, Color3 } from './bjs.js';

const D2R = Math.PI / 180;

// env: painted reflection studio. world: background + floor colors applied when a mood is picked.
export const MOODS = {
  studio: {
    rig: ['#ffffff', '#dfe8ff', '#ffe2c4'],
    label: 'Studio Rim', swatch: 'linear-gradient(160deg,#5a5866,#101014)',
    key: ['#fff3e6', 1], rim: ['#dfe8ff', 1.2], fill: ['#7d86a8', 0.25], exposure: 1, envStrength: 1.1,
    env: { top: '#9a9aa6', mid: '#5e5d6a', bot: '#26262c', panels: [['#ffffff', 0.1, 0.18, 0.2, 0.26], ['#ffffff', 0.55, 0.22, 0.12, 0.2], ['#e6ecff', 0.8, 0.28, 0.08, 0.22]] },
    world: { bgTop: '#3b3946', bgBottom: '#0e0d12', floorColor: '#1b1a21' },
  },
  candy: {
    rig: ['#ff7ac8', '#7ae6ff', '#c79bff', '#fff0a8'],
    label: 'Candy', swatch: 'linear-gradient(160deg,#ffc6e3,#a9b8ff)',
    key: ['#fff0f6', 0.85], rim: ['#8fe9ff', 1.1], fill: ['#c79bff', 0.3], exposure: 0.9, envStrength: 0.75,
    env: { top: '#ffd6ec', mid: '#c9b5ff', bot: '#8a7ab8', panels: [['#ffffff', 0.08, 0.2, 0.2, 0.24], ['#9ff0ff', 0.45, 0.25, 0.14, 0.24], ['#ffb3dd', 0.75, 0.2, 0.12, 0.26]] },
    world: { bgTop: '#eab8d6', bgBottom: '#8396dc', floorColor: '#b9a6dc' },
  },
  dusk: {
    rig: ['#ff8a4a', '#ff4fa0', '#7a6aff'],
    label: 'Dusk', swatch: 'linear-gradient(170deg,#ff9a6a,#5a2a6a 60%,#1a1030)',
    key: ['#ffb27a', 1.1], rim: ['#ff5fa8', 1.3], fill: ['#3b4bb0', 0.35], exposure: 1, envStrength: 0.9,
    env: { top: '#3a2160', mid: '#ff8a5a', bot: '#1a0d22', panels: [['#ffd0a0', 0.2, 0.42, 0.14, 0.08], ['#ff7ab8', 0.7, 0.3, 0.1, 0.16]] },
    world: { bgTop: '#ff9a6a', bgBottom: '#24123a', floorColor: '#2a1630' },
  },
  void: {
    rig: ['#ffffff'],
    label: 'Void', swatch: 'radial-gradient(circle at 50% 40%,#444,#000 60%)',
    key: ['#ffffff', 1.15], rim: ['#ffffff', 1.6], fill: ['#202028', 0.08], exposure: 1, envStrength: 0.5,
    env: { top: '#202024', mid: '#0a0a0c', bot: '#000000', panels: [['#ffffff', 0.12, 0.2, 0.12, 0.3], ['#ffffff', 0.62, 0.2, 0.05, 0.3]] },
    world: { bgTop: '#050506', bgBottom: '#000000', floorColor: '#050506' },
  },
  mono: {
    rig: ['#ffffff'],
    label: 'Monochrome', swatch: 'linear-gradient(160deg,#e8e8e8,#777)', mono: true,
    key: ['#ffffff', 1], rim: ['#ffffff', 1.1], fill: ['#ffffff', 0.3], exposure: 1, envStrength: 1,
    env: { top: '#dcdcdc', mid: '#9a9a9a', bot: '#3a3a3a', panels: [['#ffffff', 0.1, 0.2, 0.22, 0.26], ['#ffffff', 0.6, 0.24, 0.1, 0.2]] },
    world: { bgTop: '#d6d6d6', bgBottom: '#8a8a8a', floorColor: '#b4b4b4' },
  },
  club: {
    rig: ['#ff2d95', '#21e6ff', '#7a3cff', '#ffffff'],
    label: 'Club', swatch: 'linear-gradient(160deg,#2b0a40,#0a0614 60%,#003a4a)',
    key: ['#ff3fb4', 1.1], rim: ['#22e6ff', 1.5], fill: ['#5a2bff', 0.4], exposure: 1, envStrength: 0.9,
    env: { top: '#1a0b26', mid: '#100a18', bot: '#06050a', panels: [['#ff2d95', 0.05, 0.22, 0.16, 0.3], ['#21e6ff', 0.32, 0.25, 0.12, 0.3], ['#7a3cff', 0.6, 0.18, 0.18, 0.14], ['#21e6ff', 0.82, 0.3, 0.08, 0.26]] },
    world: { bgTop: '#1c0a2c', bgBottom: '#05030a', floorColor: '#0d0816' },
  },
  // ---- Zawada-inspired: loud color, painted skies and poured paint ----
  skypool: {
    rig: ['#ffffff', '#7ae6ff', '#ffe27a'],
    label: 'Sky Pool', swatch: 'linear-gradient(170deg,#4fc3ff,#1a7bff 55%,#0a4ad0)', zawada: true,
    key: ['#fff6e8', 1.25], rim: ['#bff2ff', 1.4], fill: ['#3a8cff', 0.55], exposure: 1.05, envStrength: 1.25,
    env: { top: '#d8f2ff', mid: '#4fb0ff', bot: '#0a3a9a', panels: [['#ffffff', 0.05, 0.25, 0.3, 0.2], ['#ffffff', 0.5, 0.3, 0.2, 0.14], ['#fff2b0', 0.8, 0.2, 0.1, 0.25]] },
    world: { bg: 'sky', bgTop: '#3fb4ff', bgBottom: '#0d57e0', bgCols: ['#3fb4ff', '#0d57e0', '#ffffff', '#7ad8ff'], floor: 'none', floorColor: '#1a6be0' },
  },
  marble: {
    rig: ['#ff2d6a', '#2d5bff', '#ffd23a', '#ffffff'],
    label: 'Marble Fever', swatch: 'conic-gradient(from 40deg,#ff2d6a,#ffd23a,#2d5bff,#ff7a1a,#ff2d6a)', zawada: true,
    key: ['#ffffff', 1.15], rim: ['#ff4fd8', 1.3], fill: ['#ff9a3a', 0.4], exposure: 1, envStrength: 1.1,
    env: { top: '#ffd0e8', mid: '#ff5a7a', bot: '#2a1a8a', panels: [['#ffffff', 0.08, 0.22, 0.22, 0.24], ['#ffe27a', 0.55, 0.28, 0.12, 0.2]] },
    world: { bg: 'marble', bgTop: '#ff2d6a', bgBottom: '#1f3dff', bgCols: ['#ff2d6a', '#1f3dff', '#ffd23a', '#ff7a1a'], floor: 'none', floorColor: '#2a1050' },
  },
  toxic: {
    rig: ['#c6ff1a', '#ff3fd0', '#1affc8'],
    label: 'Toxic Garden', swatch: 'linear-gradient(160deg,#d4ff3a,#2aa83a 50%,#082a12)', zawada: true,
    key: ['#f4ffd8', 1.1], rim: ['#ff3fd0', 1.6], fill: ['#2aff8a', 0.4], exposure: 1, envStrength: 1,
    env: { top: '#e8ffb0', mid: '#4ad13a', bot: '#062a10', panels: [['#ffffff', 0.1, 0.2, 0.2, 0.26], ['#ff7ae6', 0.62, 0.25, 0.12, 0.2]] },
    world: { bg: 'gradient', bgTop: '#c6ff1a', bgBottom: '#0b3d1a', floor: 'gloss', floorColor: '#123d16' },
  },
  candychrome: {
    rig: ['#ff7ad0', '#7a5cff', '#7affea', '#ffffff'],
    label: 'Candy Chrome', swatch: 'radial-gradient(circle at 50% 40%,#ffd0ee,#ff7ad0 40%,#6a3cff)', zawada: true,
    key: ['#ffffff', 1.2], rim: ['#9ff5ff', 1.4], fill: ['#ff9ad8', 0.45], exposure: 1.05, envStrength: 1.6,
    env: { top: '#ffffff', mid: '#ff9ad8', bot: '#5a2ad0', panels: [['#ffffff', 0.04, 0.2, 0.3, 0.3], ['#ffffff', 0.45, 0.22, 0.12, 0.3], ['#a0f5ff', 0.72, 0.25, 0.18, 0.24]] },
    world: { bg: 'radial', bgTop: '#ffb0e4', bgBottom: '#6a2cff', floor: 'mirror', floorColor: '#b05ad8' },
  },
  lagoon: {
    rig: ['#00e0c8', '#8a3cff', '#ff4fa0'],
    label: 'Lagoon Night', swatch: 'conic-gradient(from 200deg,#00d1c1,#1a0b3a,#7a2cff,#00a0a0,#00d1c1)', zawada: true,
    key: ['#d8fff8', 1.05], rim: ['#ff4fa0', 1.5], fill: ['#1a2a8a', 0.4], exposure: 1, envStrength: 0.9,
    env: { top: '#2a8a9a', mid: '#1a1a5a', bot: '#05040f', panels: [['#7afff0', 0.12, 0.24, 0.16, 0.26], ['#c07aff', 0.6, 0.28, 0.12, 0.2]] },
    world: { bg: 'marble', bgTop: '#00c8b8', bgBottom: '#120830', bgCols: ['#00c8b8', '#120830', '#7a2cff', '#0a4a6a'], bgSpeed: 0.6, floor: 'none', floorColor: '#0a0a20' },
  },
  sunburn: {
    rig: ['#ffd23a', '#ff3a1a', '#ff2db0'],
    label: 'Sunburn', swatch: 'linear-gradient(170deg,#ffe04a,#ff7a1a 50%,#d0102a)', zawada: true,
    key: ['#fff0c0', 1.3], rim: ['#ff2db0', 1.4], fill: ['#ff6a1a', 0.5], exposure: 1, envStrength: 1.1,
    env: { top: '#fff0a0', mid: '#ff8a2a', bot: '#5a0a10', panels: [['#ffffff', 0.08, 0.2, 0.24, 0.26], ['#ffd0a0', 0.6, 0.26, 0.12, 0.2]] },
    world: { bg: 'gradient', bgTop: '#ffd23a', bgBottom: '#e0281a', floor: 'gloss', floorColor: '#a01a10' },
  },
};

export class Lights {
  constructor(stage) {
    this.stage = stage; const scene = stage.scene;
    this.key = new SpotLight('key', new Vector3(0, 5, -5), Vector3.Down(), 1, 2, scene);
    this.rim = new SpotLight('rim', new Vector3(0, 5, 5), Vector3.Down(), 1, 2, scene);
    this.fill = new HemisphericLight('fill', Vector3.Up(), scene);
    this.fill.groundColor = new Color3(0.02, 0.02, 0.03);
    this.shadows = null; this.shadowSig = '';
    this.casters = [];
  }

  setCasters(list) { this.casters = list; if (this.shadows) this.shadows.getShadowMap().renderList = list; }

  ensureShadows(look) {
    const cfg = this.stage.cfg, sig = [cfg.shadow, this.stage.mode, look.shadows !== false].join('|');
    if (sig !== this.shadowSig) {
      this.shadowSig = sig;
      if (this.shadows) { this.shadows.dispose(); this.shadows = null; }
      if (look.shadows === false) return;
      const sg = (this.shadows = new ShadowGenerator(cfg.shadow, this.key));
      if (this.stage.mode === 'hyper') { sg.useContactHardeningShadow = true; sg.filteringQuality = ShadowGenerator.QUALITY_HIGH; }
      else { sg.usePercentageCloserFiltering = true; sg.filteringQuality = ShadowGenerator.QUALITY_MEDIUM; }
      sg.bias = 0.0008; sg.normalBias = 0.015; sg.transparencyShadow = true;
      sg.getShadowMap().renderList = this.casters;
    }
    if (!this.shadows) return;
    if (this.stage.mode === 'hyper') this.shadows.contactHardeningLightSizeUVRatio = 0.03 + look.softness * 0.2;
    this.shadows.darkness = 1 - (look.shadow ?? 1) * (1 - 0.15 * (1 - look.softness));
  }

  // Place and color the lights for this frame. b = scene bounds {C, R}.
  update(look, b, dim = 1) {
    const mood = MOODS[look.mood] || MOODS.studio;
    const st = this.stage, scene = st.scene, ip = scene.imageProcessingConfiguration;
    st.buildEnv(mood.env);
    this.ensureShadows(look);
    const dist = b.R * 2.6 + 2, bright = look.brightness;
    const aim = (light, azDeg, elDeg, col, power) => {
      const az = azDeg * D2R, el = Math.max(8, Math.min(85, elDeg)) * D2R;
      light.position.set(b.C.x + Math.sin(az) * Math.cos(el) * dist, Math.max(0.3, b.C.y + Math.sin(el) * dist), b.C.z - Math.cos(az) * Math.cos(el) * dist);
      light.direction = b.C.subtract(light.position).normalize();
      light.angle = 2 * Math.atan((b.R * 1.5) / dist) + 0.25; light.exponent = 1.5;
      light.diffuse = Color3.FromHexString(col); light.specular = light.diffuse;
      light.intensity = power * 4 * dist * dist; // physical falloff: keep brightness the same at any distance
      light.radius = dist * 0.12; // a softbox, not a bulb: broad highlights on shiny surfaces
      light.shadowMinZ = Math.max(0.1, dist - b.R * 2.5); light.shadowMaxZ = dist + b.R * 4;
    };
    aim(this.key, look.keyAngle, look.keyHeight, mood.key[0], mood.key[1] * bright * dim * (look.keyMul ?? 1));
    aim(this.rim, look.keyAngle + 160, 32, mood.rim[0], mood.rim[1] * bright * look.rim * dim);
    const amb = look.ambient ?? 1;
    this.fill.diffuse = Color3.FromHexString(mood.fill[0]); this.fill.intensity = mood.fill[1] * bright * dim * amb;
    scene.environmentIntensity = mood.envStrength * (0.5 + 0.5 * Math.min(1, bright)) * (0.15 + 0.85 * dim) * amb;
    st.rotateEnv(-look.keyAngle * D2R);
  }
}
