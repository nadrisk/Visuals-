// Screen effects: trails (feedback) + one combined shader for split / kaleidoscope / glitch / warp / color.
// Everything is driven by project time, so exports are deterministic.
import { Effect, PostProcess, PassPostProcess, Color3, Texture } from '@babylonjs/core';
import { pv } from '../core/params.js';

export const FX_PARAMS = {
  trails: { label: 'Trails (echo)', min: 0, max: 0.97, step: 0.01, def: 0, mod: true },
  rgbSplit: { label: 'RGB split', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  glitch: { label: 'Glitch blocks', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  kaleido: { label: 'Kaleidoscope', min: 0, max: 12, step: 1, def: 0, mod: false },
  kSpin: { label: 'Kaleido spin', min: -90, max: 90, step: 1, def: 10, unit: '°/s', mod: true },
  warp: { label: 'Warp', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  warpFreq: { label: 'Warp size', min: 0.2, max: 4, step: 0.01, def: 1, mod: false },
  zoomBlur: { label: 'Zoom blur', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  hue: { label: 'Hue shift', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  gradMap: { label: 'Gradient map', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  g0: { label: 'Shadows', type: 'color', def: '#12002a' },
  g1: { label: 'Mids', type: 'color', def: '#ff2d95' },
  g2: { label: 'Highlights', type: 'color', def: '#c8fff9' },
  posterize: { label: 'Posterize', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  pixelate: { label: 'Pixelate', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  invert: { label: 'Invert', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  scanlines: { label: 'Scanlines', min: 0, max: 1, step: 0.01, def: 0, mod: true },
  grain: { label: 'Film grain', min: 0, max: 1, step: 0.01, def: 0, mod: true },
};
export const MIRRORS = [['0', 'Off'], ['1', 'Left ↔ right'], ['2', 'Top ↕ bottom'], ['3', 'Four-way']];

const kick = (amt) => ({ src: 'kick', amt });
export const FX_PRESETS = {
  clean: { label: 'Clean (no effects)', v: {} },
  dreamy: { label: 'Dreamy', v: { trails: 0.6, warp: 0.25, warpFreq: 0.6, hue: 0.0 }, mods: { hue: { src: 'lfo2', amt: 0.25 } } },
  dubstep: { label: 'Dubstep glitch', v: { rgbSplit: 0.15, glitch: 0.05, scanlines: 0.25, grain: 0.3, zoomBlur: 0 }, mods: { rgbSplit: kick(0.7), glitch: kick(0.8), zoomBlur: kick(0.6) } },
  kaleido: { label: 'Kaleido trip', v: { kaleido: 6, kSpin: 15, trails: 0.45, hue: 0 }, mods: { hue: { src: 'lfo2', amt: 0.4 }, kSpin: { src: 'bass', amt: 0.25 } } },
  vhs: { label: 'VHS tape', v: { scanlines: 0.55, rgbSplit: 0.25, grain: 0.5, warp: 0.08, warpFreq: 2.5, posterize: 0.15 } },
  duotone: { label: 'Duotone pink / cyan', v: { gradMap: 1, g0: '#0a0020', g1: '#ff2d95', g2: '#b8fff7' } },
  acid: { label: 'Acid melt', v: { warp: 0.6, warpFreq: 1.4, trails: 0.75, hue: 0, rgbSplit: 0.2 }, mods: { hue: { src: 'lfo1', amt: 0.5 }, warp: { src: 'bass', amt: 0.3 } } },
  pixel: { label: '8-bit', v: { pixelate: 0.55, posterize: 0.6 } },
};

Effect.ShadersStore.nvTrailFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D prevSampler;
uniform float decay;
void main() {
  vec4 c = texture2D(textureSampler, vUV);
  vec4 p = texture2D(prevSampler, vUV);
  gl_FragColor = vec4(max(c.rgb, p.rgb * decay), 1.0);
}`;

Effect.ShadersStore.nvFxFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 res;
uniform float time, rgbSplit, kaleido, kSpin, mirrorMode, glitch, scan, warp, warpFreq, zoomBlur, hue, gradMap, invert, poster, pixel, grain;
uniform vec3 g0, g1, g2;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hueRot(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
vec3 samp(vec2 u, vec2 d, float s) {
  return vec3(texture2D(textureSampler, u + d * s).r, texture2D(textureSampler, u).g, texture2D(textureSampler, u - d * s).b);
}
void main() {
  vec2 uv = vUV;
  float aspect = res.x / res.y;
  if (pixel > 0.001) { float n = mix(420.0, 22.0, pixel); vec2 g = vec2(n * aspect, n); uv = (floor(uv * g) + 0.5) / g; }
  if (mirrorMode > 0.5 && mirrorMode < 1.5) uv.x = 0.5 - abs(uv.x - 0.5);
  else if (mirrorMode > 1.5 && mirrorMode < 2.5) uv.y = 0.5 + abs(uv.y - 0.5);
  else if (mirrorMode > 2.5) { uv.x = 0.5 - abs(uv.x - 0.5); uv.y = 0.5 + abs(uv.y - 0.5); }
  if (kaleido >= 2.0) {
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    float r = length(p), a = atan(p.y, p.x) + kSpin, seg = 6.2831853 / kaleido;
    a = mod(a, seg); a = abs(a - seg * 0.5);
    uv = r * vec2(cos(a), sin(a)) / vec2(aspect, 1.0) + 0.5;
  }
  if (warp > 0.001) uv += warp * 0.035 * vec2(sin(uv.y * warpFreq * 9.0 + time * 2.1), cos(uv.x * warpFreq * 9.0 + time * 1.7));
  if (glitch > 0.001) {
    float bt = floor(time * 14.0), row = floor(uv.y * 22.0);
    if (hash(vec2(row, bt)) < glitch * 0.6) uv.x += (hash(vec2(row + 7.0, bt)) - 0.5) * 0.3 * glitch;
  }
  vec2 d = uv - 0.5;
  float s = rgbSplit * 0.03 + glitch * 0.02 * step(0.6, hash(vec2(floor(time * 20.0), 3.0)));
  vec3 col;
  if (zoomBlur > 0.001) {
    col = vec3(0.0);
    for (int i = 0; i < 12; i++) { float k = 1.0 - zoomBlur * 0.18 * float(i) / 11.0; col += samp(0.5 + d * k, d, s); }
    col /= 12.0;
  } else col = samp(uv, d, s);
  if (hue > 0.001) col = hueRot(col, hue * 6.2831853);
  if (gradMap > 0.001) {
    float l = clamp(dot(col, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
    vec3 gm = l < 0.5 ? mix(g0, g1, l * 2.0) : mix(g1, g2, l * 2.0 - 1.0);
    col = mix(col, gm, gradMap);
  }
  if (poster > 0.001) { float lv = mix(24.0, 3.0, poster); col = floor(col * lv + 0.5) / lv; }
  col = mix(col, 1.0 - col, invert);
  if (scan > 0.001) col *= 1.0 - scan * 0.4 * (0.5 + 0.5 * sin(vUV.y * 900.0));
  if (grain > 0.001) col += (hash(vUV * 997.0 + fract(time * 7.13)) - 0.5) * grain * 0.3;
  gl_FragColor = vec4(col, 1.0);
}`;

const hex3 = (h) => Color3.FromHexString(h);

export class FX {
  constructor(stage) {
    const cam = stage.camera, eng = stage.engine;
    this.u = { decay: 0, time: 0, mirror: 0 };
    this.trail = new PostProcess('nvTrail', 'nvTrail', ['decay'], ['prevSampler'], 1, cam, Texture.BILINEAR_SAMPLINGMODE, eng);
    this.copy = new PassPostProcess('nvCopy', 1, cam, Texture.BILINEAR_SAMPLINGMODE, eng);
    this.hold = new PassPostProcess('nvHold', 1, cam, Texture.BILINEAR_SAMPLINGMODE, eng);
    this.fx = new PostProcess('nvFx', 'nvFx',
      ['res', 'time', 'rgbSplit', 'kaleido', 'kSpin', 'mirrorMode', 'glitch', 'scan', 'warp', 'warpFreq', 'zoomBlur', 'hue', 'gradMap', 'invert', 'poster', 'pixel', 'grain', 'g0', 'g1', 'g2'],
      [], 1, cam, Texture.BILINEAR_SAMPLINGMODE, eng);
    this.trail.onApply = (e) => {
      e.setTextureFromPostProcess('prevSampler', this.hold);
      e.setFloat('decay', this.u.decay);
    };
    this.fx.onApply = (e) => {
      const u = this.u;
      e.setFloat2('res', this.fx.width, this.fx.height);
      for (const k of ['time', 'rgbSplit', 'kaleido', 'kSpin', 'glitch', 'warp', 'warpFreq', 'zoomBlur', 'hue', 'gradMap', 'invert', 'pixel', 'grain']) e.setFloat(k, u[k] || 0);
      e.setFloat('mirrorMode', u.mirror); e.setFloat('scan', u.scanlines || 0); e.setFloat('poster', u.posterize || 0); e.setFloat('pixel', u.pixelate || 0);
      e.setColor3('g0', u.g0); e.setColor3('g1', u.g1); e.setColor3('g2', u.g2);
    };
  }

  update(fx, t, fps = 60) {
    const u = this.u;
    for (const k in FX_PARAMS) {
      const s = FX_PARAMS[k];
      if (s.type === 'color') u[k] = hex3(fx[k] || s.def);
      else u[k] = pv(fx, k, FX_PARAMS, t);
    }
    u.decay = Math.pow(u.trails, 30 / fps); // same trail length at any frame rate
    u.kSpin = (u.kSpin * Math.PI / 180) * t;
    u.kaleido = Math.round(u.kaleido);
    u.mirror = parseInt(fx.mirror || '0');
    u.time = t;
  }
}
