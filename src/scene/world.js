// Ties stage, objects, lights and camera together. frame(t) is a pure function of the project and
// time, so preview and export always match.
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights } from './lights.js';
import { placeCamera } from './camera.js';
import { duration } from '../core/state.js';

export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

export class World {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.objects = new Objects(this.stage);
    this.lights = new Lights(this.stage);
    this.stage.casters = () => this.objects.casters();
    this.objects.onChange = () => { this.lights.setCasters(this.objects.casters()); this.stage.refreshMirror(); };
  }

  async sync(project) {
    this.stage.syncWorld(project.world);
    await this.objects.sync(project);
  }

  setMode(mode) { this.stage.setMode(mode); }

  frame(project, t, aspect) {
    this.stage.syncWorld(project.world);
    this.objects.evaluate(project);
    const b = this.objects.bounds(project);
    this.lights.update(project.look, b);
    this.camera(project, b, t, aspect);
  }

  camera(project, b, t, aspect) {
    placeCamera(this.stage.camera, project, this.objects, t, aspect, duration(project));
  }

  render() { this.stage.scene.render(); }
}
