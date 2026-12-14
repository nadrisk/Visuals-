// Deform: bends the object's shape on the graphics card (twist, bend, bulge, melt, wobble).
// Done in the object's own space, so copies, slices and echoes deform the same way, and it costs
// nothing on the CPU. Normals are rebuilt from the bent surface so lighting follows the new shape.
import { MaterialPluginBase, Matrix, RegisterClass } from './bjs.js';
import { trig } from './rhythm.js';
import { keyValue } from './motion.js';
import { modV } from './lfo.js';

export const DEFORMS = [['twist', 'Twist'], ['bend', 'Bend'], ['bulge', 'Bulge'], ['melt', 'Melt'], ['wobble', 'Wobble']];
export const DEFORM_HINT = {
  twist: 'Wrings it around its middle. Below 0 twists the other way.',
  bend: 'Curves it over like a reed. Direction sets which way.',
  bulge: 'Swells the middle out; below 0 pinches it in.',
  melt: 'Sags from the top and spreads into a puddle.',
  wobble: 'Jelly: sways by itself and jiggles harder on each kick.',
};
const KIND = { twist: 0, bend: 1, bulge: 2, melt: 3, wobble: 4 };
export const deformRange = (kind) => (kind === 'melt' || kind === 'wobble' ? [0, 1] : [-1, 1]);
export const defaultDeform = () => ({ kind: 'twist', amount: 0.5, angle: 0, speed: 1 });
export const defaultBloom = () => ({ amount: 0.7, petals: 6, spin: 0.25 });

// Amount and wobble phase at time t (keys, LFO and, for wobble, a kick on each hit).
export function deformValues(project, o, t, ctx, mods) {
  const D = o.deform, cues = undefined;
  let a = keyValue(project, o.id, 'deform.amount', t, D.amount, cues);
  if (mods) a += modV(mods, `obj.${o.id}.deform`);
  const [lo, hi] = deformRange(D.kind);
  a = Math.max(lo * 1.5, Math.min(hi * 1.5, a));
  let phase = 0;
  if (D.kind === 'wobble') {
    const bpm = (ctx && ctx.bpm) || 120;
    phase = (t * bpm / 60) * Math.PI * (D.speed || 1);
    const h = ctx && ctx.hits ? trig(ctx, 'kick', t, false) : { dt: 1e9 };
    a *= 0.45 + (h.dt < 1e8 ? h.v * Math.exp(-h.dt / 0.3) : 0);
  }
  return { kind: KIND[D.kind] ?? 0, amount: a, phase };
}

const GLSL_FN = `
#ifdef DEFORM
float dfH3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dfN3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dfH3(i), dfH3(i + vec3(1, 0, 0)), f.x), mix(dfH3(i + vec3(0, 1, 0)), dfH3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dfH3(i + vec3(0, 0, 1)), dfH3(i + vec3(1, 0, 1)), f.x), mix(dfH3(i + vec3(0, 1, 1)), dfH3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 dfBloom(vec3 q) {
  float r = length(q); if (r < 1e-5) return q;
  vec3 d = q / r; float lon = atan(d.z, d.x) + dfB.y, lat = asin(clamp(d.y, -1.0, 1.0));
  float petal = pow(max(0.0, cos(dfA.w * lon)), 2.0) * cos(lat * 1.2);
  float crown = pow(max(0.0, d.y), 3.0) * (0.5 + 0.5 * cos(dfA.w * 2.0 * lon));
  float ripple = sin(lat * 7.0 + lon * 3.0 + dfB.y * 4.0);
  float spike = pow(dfN3(d * 7.0 + vec3(0.0, dfB.y * 0.5, 0.0)), 5.0) * 3.0;
  float f = 1.0 + dfB.x * ((0.25 + 0.75 * dfA.x) * 0.9 * petal + 0.3 * dfA.x * crown + 0.08 * dfA.y * ripple + 0.6 * dfA.z * spike);
  return q * f;
}
vec3 dfApply(vec3 q) {
  if (dfB.x > 0.0) q = dfBloom(q);
  float k = dfP.x, a = dfP.y, ph = dfP.z; vec3 h = dfH; float y = q.y / h.y;
  if (k > 4.5) return q;
  if (k < 0.5) { float an = a * 3.14159 * y, c = cos(an), s = sin(an); q.xz = vec2(c * q.x - s * q.z, s * q.x + c * q.z); }
  else if (k < 1.5) {
    vec2 d = dfDir; float u = dot(q.xz, d); vec2 w = q.xz - u * d; float kk = a * 1.0 / h.y;
    if (abs(kk) > 1e-4) { float r = 1.0 / kk, th = kk * (q.y + h.y); q.xz = w + (r - (r - u) * cos(th)) * d; q.y = -h.y + (r - u) * sin(th); }
  }
  else if (k < 2.5) { q.xz *= max(0.05, 1.0 + a * (1.0 - y * y) * 0.9); }
  else if (k < 3.5) {
    float t = clamp((y + 1.0) * 0.5, 0.0, 1.0), sag = t * (1.0 - a * 0.62 * t), low = pow(1.0 - sag, 3.0);
    float drip = 1.0 + a * 0.22 * low * sin(atan(q.z, q.x) * 6.0 + 1.3);
    q.xz *= (1.0 + a * 1.7 * low * (1.0 - sag)) * drip; q.y = -h.y + sag * 2.0 * h.y;
  }
  else { float w = a * 0.35 * h.y * (y + 1.0) * 0.5; q.x += w * sin(ph + y * 2.6); q.z += w * cos(ph * 1.3 + y * 2.2); q.y *= 1.0 + 0.08 * a * sin(ph * 2.0); }
  return q;
}
#endif
`;
const GLSL_MAIN = `
#ifdef DEFORM
{
  vec3 dq = (dfRel * vec4(positionUpdated, 1.0)).xyz;
  vec3 p0 = dfApply(dq);
#ifdef NORMAL
  vec3 dn = normalize(mat3(dfRel) * normalUpdated);
  vec3 t1 = normalize(cross(dn, abs(dn.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(dn, t1);
  float e = 0.004;
  vec3 nn = cross(dfApply(dq + t1 * e) - p0, dfApply(dq + t2 * e) - p0);
  if (dot(nn, nn) > 1e-14) normalUpdated = normalize(mat3(dfInv) * normalize(nn));
#endif
  positionUpdated = (dfInv * vec4(p0, 1.0)).xyz;
}
#endif
`;
const UNIFORMS = 'uniform mat4 dfRel;\nuniform mat4 dfInv;\nuniform vec3 dfH;\nuniform vec4 dfP;\nuniform vec2 dfDir;\nuniform vec4 dfA;\nuniform vec4 dfB;\n';

const I = Matrix.Identity();
export class DeformPlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'Deform', 150, { DEFORM: false });
    this._on = false; this.h = [0.5, 0.5, 0.5]; this.p = [0, 0, 0, 0]; this.dir = [1, 0]; this.a = [0, 0, 0, 6]; this.b = [0, 0, 0, 0];
    this._enable(true);
  }
  get on() { return this._on; }
  set on(v) { if (v !== this._on) { this._on = v; this.markAllDefinesAsDirty(); } }
  getClassName() { return 'DeformPlugin'; }
  prepareDefines(defines) { defines.DEFORM = this._on; }
  getUniforms() {
    return {
      ubo: [{ name: 'dfRel', size: 16, type: 'mat4' }, { name: 'dfInv', size: 16, type: 'mat4' }, { name: 'dfH', size: 3, type: 'vec3' }, { name: 'dfP', size: 4, type: 'vec4' }, { name: 'dfDir', size: 2, type: 'vec2' }, { name: 'dfA', size: 4, type: 'vec4' }, { name: 'dfB', size: 4, type: 'vec4' }],
      vertex: '#ifdef DEFORM\n' + UNIFORMS + '#endif\n',
    };
  }
  bindForSubMesh(ubo, scene, engine, subMesh) {
    if (!this._on) return;
    const mesh = subMesh.getMesh(), r = (mesh && mesh._dfRel) || null;
    ubo.updateMatrix('dfRel', r ? r[0] : I); ubo.updateMatrix('dfInv', r ? r[1] : I);
    ubo.updateFloat3('dfH', this.h[0], this.h[1], this.h[2]);
    ubo.updateFloat4('dfP', this.p[0], this.p[1], this.p[2], this.p[3]);
    ubo.updateFloat2('dfDir', this.dir[0], this.dir[1]);
    ubo.updateFloat4('dfA', this.a[0], this.a[1], this.a[2], this.a[3]); ubo.updateFloat4('dfB', this.b[0], this.b[1], this.b[2], this.b[3]);
  }
  getCustomCode(type) {
    if (type !== 'vertex') return null;
    return { CUSTOM_VERTEX_DEFINITIONS: GLSL_FN, CUSTOM_VERTEX_UPDATE_NORMAL: GLSL_MAIN };
  }
}
RegisterClass('BABYLON.DeformPlugin', DeformPlugin);

// The plugin of a material, added the first time it is needed.
export const deformOf = (m) => m.deform || (m.deform = m.pluginManager?.getPlugin('Deform') || new DeformPlugin(m));
