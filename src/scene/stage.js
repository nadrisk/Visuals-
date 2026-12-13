// Engine, camera, reflections environment, background and floor.
import {
  Engine, Scene, Color3, Color4, Vector3, MeshBuilder, PBRMaterial, DynamicTexture, Layer, Texture,
  EquiRectangularCubeTexture, MirrorTexture, Plane, DefaultRenderingPipeline, SSAO2RenderingPipeline,
  ImageProcessingConfiguration, FreeCamera, ColorCurves,
} from '@babylonjs/core';

const hex = (h) => Color3.FromHexString(h || '#000000');

// ⚡ Fast keeps everything light enough for live preview; ✨ Hyperreal spends time on quality.
export const MODES = {
  fast: { shadow: 1024, mirror: 512, ssao: false, ss: 1 },
  hyper: { shadow: 2048, mirror: 1024, ssao: true, ss: 2 },
};

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, alpha: false }, false);
    this.baseScale = 1 / Math.min(2, window.devicePixelRatio || 1);
    this.engine.setHardwareScalingLevel(this.baseScale);
    const scene = (this.scene = new Scene(this.engine));
    scene.skipPointerMovePicking = true;
    // key, rim, fill + 2 rig washes + front + back
    scene.onNewMaterialAddedObservable.add((m) => { if ('maxSimultaneousLights' in m) m.maxSimultaneousLights = 8; });
    scene.clearColor = new Color4(0, 0, 0, 1);

    const cam = (this.camera = new FreeCamera('cam', new Vector3(0, 2, -8), scene));
    cam.inputs.clear(); cam.minZ = 0.05; cam.maxZ = 500; cam.fov = 0.8;

    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.colorCurvesEnabled = true; ip.colorCurves = new ColorCurves();

    this.pipeline = new DefaultRenderingPipeline('pp', true, scene, [cam]);
    const pp = this.pipeline;
    pp.samples = 4; pp.fxaaEnabled = true;
    pp.bloomEnabled = true; pp.bloomThreshold = 0.8; pp.bloomWeight = 0.35; pp.bloomKernel = 64; pp.bloomScale = 0.5;

    this.bgTex = new DynamicTexture('bgTex', { width: 4, height: 256 }, scene, false);
    this.bgLayer = new Layer('bg', null, scene, true); this.bgLayer.texture = this.bgTex;

    this.mode = 'fast'; this.cfg = MODES.fast;
    this.ssao = null; this.env = null; this.floor = null; this.mirror = null;
    this.envSig = ''; this.worldSig = '';
    this.casters = () => [];
  }

  setMode(mode) {
    this.mode = MODES[mode] ? mode : 'fast'; this.cfg = MODES[this.mode];
    const mgr = this.scene.postProcessRenderPipelineManager;
    if (this.cfg.ssao) {
      if (!this.ssao) {
        this.ssao = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.75, blurRatio: 1 }, [this.camera], true);
        this.ssao.radius = 1.2; this.ssao.totalStrength = 1.1; this.ssao.samples = 16; this.ssao.expensiveBlur = true; this.ssao.maxZ = 60;
      } else mgr.attachCamerasToRenderPipeline('ssao', this.camera);
    } else if (this.ssao) mgr.detachCamerasFromRenderPipeline('ssao', this.camera);
    this.worldSig = ''; // mirror resolution may change
  }

  // Reflection environment: a painted studio (gradient + soft boxes) matching the light mood.
  buildEnv(spec) {
    const sig = JSON.stringify(spec);
    if (sig === this.envSig) return; this.envSig = sig;
    const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, spec.top); grad.addColorStop(0.5, spec.mid); grad.addColorStop(1, spec.bot);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    for (const [col, x, y, w, h] of spec.panels) {
      g.shadowColor = col; g.shadowBlur = 40; g.fillStyle = col;
      g.fillRect(x * W, y * H, w * W, h * H);
    }
    const old = this.env;
    const env = new EquiRectangularCubeTexture(c.toDataURL('image/png'), this.scene, 256, false, true, () => {
      env.lodGenerationScale = 0.8;
      env.rotationY = this.envRot || 0;
      this.scene.environmentTexture = env; this.env = env;
      if (old) old.dispose();
    });
  }
  rotateEnv(rad) { this.envRot = rad; if (this.env) this.env.rotationY = rad; }

  syncWorld(w) {
    const sig = [w.bg, w.bgTop, w.bgBottom, w.floor, w.floorColor, this.cfg.mirror].join('|');
    if (sig === this.worldSig) return; this.worldSig = sig;
    const ctx = this.bgTex.getContext(), g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, w.bg === 'solid' ? w.bgBottom : w.bgTop); g.addColorStop(1, w.bgBottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 256); this.bgTex.update();
    const b = hex(w.bgBottom); this.scene.clearColor = new Color4(b.r, b.g, b.b, 1);
    this.buildFloor(w);
  }

  buildFloor(w) {
    if (this.floor) { this.floor.dispose(false, true); this.floor = null; }
    if (this.mirror) { this.mirror.dispose(); this.mirror = null; }
    if (w.floor === 'none') return;
    const scene = this.scene; let mesh;
    const m = new PBRMaterial('floorM', scene);
    m.albedoColor = hex(w.floorColor); m.metallic = 0;
    m.roughness = { gloss: 0.45, matte: 0.95, mirror: 0.05, cyc: 0.8 }[w.floor] ?? 0.5;
    m.environmentIntensity = w.floor === 'mirror' ? 0.3 : 0.15;
    if (w.floor === 'cyc') {
      // Seamless studio: flat center curving up into a wall all around.
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push(new Vector3(i, 0, 0));
      for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; pts.push(new Vector3(10 + 5 * Math.sin(a), 5 - 5 * Math.cos(a), 0)); }
      pts.push(new Vector3(15, 60, 0));
      mesh = MeshBuilder.CreateLathe('floor', { shape: pts, tessellation: 96, sideOrientation: 2 }, scene);
    } else {
      mesh = MeshBuilder.CreateDisc('floor', { radius: 30, tessellation: 96 }, scene);
      mesh.rotation.x = Math.PI / 2;
      m.opacityTexture = this.fadeTexture(); // floor melts into the background: no visible edge
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      if (w.floor === 'mirror') {
        const mt = new MirrorTexture('mirror', this.cfg.mirror, scene, true);
        mt.mirrorPlane = new Plane(0, -1, 0, 0); mt.renderList = this.casters();
        mt.level = 0.8; mt.adaptiveBlurKernel = 8;
        m.reflectionTexture = mt; this.mirror = mt;
      }
    }
    mesh.material = m; mesh.isPickable = false; mesh.receiveShadows = true;
    this.floor = mesh;
  }
  fadeTexture() {
    if (this.fade) return this.fade;
    const N = 256, t = new DynamicTexture('fade', { width: N, height: N }, this.scene, false);
    const c = t.getContext(), g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#fff'); g.addColorStop(1, '#000');
    c.fillStyle = g; c.fillRect(0, 0, N, N); t.update(); t.getAlphaFromRGB = true;
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    return (this.fade = t);
  }
  refreshMirror() { if (this.mirror) this.mirror.renderList = this.casters(); }
}
