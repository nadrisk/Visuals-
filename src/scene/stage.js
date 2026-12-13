// Engine, scene, world (floor / background / environment / fog) and quality levels.
import {
  Engine, Scene, Color3, Color4, Vector3, MeshBuilder, PBRMaterial, StandardMaterial, DynamicTexture, Layer,
  EquiRectangularCubeTexture, MirrorTexture, Plane, GlowLayer, DefaultRenderingPipeline, ImageProcessingConfiguration,
  FreeCamera, Texture,
} from '@babylonjs/core';
import { ShadowOnlyMaterial } from '@babylonjs/materials/shadowOnly/shadowOnlyMaterial.js';
import { pv, WORLD_PARAMS } from '../core/params.js';

export const QUALITY = {
  draft: { label: 'Draft', ss: 1, shadow: 512, pcf: 0, glow: 256, mirror: 256, msaa: 1, fxaa: false, resScale: 0.5, maxFps: 15 },
  standard: { label: 'Standard', ss: 1, shadow: 1024, pcf: 1, glow: 512, mirror: 512, msaa: 4, fxaa: true, resScale: 1 },
  high: { label: 'High', ss: 2, shadow: 2048, pcf: 2, glow: 1024, mirror: 1024, msaa: 4, fxaa: true, resScale: 1 },
};

const hex = (h) => Color3.FromHexString(h || '#000000');

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, alpha: true, premultipliedAlpha: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(2, window.devicePixelRatio || 1));
    const scene = (this.scene = new Scene(this.engine));
    scene.clearColor = new Color4(0, 0, 0, 1);
    scene.skipPointerMovePicking = true;
    this.camera = new FreeCamera('cam', new Vector3(0, 2, -8), scene);
    this.camera.inputs.clear();
    this.camera.minZ = 0.05; this.camera.maxZ = 400;
    this.quality = QUALITY.standard;
    this.shadowCasters = () => [];

    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.vignetteEnabled = true; ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;

    this.glow = new GlowLayer('glow', scene, { mainTextureFixedSize: 512, blurKernelSize: 48 });
    this.pipeline = new DefaultRenderingPipeline('pp', true, scene, [this.camera]);
    this.pipeline.bloomEnabled = true; this.pipeline.bloomThreshold = 0.75; this.pipeline.bloomKernel = 64;
    this.pipeline.fxaaEnabled = true; this.pipeline.samples = 4;

    // background gradient layer
    this.bgTex = new DynamicTexture('bgTex', { width: 4, height: 256 }, scene, false);
    this.bgLayer = new Layer('bg', null, scene, true);
    this.bgLayer.texture = this.bgTex;
    this.worldSig = '';
    this.envSig = '';
    this.floor = null; this.mirror = null;
  }

  setQuality(name) {
    const q = (this.quality = QUALITY[name] || QUALITY.standard);
    this.pipeline.samples = q.msaa; this.pipeline.fxaaEnabled = q.fxaa;
    this.glow.dispose();
    this.glow = new GlowLayer('glow', this.scene, { mainTextureFixedSize: q.glow, blurKernelSize: q.glow >= 1024 ? 64 : 48 });
    this.worldSig = ''; // force floor (mirror size) rebuild
  }

  // Rebuild structural parts of the world when their settings change.
  syncWorld(w, lightsMgr) {
    const sig = [w.floor, w.bg, w.env, w.floorColor, w.bgTop, w.bgBottom, this.quality.mirror, lightsMgr.shadowSig].join('|');
    const envSig = [w.env, w.bgTop, w.bgBottom].join('|');
    if (envSig !== this.envSig) { this.envSig = envSig; this.buildEnv(w); }
    if (sig === this.worldSig) return;
    this.worldSig = sig;
    this.buildBackground(w);
    this.buildFloor(w, lightsMgr);
  }

  buildEnv(w) {
    // Paint an equirectangular "lighting environment" (gradient + light panels) for reflections.
    const W = 1024, H = 512;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    const presets = {
      studio: { top: '#7a7a86', mid: '#4a4a54', bot: '#18181d', panels: [['#ffffff', 0.08, 0.15, 0.2, 0.25], ['#ffffff', 0.52, 0.2, 0.14, 0.2], ['#dfe6ff', 0.8, 0.25, 0.1, 0.25], ['#ffffff', 0.0, 0.0, 1.0, 0.06]] },
      neon: { top: '#1a0b26', mid: '#100a18', bot: '#06050a', panels: [['#ff2d95', 0.05, 0.22, 0.16, 0.3], ['#21e6ff', 0.3, 0.25, 0.12, 0.3], ['#ffffff', 0.47, 0.12, 0.08, 0.06], ['#7a3cff', 0.58, 0.18, 0.18, 0.14], ['#21e6ff', 0.8, 0.3, 0.08, 0.26]] },
      sunset: { top: '#2a1850', mid: '#ff8a50', bot: '#1a0d20', panels: [['#ffd29a', 0.3, 0.44, 0.06, 0.06]] },
      night: { top: '#05060c', mid: '#0a0c18', bot: '#020203', panels: [['#9fb4ff', 0.2, 0.15, 0.05, 0.05], ['#ffffff', 0.6, 0.2, 0.04, 0.1]] },
      white: { top: '#ffffff', mid: '#e6e6ea', bot: '#9a9aa2', panels: [['#ffffff', 0.25, 0.2, 0.2, 0.2]] },
    };
    const p = presets[w.env] || presets.studio;
    grad.addColorStop(0, p.top); grad.addColorStop(0.5, p.mid); grad.addColorStop(1, p.bot);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    for (const [col, x, y, ww, hh] of p.panels) {
      g.shadowColor = col; g.shadowBlur = 30; g.fillStyle = col;
      g.fillRect(x * W, y * H, ww * W, hh * H);
    }
    const url = c.toDataURL('image/png');
    const old = this.env;
    this.env = new EquiRectangularCubeTexture(url, this.scene, 256, false, true, () => {
      this.env.lodGenerationScale = 0.8; // rough materials get blurrier reflections
      this.scene.environmentTexture = this.env;
      if (old) old.dispose();
      if (this.skybox) this.skybox.material.reflectionTexture = this.env;
    });
  }

  buildBackground(w) {
    const ctx = this.bgTex.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, w.bg === 'solid' ? w.bgBottom : w.bgTop); g.addColorStop(1, w.bgBottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 256); this.bgTex.update();
    this.bgLayer.isEnabled = w.bg === 'gradient' || w.bg === 'solid';
    const bot = hex(w.bgBottom);
    this.scene.clearColor = w.bg === 'transparent' ? new Color4(0, 0, 0, 0) : new Color4(bot.r, bot.g, bot.b, 1);
    if (this.skybox) { this.skybox.dispose(); this.skybox = null; }
    if (w.bg === 'env') {
      const sb = MeshBuilder.CreateBox('sky', { size: 300, sideOrientation: 1 }, this.scene);
      const m = new StandardMaterial('skyM', this.scene);
      m.backFaceCulling = false; m.disableLighting = true; m.reflectionTexture = this.env;
      if (this.env) this.env.coordinatesMode = Texture.SKYBOX_MODE;
      m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      sb.material = m; sb.infiniteDistance = true; sb.applyFog = false; sb.isPickable = false;
      this.skybox = sb;
    }
  }

  buildFloor(w, lightsMgr) {
    if (this.floor) { this.floor.dispose(false, true); this.floor = null; }
    if (this.mirror) { this.mirror.dispose(); this.mirror = null; }
    const scene = this.scene;
    if (w.floor === 'none') return;
    let mesh;
    if (w.floor === 'cyc') {
      // Infinite studio: flat center that curves up into a wall all around.
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push(new Vector3(i, 0, 0));
      for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; pts.push(new Vector3(10 + 5 * Math.sin(a), 5 - 5 * Math.cos(a), 0)); }
      pts.push(new Vector3(15, 40, 0));
      mesh = MeshBuilder.CreateLathe('floor', { shape: pts, tessellation: 96, sideOrientation: 2 }, scene);
    } else {
      mesh = MeshBuilder.CreateDisc('floor', { radius: 60, tessellation: 96 }, scene);
      mesh.rotation.x = Math.PI / 2;
    }
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    if (w.floor === 'shadow') {
      const m = new ShadowOnlyMaterial('floorM', scene);
      m.activeLight = lightsMgr.shadowLight() || null;
      m.shadowColor = Color3.Black(); m.alpha = 0.85;
      mesh.material = m;
    } else {
      const m = new PBRMaterial('floorM', scene);
      m.albedoColor = hex(w.floorColor); m.metallic = 0;
      m.roughness = { glossy: 0.28, matte: 0.95, mirror: 0.05, cyc: 0.85 }[w.floor] ?? 0.5;
      m.environmentIntensity = w.floor === 'mirror' ? 0.3 : 0.15;
      if (w.floor === 'mirror') {
        const mt = new MirrorTexture('mirror', this.quality.mirror, scene, true);
        mt.mirrorPlane = new Plane(0, -1, 0, 0);
        mt.renderList = this.shadowCasters();
        mt.level = 0.85; mt.adaptiveBlurKernel = 6;
        m.reflectionTexture = mt; this.mirror = mt;
      }
      mesh.material = m;
    }
    this.floor = mesh;
  }

  refreshMirrorList() { if (this.mirror) this.mirror.renderList = this.shadowCasters(); }

  // Per-frame (animatable) world parameters.
  updateWorld(w, t) {
    const scene = this.scene;
    const fog = pv(w, 'fog', WORLD_PARAMS, t);
    scene.fogMode = fog > 0.001 ? Scene.FOGMODE_EXP2 : Scene.FOGMODE_NONE;
    scene.fogDensity = fog * fog * 0.09;
    scene.fogColor = hex(w.bgBottom);
    scene.environmentIntensity = pv(w, 'envStrength', WORLD_PARAMS, t);
    const ip = scene.imageProcessingConfiguration;
    ip.exposure = pv(w, 'exposure', WORLD_PARAMS, t);
    ip.contrast = pv(w, 'contrast', WORLD_PARAMS, t);
    ip.vignetteWeight = pv(w, 'vignette', WORLD_PARAMS, t) * 3;
    ip.vignetteEnabled = ip.vignetteWeight > 0.01;
    const bloom = pv(w, 'bloom', WORLD_PARAMS, t);
    this.pipeline.bloomEnabled = bloom > 0.01;
    this.pipeline.bloomWeight = bloom * 1.2;
    this.glow.intensity = pv(w, 'glowFx', WORLD_PARAMS, t);
  }
}
