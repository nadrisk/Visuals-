// Evolve: one surface turns into another through a moving noise edge (used when a cue changes an
// object's surface). The old material burns away where the noise is below the threshold, the new
// one appears there, with a thin glowing seam between them.
import { MaterialPluginBase, Color3, RegisterClass } from './bjs.js';

const NOISE = `
#ifdef EVOLVE
float evH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float evN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(evH(i), evH(i + vec3(1, 0, 0)), f.x), mix(evH(i + vec3(0, 1, 0)), evH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(evH(i + vec3(0, 0, 1)), evH(i + vec3(1, 0, 1)), f.x), mix(evH(i + vec3(0, 1, 1)), evH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float evF(vec3 p) { return smoothstep(0.2, 0.8, 0.55 * evN(p) + 0.3 * evN(p * 2.3 + 7.0) + 0.15 * evN(p * 5.1 + 3.0)); }
#endif
`;
export class EvolvePlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'Evolve', 160, { EVOLVE: false });
    this._on = false; this.mode = 1; this.u = 0; this.edge = new Color3(1, 0.85, 0.6);
    this._enable(true);
  }
  get on() { return this._on; }
  set on(v) { if (v !== this._on) { this._on = v; this.markAllDefinesAsDirty(); } }
  getClassName() { return 'EvolvePlugin'; }
  prepareDefines(defines) { defines.EVOLVE = this._on; }
  getUniforms() {
    return {
      ubo: [{ name: 'evP', size: 2, type: 'vec2' }, { name: 'evEdge', size: 3, type: 'vec3' }],
      fragment: '#ifdef EVOLVE\nuniform vec2 evP;\nuniform vec3 evEdge;\n#endif\n',
    };
  }
  bindForSubMesh(ubo) {
    if (!this._on) return;
    ubo.updateFloat2('evP', this.mode, this.u * 1.08 - 0.04); ubo.updateColor3('evEdge', this.edge);
  }
  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef EVOLVE\nvarying vec3 vEvP;\n#endif\n',
      CUSTOM_VERTEX_MAIN_END: '#ifdef EVOLVE\nvEvP = positionUpdated * 3.0;\n#endif\n',
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '#ifdef EVOLVE\nvarying vec3 vEvP;\n#endif\n' + NOISE,
      CUSTOM_FRAGMENT_MAIN_BEGIN: '#ifdef EVOLVE\nfloat evV = evF(vEvP);\nif (evP.x < 1.5 ? evV < evP.y : evV >= evP.y) discard;\n#endif\n',
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: '#ifdef EVOLVE\nfinalColor.rgb += evEdge * 3.0 * (1.0 - smoothstep(0.0, 0.035, abs(evV - evP.y)));\n#endif\n',
    };
  }
}
RegisterClass('BABYLON.EvolvePlugin', EvolvePlugin);
export const evolveOf = (m) => m.evolve || (m.evolve = m.pluginManager?.getPlugin('Evolve') || new EvolvePlugin(m));
// mode 1 = the outgoing surface, 2 = the incoming one; null = no change in progress
export function setEvolve(m, mode, u) {
  if (!mode) { if (m.evolve) m.evolve.on = false; return; }
  const P = evolveOf(m); P.on = true; P.mode = mode; P.u = u;
}
