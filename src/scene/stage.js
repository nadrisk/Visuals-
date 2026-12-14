// Engine, camera, reflections environment, background and floor.
import {
  Engine, Scene, Color3, Color4, Vector3, MeshBuilder, PBRMaterial, DynamicTexture, Layer, Texture,
  EquiRectangularCubeTexture, MirrorTexture, Plane, DefaultRenderingPipeline, SSAO2RenderingPipeline,
  ImageProcessingConfiguration, FreeCamera, ColorCurves, PostProcess, ShaderStore, RenderTargetTexture, PassPostProcess, ProceduralTexture,
} from './bjs.js';
import { buildPano, panoColors, drawBlurred, revolve, domeProfile, roomProfile, ROOM_EYE, PANO_W, PANO_H } from './backdrop.js';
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
// Datamosh: each block of the picture is pushed along its own motion vector, reading from the
// previous output (histSampler), and only a few blocks refresh each frame, like a codec that lost
// its keyframes. Kaleido: mirrored wedges. In "behind" mode the objects (maskSampler: the objects
// rendered alone) stay sharp on top, and the effect is made from them.
ShaderStore.ShadersStore.lensfxFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler, histSampler, maskSampler;
uniform float zPhase, zAmt, gKind, gAmt, gSeed, uT, aspect, gLayer, kSeg, kSpin, kZoom, mBlock, mDir, mReset, mDt, mFrame;
uniform vec2 res;
float hash(vec2 p, float s) { return fract(sin(dot(p, vec2(127.1, 311.7)) + s * 74.7) * 43758.5453); }
vec2 mirror(vec2 u) { return 1.0 - abs(1.0 - mod(abs(u), 2.0)); }
vec3 pic(vec2 uv) {
  if (zAmt < 0.001) return texture2D(textureSampler, uv).rgb;
  vec3 acc = texture2D(textureSampler, uv).rgb * 1e-3; float tot = 1e-3;
  for (int k = 0; k < 4; k++) {
    float l = (float(k) + zPhase) / 4.0, S = exp(mix(log(0.16), log(3.2), l));
    vec2 q = 0.5 + (uv - 0.5) / S;
    vec2 c = (q - 0.5) * 2.0; c.x *= aspect;
    float e = 1.0 - smoothstep(0.35 * aspect, 1.05 * aspect, length(c));
    float w = sin(3.14159 * l); w = w * w * e;
    acc += texture2D(textureSampler, clamp(q, 0.0, 1.0)).rgb * w; tot += w;
  }
  return mix(texture2D(textureSampler, uv).rgb, acc / tot, zAmt);
}
float mask(vec2 uv) { return gLayer > 0.5 ? 0.0 : texture2D(maskSampler, uv).a; }
vec2 kal(vec2 uv) {
  vec2 p = uv - 0.5; p.x *= aspect; p /= kZoom;
  float r = length(p), seg = 6.28318 / kSeg, a = atan(p.y, p.x) + kSpin;
  a = mod(a, seg); a = abs(a - seg * 0.5);
  p = vec2(cos(a), sin(a)) * r; p.x /= aspect; return mirror(p + 0.5);
}
void main(void) {
  vec2 uv = vUV; vec3 cur = pic(uv); float m0 = mask(uv);
  vec3 col = cur;
  if (gKind > 0.5 && gKind < 1.5) {           // kaleido
    vec2 k = kal(uv); vec3 kc = pic(k);
    if (gLayer > 0.5) col = mix(cur, kc, gAmt);
    else { float mk = texture2D(maskSampler, k).a; col = mix(cur, kc, mk * gAmt); col = mix(col, cur, m0); }
  } else if (gKind > 1.5) {                   // datamosh
    vec2 bs = vec2(mBlock / 720.0) * vec2(res.y / res.x, 1.0), blk = floor(uv / bs), bc = (blk + 0.5) * bs;
    float h1 = hash(blk, gSeed), h2 = hash(blk + 17.0, gSeed);
    vec2 d = mDir < 0.5 ? vec2(1.0, 0.0) : mDir < 1.5 ? vec2(-1.0, 0.0) : mDir < 2.5 ? vec2(0.0, 1.0) : mDir < 3.5 ? vec2(0.0, -1.0) : vec2(0.0);
    vec2 p = bc - 0.5; p.x *= aspect;
    if (mDir > 3.5 && mDir < 4.5) d = normalize(vec2(-p.y, p.x) + 1e-4);
    if (mDir > 4.5) d = normalize(p + 1e-4);
    d.x /= aspect;
    vec2 flow = (d * (0.5 + h1) + (vec2(h1, h2) - 0.5) * 0.9) * (0.0035 + 0.006 * gAmt) * mDt;
    vec3 moved = texture2D(histSampler, uv - flow).rgb;
    // a few blocks catch up with the real picture each frame; more when the amount is low
    float fresh = step(hash(blk, mFrame), mix(0.2, 0.004, gAmt));
    // bleed: moving blocks borrow a little of the new picture's color, like a P-frame
    vec3 held = mix(moved, cur, 0.02 + 0.05 * (1.0 - gAmt));
    col = mix(held, cur, max(fresh, mReset));
    col = mix(col, cur, m0); // behind: the objects stay sharp and keep painting into the smear
  }
  gl_FragColor = vec4(col, 1.0);
}`;
// Painted backgrounds, drawn by the graphics card and flowing slowly. Marble: poured paint in four
// colors, swirled by warped noise. Sky: a bright sky with soft white brush streaks drifting across.
ShaderStore.ShadersStore.paintbgPixelShader = `
precision highp float;
varying vec2 vUV;
uniform float kind, t, aspect;
uniform vec3 c0, c1, c2, c3;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
void main(void) {
  vec2 p = vec2((vUV.x - 0.5) * max(aspect, 1.0), (vUV.y - 0.5) * max(1.0 / aspect, 1.0));
  vec3 col;
  if (kind < 0.5) {
    vec2 q = p * 2.2;
    vec2 w1 = vec2(fbm(q + vec2(0.0, t * 0.05)), fbm(q + vec2(5.2, 1.3) - t * 0.04));
    vec2 w2 = vec2(fbm(q + 3.5 * w1 + vec2(1.7, 9.2) + t * 0.03), fbm(q + 3.5 * w1 + vec2(8.3, 2.8)));
    float v = fbm(q + 3.0 * w2);
    float b = fract(v * 3.2 + w2.x * 0.8);
    float e = 0.06;
    col = c0;
    col = mix(col, c1, smoothstep(0.25 - e, 0.25 + e, b));
    col = mix(col, c2, smoothstep(0.5 - e, 0.5 + e, b));
    col = mix(col, c3, smoothstep(0.75 - e, 0.75 + e, b));
    col = mix(col, c0, smoothstep(0.96, 1.0, b));
    col *= 0.88 + 0.2 * smoothstep(0.3, 0.9, fbm(q * 3.0 + w1));   // a little paint sheen
  } else {
    col = mix(c1, c0, smoothstep(-0.6, 0.6, p.y));
    float acc = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i), sp = 0.02 + 0.015 * fi;
      vec2 r = vec2(p.x * (0.9 + 0.3 * fi) - t * sp, p.y * (3.2 + fi) + fi * 1.7);
      r.y += 0.5 * fbm(vec2(r.x * 1.3, fi * 3.1));
      float s = fbm(r * vec2(1.4, 1.0) + fi * 11.0);
      acc = max(acc, smoothstep(0.56, 0.66, s) * (0.65 + 0.35 * fbm(r * 4.0)));
    }
    col = mix(col, mix(c2, vec3(1.0), 0.6), acc * 0.9);
    col = mix(col, c3, 0.25 * smoothstep(0.62, 0.78, fbm(p * vec2(1.0, 4.0) + vec2(t * 0.01, 3.0))));
  }
  gl_FragColor = vec4(col, 1.0);
}`;
export const PAINTED = { marble: 0, sky: 1 };

const GLITCH_KIND = { none: 0, kaleido: 1, mosh: 2 };
const MOSH_DIR = { right: 0, left: 1, up: 2, down: 3, swirl: 4, burst: 5 };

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
    this.lfx = null; this.lfxOn = false; this.hist = null; this.hi = 0; this.lastT = null; this.lastReset = null; this.frameN = 0; this.reset = 1; this.dt = 1;
    this.lfxPP = new PostProcess('lensfx', 'lensfx', ['zPhase', 'zAmt', 'gKind', 'gAmt', 'gSeed', 'uT', 'aspect', 'gLayer', 'kSeg', 'kSpin', 'kZoom', 'mBlock', 'mDir', 'mReset', 'mDt', 'mFrame', 'res'],
      ['histSampler', 'maskSampler'], 1, cam);
    this.lfxPP.onApply = (fx) => {
      const L = this.lfx || {}, g = L.g || {};
      fx.setFloat('zPhase', ((L.loop || 0) % 1 + 1) % 1); fx.setFloat('zAmt', L.loopAmt || 0);
      fx.setFloat('gKind', GLITCH_KIND[L.glitch] || 0); fx.setFloat('gAmt', L.gamt || 0); fx.setFloat('gSeed', L.seed || 0);
      fx.setFloat('uT', L.t || 0); fx.setFloat('aspect', this.engine.getAspectRatio(cam));
      fx.setFloat('gLayer', g.layer ?? 1); fx.setFloat('kSeg', g.seg || 6); fx.setFloat('kSpin', g.spin || 0); fx.setFloat('kZoom', g.kzoom || 1);
      fx.setFloat('mBlock', g.block || 16); fx.setFloat('mDir', MOSH_DIR[g.dir] || 0);
      fx.setFloat('mReset', this.reset); fx.setFloat('mDt', this.dt); fx.setFloat('mFrame', this.frameN % 997);
      fx.setFloat2('res', this.lfxPP.width || 1, this.lfxPP.height || 1);
      fx.setTexture('histSampler', this.hist ? this.hist[1 - this.hi] : this.blankTex());
      fx.setTexture('maskSampler', this.maskRT && g.layer === 0 ? this.maskRT : this.blankTex());
    };
    cam.detachPostProcess(this.lfxPP);
    // copies the glitch output to the screen, while the output itself is kept for the next frame
    this.tailPP = new PassPostProcess('lfxTail', 1, cam);
    cam.detachPostProcess(this.tailPP);
    this.maskRT = null;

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
    if (lw !== this.lfxOn) {
      this.lfxOn = lw;
      if (lw) { cam.attachPostProcess(this.lfxPP); cam.attachPostProcess(this.tailPP); }
      else { cam.detachPostProcess(this.lfxPP); cam.detachPostProcess(this.tailPP); this.tailPP.restoreDefaultInputTexture(); }
    }
    const g = lw && L.glitch !== 'none' ? L.g : null;
    this.syncMask(!!g && g.layer === 0);
    if (!lw) { this.lastT = null; return; }
    // datamosh needs the previous output: two textures swap roles every frame
    const mosh = L.glitch === 'mosh';
    if (mosh) {
      this.ensureHist(); this.hi ^= 1; this.frameN++;
      this.tailPP.inputTexture = this.hist[this.hi].renderTarget;
      const dt = this.lastT == null ? 1 : L.t - this.lastT;
      this.reset = this.lastT == null || dt < -1e-4 || dt > 0.3 || g.resetKey !== this.lastReset ? 1 : 0;
      this.dt = Math.max(0, Math.min(3, dt * 60)); this.lastT = L.t; this.lastReset = g.resetKey;
    } else { this.lastT = null; this.tailPP.restoreDefaultInputTexture(); }
  }

  blankTex() {
    if (!this.blank) { this.blank = new DynamicTexture('blank', { width: 4, height: 4 }, this.scene, false); const c = this.blank.getContext(); c.clearRect(0, 0, 4, 4); this.blank.hasAlpha = true; this.blank.update(); }
    return this.blank;
  }

  ensureHist() {
    const w = this.engine.getRenderWidth(), h = this.engine.getRenderHeight();
    if (this.hist && this.hist[0].getSize().width === w && this.hist[0].getSize().height === h) return;
    if (this.hist) this.hist.forEach((t) => t.dispose());
    this.hist = [0, 1].map((i) => new RenderTargetTexture('moshHist' + i, { width: w, height: h }, this.scene, false, false));
    this.hist.forEach((t) => { t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; });
    this.lastT = null;
  }

  // The objects alone, for effects that go behind them. Rendered only while needed, at half size.
  syncMask(on) {
    if (!on) { if (this.maskRT) { const i = this.scene.customRenderTargets.indexOf(this.maskRT); if (i >= 0) this.scene.customRenderTargets.splice(i, 1); this.maskRT.dispose(); this.maskRT = null; } return; }
    if (!this.maskRT) {
      const rt = (this.maskRT = new RenderTargetTexture('objMask', { ratio: 0.5 }, this.scene, false, true));
      rt.clearColor = new Color4(0, 0, 0, 0); rt.activeCamera = this.camera;
      this.scene.customRenderTargets.push(rt);
    }
    this.maskRT.renderList = this.casters();
  }

  setMode(mode) {
    this.mode = MODES[mode] ? mode : 'fast'; this.cfg = MODES[this.mode];
    const mgr = this.scene.postProcessRenderPipelineManager;
    if (this.cfg.ssao) {
      if (!this.ssao) {
        this.ssao = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.75, blurRatio: 1 }, [this.camera], true);
        this.ssao.radius = 1.2; this.ssao.totalStrength = 1.1; this.ssao.samples = 16; this.ssao.expensiveBlur = true; this.ssao.maxZ = 60;
        // The shading pass draws plain shapes: leave out parts whose shape a material changes
        // (slices, bends, spikes), or it shades their untouched outline (a ghost of the model).
        const gb = this.scene.geometryBufferRenderer, mrt = gb && gb.getGBuffer();
        if (mrt) mrt.getCustomRenderList = (i, list, len) => { const out = []; for (let k = 0; k < len; k++) { const m = list[k], mt = m.material; if (!mt || !mt.shadowDepthWrapper) out.push(m); } return out; };
      } else mgr.attachCamerasToRenderPipeline('ssao', this.camera);
    } else if (this.ssao) mgr.detachCamerasFromRenderPipeline('ssao', this.camera);
    this.worldSig = ''; // mirror resolution may change
  }

  // Reflection environment: a painted studio (gradient + soft boxes) matching the light mood.
  buildEnv(spec) {
    if (this.envOverride) return; // the background image is the environment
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
  rotateEnv(rad) { this.envRot = rad; if (this.env && !this.envOverride) this.env.rotationY = rad; }

  syncWorld(w, t = 0) {
    this.syncPaint(w, t);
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

  // Painted background (marble, sky): rendered only while it is the background.
  syncPaint(w, t) {
    const k = PAINTED[w.bg];
    this.paintOn = k !== undefined;
    if (!this.paintOn) { if (this.paint) this.paint.refreshRate = 0; return; }
    if (!this.paint) this.paint = new ProceduralTexture('paintbg', 512, 'paintbg', this.scene, null, false);
    const P = this.paint, cols = w.bgCols && w.bgCols.length >= 4 ? w.bgCols : [w.bgTop, w.bgBottom, '#ffffff', w.bgTop];
    P.refreshRate = 1;
    P.setFloat('kind', k); P.setFloat('t', t * (w.bgSpeed ?? 1)); P.setFloat('aspect', this.engine.getAspectRatio(this.camera));
    P.setColor3('c0', hex(cols[0])); P.setColor3('c1', hex(cols[1])); P.setColor3('c2', hex(cols[2])); P.setColor3('c3', hex(cols[3]));
  }

  // Background image: loaded once from the project's files and turned into a panorama that builds
  // a place around the objects (see backdrop.js).
  syncBgImage(w) {
    const want = w.bg === 'image' && w.bgImage ? w.bgImage : null;
    if (want !== this.bgImageId) {
      this.bgImageId = want; this.img = null; this.pano = null; this.imgCols = null; this.panoSig = '';
      if (this.imgEnv) { if (this.scene.environmentTexture === this.imgEnv) this.scene.environmentTexture = this.env; this.imgEnv.dispose(); this.imgEnv = null; }
      if (want) assetGet(want).then((a) => {
        if (!a || this.bgImageId !== want) return;
        const url = URL.createObjectURL(a.files[0].blob), im = new Image();
        im.onload = () => {
          URL.revokeObjectURL(url); if (this.bgImageId !== want) return;
          this.img = im; this.pano = buildPano(im); this.imgCols = panoColors(this.pano); this.panoSig = '';
          const env = new EquiRectangularCubeTexture(this.pano.toDataURL('image/jpeg', 0.9), this.scene, 256, false, true, () => {
            if (this.bgImageId !== want) { env.dispose(); return; }
            env.lodGenerationScale = 0.8; this.imgEnv = env; if (this.envOverride) this.scene.environmentTexture = env;
          });
        };
        im.src = url;
      });
    }
    const img = want && this.img, build = img ? w.bgBuild || 'surround' : null;
    this.imgBuild = build;
    if (img) {
      const blur = w.bgBlur ?? 0.15, sig = build + '|' + blur.toFixed(2);
      if (sig !== this.panoSig) {
        this.panoSig = sig;
        if (build === 'flat') {
          const k = Math.min(1, 1024 / Math.max(img.width, img.height)), fw = Math.round(img.width * k), fh = Math.round(img.height * k);
          if (!this.flatTex || this.flatTex.getSize().width !== fw || this.flatTex.getSize().height !== fh) {
            if (this.flatTex) this.flatTex.dispose();
            this.flatTex = new DynamicTexture('bgFlat', { width: fw, height: fh }, this.scene, true); this.flatTex.wrapU = this.flatTex.wrapV = Texture.CLAMP_ADDRESSMODE;
          }
          drawBlurred(this.flatTex.getContext(), img, fw, fh, blur); this.flatTex.update();
        } else {
          if (!this.panoTex) { this.panoTex = new DynamicTexture('bgPano', { width: PANO_W, height: PANO_H }, this.scene, true); this.panoTex.wrapV = Texture.CLAMP_ADDRESSMODE; }
          drawBlurred(this.panoTex.getContext(), this.pano, PANO_W, PANO_H, blur); this.panoTex.update();
        }
      }
    }
    // the image lights the scene: reflections and ambient color come from it
    const envOn = !!img && w.bgLight !== false;
    if (envOn !== this.envOverride) { this.envOverride = envOn; this.envSig = ''; }
    if (envOn && this.imgEnv) this.scene.environmentTexture = this.imgEnv;
    else if (!envOn && this.env && this.scene.environmentTexture !== this.env) this.scene.environmentTexture = this.env;
    const dome = build === 'surround', room = build === 'backdrop';
    if (dome && !this.dome) {
      const m = (this.dome = revolve('bgDome', this.scene, domeProfile(), 0, 64));
      m.scaling.setAll(400); m.infiniteDistance = true; m.applyFog = false;
      // unlit: the picture shows as it is (its color times the brightness)
      const mt = new PBRMaterial('bgDomeM', this.scene); mt.unlit = true; mt.backFaceCulling = false; mt.fogEnabled = false;
      mt.albedoTexture = this.panoTex; mt.albedoColor = new Color3(1, 1, 1); m.material = mt;
    }
    if (room && !this.room) {
      const m = (this.room = revolve('bgRoom', this.scene, roomProfile(), ROOM_EYE, 96));
      const mt = new PBRMaterial('bgRoomM', this.scene); mt.metallic = 0; mt.roughness = 1; mt.backFaceCulling = false; mt.environmentIntensity = 0;
      mt.albedoTexture = this.panoTex; mt.emissiveTexture = this.panoTex; mt.albedoColor = new Color3(0.5, 0.5, 0.5);
      m.material = mt; m.receiveShadows = true;
    }
    if (this.dome) this.dome.setEnabled(dome);
    if (this.room) this.room.setEnabled(room);
    if (this.floor) this.floor.setEnabled(!room);
    const L = this.bgLayer;
    L.isEnabled = !dome && !room;
    L.texture = build === 'flat' && this.flatTex ? this.flatTex : this.paintOn ? this.paint : this.bgTex;
    if (build !== 'flat') { L.scale.set(1, 1); L.offset.set(0, 0); L.color.set(1, 1, 1, 1); }
  }

  // Place and animate the image background for this frame: b = scene bounds, kick = 0..1 envelope.
  syncBackdrop(w, b, t, kick) {
    const build = this.imgBuild; if (!build) return;
    const D2R = Math.PI / 180, rot = ((w.bgTurn || 0) + (w.bgDrift || 0) * t) * D2R;
    const d = (w.bgDim ?? 1) * (1 + (w.bgPulse || 0) * kick * 0.8);
    if (build === 'flat') {
      const img = this.img, ia = img.width / img.height, va = this.engine.getAspectRatio(this.camera), L = this.bgLayer;
      const z = 1 / (1 + (w.bgPulse || 0) * kick * 0.12 + ((w.bgDrift || 0) ? 0.08 : 0)); // fill the frame (crop, never bars), zoom on the kick
      let sx = 1, sy = 1; if (va > ia) sy = ia / va; else sx = va / ia;
      sx *= z; sy *= z;
      const pan = (w.bgDrift || 0) ? Math.sin(t * (w.bgDrift || 0) * 0.02) : 0;
      L.scale.set(sx, sy); L.offset.set((1 - sx) / 2 + pan * (1 - sx) / 2, (1 - sy) / 2);
      L.color.set(d, d, d, 1);
      return;
    }
    if (this.imgEnv) this.imgEnv.rotationY = -rot;
    if (build === 'surround' && this.dome) { this.dome.rotation.y = rot; this.dome.material.albedoColor.set(d, d, d); }
    if (build === 'backdrop' && this.room) {
      const R = Math.max(6, b.R * 7);
      this.room.position.set(b.C.x, 0, b.C.z); this.room.scaling.setAll(R); this.room.rotation.y = rot;
      this.room.material.emissiveColor = new Color3(0.75 * d, 0.75 * d, 0.75 * d);
    }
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
