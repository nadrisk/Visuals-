// Ties stage, objects, lights and cameras together. frame(t) fully determines what's on screen at time t.
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights } from './lights.js';
import { evalCamera } from './cameras.js';
import { FX } from './fx.js';
import { audio } from '../core/audio.js';

export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

export class World3D {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.objects = new Objects(this.stage);
    this.lights = new Lights(this.stage);
    this.fx = new FX(this.stage);
    this.fps = 60;
    this.stage.shadowCasters = () => this.objects.casters();
    this.objects.onStructure = () => { this.structureDirty = true; };
    this.project = null; this.errors = [];
  }

  async sync(project) {
    this.project = project;
    const A = project.audio;
    audio.bpm = A.bpm; audio.offset = A.offset || 0; audio.midiOffset = A.midiOffset || 0; audio.lfo1 = A.lfo1; audio.lfo2 = A.lfo2;
    this.lights.flashSafe = project.export.flashSafe;
    try { await this.objects.sync(project); } catch (e) { this.errors.push(e.message || String(e)); console.error(e); }
    this.syncStructure();
  }

  syncStructure() {
    const p = this.project; if (!p) return;
    this.lights.sync(p, this.objects.casters());
    this.stage.syncWorld(p.world, this.lights);
    this.stage.refreshMirrorList();
    this.structureDirty = false;
  }

  frame(t, aspect) {
    const p = this.project; if (!p) return null;
    if (this.structureDirty) this.syncStructure();
    this.stage.updateWorld(p.world, t);
    this.fx.update(p.fx, t, this.fps);
    this.objects.evaluate(p, t);
    const bounds = this.objects.bounds(p);
    this.lights.evaluate(p, t, bounds.C, bounds.R);
    const cam = evalCamera(p, t, bounds, (id) => this.objects.liveSphere(id), aspect);
    const c = this.stage.camera;
    c.position.copyFrom(cam.pos); c.fov = cam.fov; c.setTarget(cam.target);
    return cam;
  }

  render() { this.stage.scene.render(); }
}
