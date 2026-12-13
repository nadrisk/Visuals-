// Ties stage, objects, lights and camera together. frame(t) is a pure function of the project and
// time, so preview and export always match.
import { Vector3 } from '@babylonjs/core';
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights } from './lights.js';

export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };
const D2R = Math.PI / 180;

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

  // Preview camera (cues replace this in the next phase): a slow locked orbit that always frames
  // the whole scene and never goes below the floor.
  camera(project, b, t, aspect) {
    const cam = this.stage.camera, v = project.view;
    const vfov = cam.fov, hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const dist = (b.R / Math.sin(Math.min(vfov, hfov) / 2)) * 0.8;
    const az = (v.az + (v.orbit ? t * 6 : 0)) * D2R, el = Math.max(2, Math.min(70, v.elev)) * D2R;
    const C = new Vector3(b.C.x, b.C.y, b.C.z);
    cam.position.set(C.x + Math.sin(az) * Math.cos(el) * dist, Math.max(0.08, C.y + Math.sin(el) * dist), C.z - Math.cos(az) * Math.cos(el) * dist);
    cam.setTarget(C);
  }

  render() { this.stage.scene.render(); }
}
