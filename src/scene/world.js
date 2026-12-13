// Ties stage, objects, lights and camera together. frame(t) is a pure function of the project and
// time, so preview and export always match.
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights, MOODS } from './lights.js';
import { Rig } from './rig.js';
import { evalLight } from './rhythm.js';
import { audio } from '../core/audio.js';
import { placeCamera, stutterTime } from './camera.js';
import { duration } from '../core/state.js';

export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

export class World {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.objects = new Objects(this.stage);
    this.lights = new Lights(this.stage);
    this.rig = new Rig(this.stage);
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
    this.stage.syncWorld(project.world);
    const s = project.song, actx = { hits: audio.hits, bpm: s ? s.bpm : 120, offset: s ? s.offset : 0 };
    this.objects.evaluate(project, t, actx);
    const b = this.objects.bounds(project), mood = MOODS[project.look.mood] || MOODS.studio;
    this.rig.build(project.rig.preset, b.C, b.R);
    const L = evalLight(project, t, actx, this.rig.fixtures.length, project.look.rigColors || mood.rig);
    this.lights.update(project.look, b, L.dim);
    this.stage.applyGrade(project.grade, mood);
    this.camera(project, b, t, aspect, actx);
    this.rig.update(L, b, project.rig.haze, this.stage.camera, project.world.bgBottom);
    this.light = L;
  }

  camera(project, b, t, aspect, actx) {
    placeCamera(this.stage.camera, project, this.objects, t, aspect, duration(project), actx, project.rig.flashSafe);
    this.stage.syncLens();
  }

  render() { this.stage.scene.render(); }
}
