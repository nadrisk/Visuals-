// Ties stage, objects, lights and camera together. frame(t) is a pure function of the project and
// time, so preview and export always match.
import { Stage } from './stage.js';
import { Objects } from './objects.js';
import { Lights, MOODS } from './lights.js';
import { Emitters } from './emitters.js';
import { evalLight, trig } from './rhythm.js';
import { Color3 } from './bjs.js';
import { audio, bandsAt } from '../core/audio.js';
import { placeCamera, stutterTime } from './camera.js';
import { lfoMods, modV } from './lfo.js';
import { duration } from '../core/state.js';
import { colorMotionAt, colorMapper, hueTurn } from './colormotion.js';

// An LFO hue shift on top of color motion (or alone): turns every mapped color.
function withHue(cm, hs) {
  if (!hs) return cm;
  const cache = new Map();
  const map = (h, kind = 'solid', off = 0) => {
    if (!h) return h;
    const k = h + kind + off; if (cache.has(k)) return cache.get(k);
    const v = hueTurn(cm ? cm(h, kind, off) : h, 0.5 * hs); cache.set(k, v); return v;
  };
  map.on = (part) => (cm ? cm.on(part) : true); map.st = cm ? cm.st : null;
  return map;
}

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
    const mods = lfoMods(project, t, actx);
    const cm = (actx.cm = withHue(colorMapper(project, colorMotionAt(project, t, actx.bpm)), modV(mods, 'look.hue')));
    const W = project.world, bh = modV(mods, 'look.bghue'), map = (h, off) => { const c = cm && cm.on('bg') ? cm(h, 'dark', off) : h; return bh ? hueTurn(c, 0.5 * bh) : c; };
    const world = (cm && cm.on('bg')) || bh ? { ...W, bgTop: map(W.bgTop, 0.5), bgBottom: map(W.bgBottom, 0), floorColor: map(W.floorColor, 0.25), bgCols: W.bgCols && W.bgCols.map((c, i) => map(c, i * 0.3)) } : W;
    // an image background sets the floor and haze colors to its own ground and middle
    const IC = W.bg === 'image' && this.stage.imgCols;
    const world2 = IC ? { ...world, bgBottom: IC.mid, floorColor: W.bgFloor === false ? world.floorColor : IC.ground } : world;
    this.stage.syncWorld(world2, t);
    this.objects.evaluate(project, t, actx, mods);
    const b = this.objects.bounds(project), mood = MOODS[project.look.mood] || MOODS.studio;
    if (IC) { const h = trig(actx, 'kick', t, false); this.stage.syncBackdrop(W, b, t, h.dt < 1e8 ? h.v * Math.exp(-h.dt / 0.18) : 0); }
    const em = project.emitters.map((e, i) => {
      const p = modV(mods, `em.${i}.power`), a = modV(mods, `em.${i}.angle`), z = modV(mods, `em.${i}.size`), hu = modV(mods, `em.${i}.hue`), lit = cm && cm.on('lights');
      if (project.rig.glows === false) e = { ...e, glow: 'none' }; // light without the glowing ball
      if (!(p || a || z || hu || lit)) return e;
      let col = lit ? cm(e.color, 'solid', i) : e.color; if (hu) col = hueTurn(col, 0.5 * hu);
      return { ...e, power: e.power * Math.max(0, 1 + p), angle: e.angle + 180 * a, size: Math.max(0.1, e.size * (1 + 0.7 * z)), color: col };
    });
    const L = evalLight(project, t, actx, em.length, em.map((e) => e.color));
    const lk = modV(mods, 'light.key'), la = modV(mods, 'light.keyAngle'), lr = modV(mods, 'light.rim'), LK = project.look;
    this.lights.update(lk || la || lr ? { ...LK, keyMul: Math.max(0, 1 + lk), keyAngle: LK.keyAngle + 90 * la, rim: Math.max(0, LK.rim * (1 + lr)) } : LK, b, L.dim);
    // light from the image: the soft fill takes the sky's color from above and the ground's from below
    const fill = this.lights.fill;
    if (IC && this.stage.envOverride) { fill.diffuse = Color3.Lerp(fill.diffuse, Color3.FromHexString(IC.sky).scale(1.6), 0.7); fill.groundColor = Color3.FromHexString(IC.ground).scale(0.8); }
    else fill.groundColor.set(0.02, 0.02, 0.03);
    const G = project.grade, ge = modV(mods, 'grade.exposure'), gs = modV(mods, 'grade.saturation'), gw = modV(mods, 'grade.warmth'), gc = modV(mods, 'grade.contrast'), gv = modV(mods, 'grade.vignette');
    this.stage.applyGrade(ge || gs || gw || gc || gv ? { ...G, exposure: G.exposure + ge, saturation: G.saturation + 60 * gs, warmth: Math.max(-1, Math.min(1, G.warmth + gw)),
      contrast: Math.max(0.3, G.contrast + 0.6 * gc), vignette: Math.max(0, Math.min(1, G.vignette + 0.6 * gv)) } : G, mood);
    this.camera(project, b, t, aspect, actx, mods);
    this.emitters.update(em, L, t, b, project.rig.haze, this.stage.camera, world2.bgBottom);
    this.light = L;
  }

  camera(project, b, t, aspect, actx, mods) {
    placeCamera(this.stage.camera, project, this.objects, t, aspect, duration(project), actx, project.rig.flashSafe, mods);
    this.stage.syncLens();
  }

  render() { this.stage.scene.render(); }
}
