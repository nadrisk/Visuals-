// Ties stage, objects, lights and camera together. frame(t) is a pure function of the project and
// time, so preview and export always match.
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights, MOODS } from './lights.js';
import { Emitters } from './emitters.js';
import { evalLight } from './rhythm.js';
import { audio, bandsAt } from '../core/audio.js';
import { placeCamera, stutterTime } from './camera.js';
import { lfoMods, modV } from './lfo.js';
import { duration } from '../core/state.js';
import { colorMotionAt, colorMapper } from './colormotion.js';

export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

export class World {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.objects = new Objects(this.stage);
    this.lights = new Lights(this.stage);
    this.emitters = new Emitters(this.stage);
    this.stage.casters = () => this.objects.casters();
    this.objects.onChange = () => { this.lights.setCasters(this.objects.casters()); this.stage.refreshMirror(); };
  }

  async sync(project) {
    this.stage.syncWorld(project.world);
    await this.objects.sync(project);
  }

  setMode(mode) { this.stage.setMode(mode); }

  frame(project, t, aspect) {
    t = stutterTime(project, t); // a cue's frame-rate stutter holds the whole picture
    const s = project.song, actx = { hits: audio.hits, bpm: s ? s.bpm : 120, offset: s ? s.offset : 0 };
    actx.bands = (tt) => bandsAt(tt, actx.bpm);
    const cm = (actx.cm = colorMapper(project, colorMotionAt(project, t, actx.bpm)));
    const W = project.world, world = cm && cm.on('bg') ? { ...W, bgTop: cm(W.bgTop, 'dark', 0.5), bgBottom: cm(W.bgBottom, 'dark'), floorColor: cm(W.floorColor, 'dark', 0.25) } : W;
    this.stage.syncWorld(world);
    const mods = lfoMods(project, t, actx);
    this.objects.evaluate(project, t, actx, mods);
    const b = this.objects.bounds(project), mood = MOODS[project.look.mood] || MOODS.studio;
    const em = project.emitters.map((e, i) => {
      const p = modV(mods, `em.${i}.power`), a = modV(mods, `em.${i}.angle`), lit = cm && cm.on('lights');
      return p || a || lit ? { ...e, power: e.power * Math.max(0, 1 + p), angle: e.angle + 180 * a, color: lit ? cm(e.color, 'solid', i) : e.color } : e;
    });
    const L = evalLight(project, t, actx, em.length, em.map((e) => e.color));
    this.lights.update(project.look, b, L.dim);
    const G = project.grade, ge = modV(mods, 'grade.exposure'), gs = modV(mods, 'grade.saturation'), gw = modV(mods, 'grade.warmth');
    this.stage.applyGrade(ge || gs || gw ? { ...G, exposure: G.exposure + ge, saturation: G.saturation + 60 * gs, warmth: Math.max(-1, Math.min(1, G.warmth + gw)) } : G, mood);
    this.camera(project, b, t, aspect, actx, mods);
    this.emitters.update(em, L, t, b, project.rig.haze, this.stage.camera, world.bgBottom);
    this.light = L;
  }

  camera(project, b, t, aspect, actx, mods) {
    placeCamera(this.stage.camera, project, this.objects, t, aspect, duration(project), actx, project.rig.flashSafe, mods);
    this.stage.syncLens();
  }

  render() { this.stage.scene.render(); }
}
