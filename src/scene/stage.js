// Engine, camera, reflections environment, background and floor.
import {
  Engine, Scene, Color3, Color4, Vector3, MeshBuilder, PBRMaterial, DynamicTexture, Layer, Texture,
  EquiRectangularCubeTexture, MirrorTexture, Plane, DefaultRenderingPipeline, SSAO2RenderingPipeline,
  ImageProcessingConfiguration, FreeCamera, ColorCurves, PostProcess, ShaderStore,
} from './bjs.js';
import { assetGet } from '../core/store.js';

const hex = (h) => Color3.FromHexString(h || '#000000');

// Fisheye lens: the scene is rendered wide and straight, then bent so the middle bulges toward
// the lens and the edges squeeze (equidistant fisheye), with the dark corners of a skate fisheye.
ShaderStore.ShadersStore.fisheyeFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float strength, tanC, aspect;
void main(void) {
  vec2 p = (vUV - 0.5) * 2.0; p.x *= aspect;
  float rmax = length(vec2(aspect, 1.0)), r = length(p) / rmax;
  float rs = tan(r * atan(tanC)) / tanC;
  vec2 q = r > 1e-5 ? p * (rs / r) : p; q.x /= aspect;
  vec4 c = texture2D(textureSampler, mix(vUV, q * 0.5 + 0.5, strength));
  float vig = 1.0 - strength * 0.9 * smoothstep(0.8, 1.0, r);
  gl_FragColor = vec4(c.rgb * vig, c.a);
}`;

// Endless zoom and glitch, in one pass that only runs while needed.
// Endless zoom: four copies of the picture at sizes spread over a wide range, each growing and
// fading so that one replaces the next: the zoom never runs out.
ShaderStore.ShadersStore.lensfxFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float zPhase, zAmt, gKind, gAmt, gSeed, uT, aspect;
float hash(float x, float s) { return fract(sin(x * 127.1 + s * 311.7) * 43758.5453); }
vec2 mirror(vec2 u) { return 1.0 - abs(1.0 - mod(abs(u), 2.0)); }
void main(void) {
  vec2 uv = vUV; vec2 off = vec2(0.0);
  if (gKind > 0.5 && gKind < 1.5) {
    vec2 p = uv - 0.5; p.x *= aspect;
    float r = length(p), a = atan(p.y, p.x) + uT * 0.15, n = floor(mix(3.0, 9.0, gAmt)), seg = 6.28318 / n;
    a = mod(a, seg); a = abs(a - seg * 0.5);
    p = vec2(cos(a), sin(a)) * r; p.x /= aspect; uv = mirror(p + 0.5);
  } else if (gKind > 1.5 && gKind < 2.5) {
    float band = floor(uv.y * 36.0), h = hash(band, gSeed);
    if (h < gAmt * 0.55) uv.x = mix(uv.x, hash(band + 7.0, gSeed), clamp(0.3 + 0.7 * gAmt, 0.0, 0.95));
    else uv.x += (hash(band + 3.0, gSeed) - 0.5) * 0.04 * gAmt;
    off = vec2(0.012 * gAmt, 0.0);
  } else if (gKind > 2.5) {
    float s = 0.5 + 0.32 * sin(uT * 0.6), d = uv.x - s;
    uv.x = s + d * mix(1.0, 0.02, gAmt * smoothstep(0.0, 0.5, abs(d)));
    uv.y += sin(uv.x * 9.0 + uT * 1.7) * 0.02 * gAmt;
    off = vec2(0.0, 0.006 * gAmt);
  }
  vec3 col;
  if (zAmt > 0.001) {
    vec3 acc = texture2D(textureSampler, uv).rgb * 1e-3; float tot = 1e-3;
    for (int k = 0; k < 4; k++) {
      float l = (float(k) + zPhase) / 4.0, S = exp(mix(log(0.16), log(3.2), l));
      vec2 q = 0.5 + (uv - 0.5) / S;
      vec2 c = (q - 0.5) * 2.0; c.x *= aspect;
      float e = 1.0 - smoothstep(0.35 * aspect, 1.05 * aspect, length(c));
      float w = sin(3.14159 * l); w = w * w * e;
      acc += texture2D(textureSampler, clamp(q, 0.0, 1.0)).rgb * w; tot += w;
    }
    col = mix(texture2D(textureSampler, uv).rgb, acc / tot, zAmt);
  } else {
    col = vec3(texture2D(textureSampler, uv + off).r, texture2D(textureSampler, uv).g, texture2D(textureSampler, uv - off).b);
  }
  gl_FragColor = vec4(col, 1.0);
}`;
const GLITCH_KIND = { none: 0, kaleido: 1, smear: 2, slit: 3 };

// ⚡ Fast keeps everything light enough for live preview; ✨ Hyperreal spends time on quality.
export const MODES = {
  fast: { shadow: 1024, mirror: 512, ssao: false, ss: 1 },
  hyper: { shadow: 2048, mirror: 1024, ssao: true, ss: 2 },
};

// Grade looks: starting points for the Grade sliders.
export const GRADES = {
  none: { label: 'Clean', v: { exposure: 0, contrast: 1, saturation: 0, warmth: 0, vignette: 0.15, grain: 0 } },
  soft: { label: 'Soft film', v: { exposure: 0.1, contrast: 0.9, saturation: -12, warmth: 0.12, vignette: 0.3, grain: 0.15 } },
  crisp: { label: 'Crisp', v: { exposure: 0, contrast: 1.25, saturation: 12, warmth: 0, vignette: 0.2, grain: 0 } },
  faded: { label: 'Faded', v: { exposure: 0.15, contrast: 0.8, saturation: -35, warmth: 0.05, vignette: 0.1, grain: 0.25 } },
  warm: { label: 'Warm', v: { exposure: 0.05, contrast: 1.05, saturation: 8, warmth: 0.45, vignette: 0.25, grain: 0.05 } },
  cold: { label: 'Cold', v: { exposure: 0, contrast: 1.1, saturation: -5, warmth: -0.45, vignette: 0.25, grain: 0.05 } },
  punch: { label: 'Punchy', v: { exposure: 0, contrast: 1.35, saturation: 30, warmth: 0, vignette: 0.35, grain: 0.08 } },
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

    this.fish = 0; this.fishTan = 1; this.fishOn = false;
    this.fishPP = new PostProcess('fisheye', 'fisheye', ['strength', 'tanC', 'aspect'], null, 1, cam);
    this.fishPP.onApply = (fx) => {
      fx.setFloat('strength', this.fish); fx.setFloat('tanC', this.fishTan); fx.setFloat('aspect', this.engine.getAspectRatio(cam));
    };
    cam.detachPostProcess(this.fishPP);
    this.lfx = null; this.lfxOn = false;
    this.lfxPP = new PostProcess('lensfx', 'lensfx', ['zPhase', 'zAmt', 'gKind', 'gAmt', 'gSeed', 'uT', 'aspect'], null, 1, cam);
    this.lfxPP.onApply = (fx) => {
      const L = this.lfx || {};
      fx.setFloat('zPhase', ((L.loop || 0) % 1 + 1) % 1); fx.setFloat('zAmt', L.loopAmt || 0);
      fx.setFloat('gKind', GLITCH_KIND[L.glitch] || 0); fx.setFloat('gAmt', L.gamt || 0); fx.setFloat('gSeed', L.seed || 0);
      fx.setFloat('uT', L.t || 0); fx.setFloat('aspect', this.engine.getAspectRatio(cam));
    };
    cam.detachPostProcess(this.lfxPP);

    this.bgTex = new DynamicTexture('bgTex', { width: 256, height: 256 }, scene, false);
    this.bgLayer = new Layer('bg', null, scene, true); this.bgLayer.texture = this.bgTex;

    this.mode = 'fast'; this.cfg = MODES.fast;
    this.ssao = null; this.env = null; this.floor = null; this.mirror = null;
    this.envSig = ''; this.worldSig = '';
    this.casters = () => [];
  }

  // Lens bend of this frame (set by the camera). The extra pass only runs while it is needed.
  syncLens() {
    const cam = this.camera, want = (cam.fish || 0) > 0.002;
    this.fish = cam.fish || 0; this.fishTan = cam.fishTan || 1;
    if (want !== this.fishOn) { this.fishOn = want; if (want) cam.attachPostProcess(this.fishPP); else cam.detachPostProcess(this.fishPP); }
    const L = (this.lfx = cam.fx || null), lw = !!L && (L.loopAmt > 0.002 || (L.glitch !== 'none' && L.gamt > 0.002));
    if (lw !== this.lfxOn) { this.lfxOn = lw; if (lw) cam.attachPostProcess(this.lfxPP); else cam.detachPostProcess(this.lfxPP); }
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
    // darker ground half: glossy surfaces get a clear light-above / dark-below split
    const low = g.createLinearGradient(0, H * 0.5, 0, H);
    low.addColorStop(0, 'rgba(0,0,0,0.25)'); low.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = low; g.fillRect(0, H * 0.5, W, H * 0.5);
    // crisp softboxes: sharp reflections on shiny surfaces, none on matte ones
    for (const [col, x, y, w, h] of spec.panels) {
      g.shadowColor = col; g.shadowBlur = 14; g.fillStyle = col;
      g.fillRect(x * W, y * H, w * W, h * H);
    }
    // a thin horizon strip, the classic product-shot line across chrome and glass
    g.shadowColor = '#fff'; g.shadowBlur = 8; g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(0, H * 0.49, W, H * 0.01);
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
    const sig = [w.bg, w.bgTop, w.bgBottom].join('|');
    if (sig !== this.worldSig) {
      this.worldSig = sig;
      const ctx = this.bgTex.getContext(), N = 256;
      const g = w.bg === 'radial' ? ctx.createRadialGradient(N / 2, N * 0.42, 0, N / 2, N * 0.42, N * 0.75) : ctx.createLinearGradient(0, 0, 0, N);
      g.addColorStop(0, w.bg === 'solid' ? w.bgBottom : w.bgTop); g.addColorStop(1, w.bgBottom);
      ctx.fillStyle = g; ctx.fillRect(0, 0, N, N); this.bgTex.update();
      const b = hex(w.bgBottom); this.scene.clearColor = new Color4(b.r, b.g, b.b, 1);
    }
    const fsig = [w.floor, this.cfg.mirror].join('|');
    if (fsig !== this.floorSig) { this.floorSig = fsig; this.buildFloor(w); }
    if (this.floor && w.floorColor !== this.floorCol) { this.floorCol = w.floorColor; this.floor.material.albedoColor = hex(w.floorColor); }
    this.syncBgImage(w);
  }

  // Background image: loaded once from the project's files, cropped to fill the frame.
  syncBgImage(w) {
    const want = w.bg === 'image' && w.bgImage ? w.bgImage : null;
    if (want !== this.bgImageId) {
      this.bgImageId = want;
      if (this.bgImage) { this.bgImage.dispose(); this.bgImage = null; }
      if (want) assetGet(want).then((a) => {
        if (!a || this.bgImageId !== want) return;
        const url = URL.createObjectURL(a.files[0].blob);
        const t = new Texture(url, this.scene, true, true, Texture.TRILINEAR_SAMPLINGMODE, () => { URL.revokeObjectURL(url); this.bgImage = t; });
        t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      });
    }
    const L = this.bgLayer, img = want && this.bgImage;
    L.texture = img || this.bgTex;
    if (img) {
      const s = img.getSize(), ia = s.width / s.height, va = this.engine.getAspectRatio(this.camera);
      if (va > ia) { L.scale.set(1, ia / va); L.offset.set(0, (1 - ia / va) / 2); } else { L.scale.set(va / ia, 1); L.offset.set((1 - va / ia) / 2, 0); }
      const d = w.bgDim ?? 1; L.color.set(d, d, d, 1);
    } else { L.scale.set(1, 1); L.offset.set(0, 0); L.color.set(1, 1, 1, 1); }
  }

  // Final color grade on top of the mood: exposure, contrast, saturation, warmth, vignette, grain.
  applyGrade(gr, mood) {
    const ip = this.scene.imageProcessingConfiguration, cc = ip.colorCurves, pp = this.pipeline;
    ip.exposure = mood.exposure * Math.pow(2, gr.exposure);
    ip.contrast = gr.contrast;
    cc.globalSaturation = mood.mono ? -100 : gr.saturation;
    cc.globalHue = gr.warmth >= 0 ? 30 : 210; cc.globalDensity = Math.abs(gr.warmth) * 60;
    ip.vignetteEnabled = gr.vignette > 0.001;
    ip.vignetteWeight = gr.vignette * 4; ip.vignetteStretch = 0.5; ip.vignetteColor = new Color4(0, 0, 0, 0);
    ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
    pp.grainEnabled = gr.grain > 0.001;
    if (pp.grainEnabled) { pp.grain.intensity = gr.grain * 25; pp.grain.animated = true; }
  }

  buildFloor(w) {
    // keep shared textures (fade, environment) alive: dispose only the floor's own material
    if (this.floor) { const m = this.floor.material; this.floor.dispose(); if (m) m.dispose(false, false); this.floor = null; }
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
