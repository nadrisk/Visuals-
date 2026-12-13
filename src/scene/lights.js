// Lights placed by angle / height / distance around the scene: always above the floor, always aimed at it.
import { SpotLight, PointLight, DirectionalLight, ShadowGenerator, Vector3, Color3, MeshBuilder, StandardMaterial } from '@babylonjs/core';
import { pv, LIGHT_PARAMS } from '../core/params.js';
import { beatPhase, modSource, audio } from '../core/audio.js';

const D2R = Math.PI / 180;
export const STROBES = [
  ['off', 'Off'], ['1', 'Every bar'], ['2', 'Every 2 beats'], ['4', 'Every beat (1/4)'], ['8', '1/8 notes'],
  ['16', '1/16 notes'], ['kick', 'On kick hits'],
];
export const LIGHT_TYPES = [['spot', 'Spotlight'], ['point', 'Bulb (all directions)'], ['sun', 'Sun (far away)']];
export const MAX_SHADOW_LIGHTS = 2;

export class Lights {
  constructor(stage) {
    this.stage = stage; this.scene = stage.scene;
    this.items = new Map(); this.shadowSig = ''; this.gens = [];
    this.flashSafe = true;
  }

  shadowLight() { return this.gens[0] ? this.gens[0].getLight() : null; }

  sync(project, casters) {
    const ids = new Set(project.lights.map((l) => l.id));
    for (const [id, it] of this.items) if (!ids.has(id)) { this.disposeItem(it); this.items.delete(id); }
    for (const l of project.lights) {
      let it = this.items.get(l.id);
      const sig = [l.type, l.fixture].join('|');
      if (!it || it.sig !== sig) {
        if (it) this.disposeItem(it);
        it = { sig };
        const s = this.scene;
        if (l.type === 'point') it.light = new PointLight(l.id, Vector3.Zero(), s);
        else if (l.type === 'sun') it.light = new DirectionalLight(l.id, new Vector3(0, -1, 0), s);
        else it.light = new SpotLight(l.id, Vector3.Zero(), new Vector3(0, -1, 0), Math.PI / 3, 2, s);
        if (l.fixture) {
          const f = MeshBuilder.CreateDisc(l.id + '-fx', { radius: 0.32, tessellation: 32, sideOrientation: 2 }, s);
          const fm = new StandardMaterial(l.id + '-fxm', s); fm.disableLighting = true; fm.diffuseColor = Color3.Black();
          f.material = fm; f.isPickable = false; it.fixture = f;
        }
        this.items.set(l.id, it);
      }
    }
    this.rebuildShadows(project, casters);
  }

  rebuildShadows(project, casters) {
    const q = this.stage.quality;
    const want = project.lights.filter((l) => l.shadows && l.type !== 'point').slice(0, MAX_SHADOW_LIGHTS);
    const sig = want.map((l) => l.id + l.type).join(',') + '|' + q.shadow + '|' + q.pcf + '|' + casters.length;
    if (sig === this.shadowSig) return;
    this.shadowSig = sig;
    for (const g of this.gens) g.dispose();
    this.gens = [];
    for (const l of want) {
      const light = this.items.get(l.id).light;
      const g = new ShadowGenerator(q.shadow, light);
      g.usePercentageCloserFiltering = true;
      g.filteringQuality = [ShadowGenerator.QUALITY_LOW, ShadowGenerator.QUALITY_MEDIUM, ShadowGenerator.QUALITY_HIGH][q.pcf];
      g.bias = 0.0008; g.normalBias = 0.01;
      for (const m of casters) g.addShadowCaster(m, false);
      this.gens.push(g);
    }
  }

  disposeItem(it) { it.light.dispose(); if (it.fixture) { it.fixture.material.dispose(); it.fixture.dispose(); } }

  strobe(l, t) {
    if (l.strobe === 'off') return 1;
    if (l.strobe === 'kick') return modSource('kick', t) > 0.45 ? 1 : 0;
    let perBeat = { 1: 0.25, 2: 0.5, 4: 1, 8: 2, 16: 4 }[l.strobe] || 1;
    if (this.flashSafe) perBeat = Math.min(perBeat, 3 / (audio.bpm / 60)); // max 3 flashes / second
    return beatPhase(t, perBeat) < pv(l, 'strobeDuty', LIGHT_PARAMS, t) ? 1 : 0;
  }

  evaluate(project, t, C, R) {
    for (const l of project.lights) {
      const it = this.items.get(l.id); if (!it) continue;
      const P = (k) => pv(l, k, LIGHT_PARAMS, t);
      const a = P('angle') * D2R, e = P('elev') * D2R, d = P('dist') * R * 2.1;
      const pos = new Vector3(C.x + d * Math.cos(e) * Math.sin(a), Math.max(0.3, d * Math.sin(e)), C.z + d * Math.cos(e) * Math.cos(a));
      const dir = C.subtract(pos).normalize();
      const col = Color3.FromHexString(l.color);
      const level = P('power') * this.strobe(l, t);
      const light = it.light;
      light.diffuse = col; light.specular = col;
      if (l.type === 'sun') { light.direction = dir; light.position = pos; light.intensity = level * 3; }
      else {
        light.position = pos; light.intensity = level * 3.2 * d * d;
        if (l.type === 'spot') { light.direction = dir; light.angle = (35 + P('soft') * 55) * D2R; light.exponent = 1 + (1 - P('soft')) * 6; }
      }
      if (it.fixture) {
        it.fixture.position = pos; it.fixture.lookAt(C);
        it.fixture.material.emissiveColor = col.scale(Math.min(3, 0.15 + level * 1.4));
      }
    }
  }
}
