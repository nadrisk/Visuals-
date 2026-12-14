// Frame-by-frame export: every frame is rendered as long as it needs, so the video is always smooth
// even on a slow device. MP4 (H.264 + AAC) via WebCodecs / Mediabunny.
import { sliceSong, audio } from '../core/audio.js';
import { duration } from '../core/state.js';
import { MODES } from '../scene/stage.js';
import { ASPECTS } from '../scene/world.js';

export const RESOLUTIONS = [360, 540, 720, 1080];
export const FPS = [24, 30, 60];

export function outputSize(aspectKey, res) {
  const a = ASPECTS[aspectKey]; let w, h;
  if (a >= 1) { h = res; w = Math.round(res * a); } else { w = res; h = Math.round(res / a); }
  return { w: w & ~1, h: h & ~1 };
}

export function plan(project, mode = project.export.mode, res = project.export.res) {
  const e = project.export, { w, h } = outputSize(project.aspect, res);
  const { from, to } = exportRange(project);
  const blur = mode === 'hyper' && e.blur ? 4 : 1;
  return { w, h, fps: e.fps, from, to, frames: Math.max(1, Math.round((to - from) * e.fps)), mode, ss: MODES[mode].ss, blur };
}

// Whole song, or one section: from a cue to the next cue.
export function exportRange(project) {
  const D = duration(project), e = project.export;
  if (e.range && e.range !== 'all') {
    const cues = [...project.cues].sort((a, b) => a.t - b.t), i = cues.findIndex((c) => c.id === e.range);
    if (i >= 0) return { from: cues[i].t, to: i + 1 < cues.length ? cues[i + 1].t : D };
  }
  return { from: 0, to: D };
}

// Switch the engine to an exact output size + quality mode; returns restore().
function enter(world, pl) {
  const st = world.stage, eng = st.engine, canvas = st.canvas;
  const prev = { scale: eng.getHardwareScalingLevel(), style: canvas.getAttribute('style') || '', mode: st.mode };
  world.setMode(pl.mode);
  world.objects.setHighlight(null);
  eng.setHardwareScalingLevel(1);
  canvas.style.width = (pl.w * pl.ss) / (window.devicePixelRatio || 1) + 'px';
  canvas.style.height = (pl.h * pl.ss) / (window.devicePixelRatio || 1) + 'px';
  eng.setSize(pl.w * pl.ss, pl.h * pl.ss);
  return () => {
    canvas.setAttribute('style', prev.style);
    world.setMode(prev.mode);
    eng.setHardwareScalingLevel(prev.scale); eng.resize();
  };
}

function surface(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high';
  return { c, g };
}
// Motion blur: average several moments inside a half-frame shutter (180°), centered on t.
function draw(world, project, t, out, pl, blur = pl.blur) {
  // the render size must stay exact for the whole export: anything that resized the canvas
  // (a layout change, a rotated phone) would squash every frame after it
  const eng = world.stage.engine, W = pl.w * pl.ss, H = pl.h * pl.ss;
  if (eng.getRenderWidth() !== W || eng.getRenderHeight() !== H || eng.getHardwareScalingLevel() !== 1) { eng.setHardwareScalingLevel(1); eng.setSize(W, H); }
  for (let k = 0; k < blur; k++) {
    const tk = blur > 1 ? t + ((k + 0.5) / blur - 0.5) * (0.5 / pl.fps) : t;
    world.frame(project, Math.max(0, tk), pl.w / pl.h);
    world.render();
    out.g.globalAlpha = 1 / (k + 1); // running average
    out.g.drawImage(world.stage.canvas, 0, 0, pl.w, pl.h);
  }
  out.g.globalAlpha = 1;
}
const breathe = () => new Promise((r) => setTimeout(r, 0));

export async function estimate(world, project) {
  const pl = plan(project), restore = enter(world, pl), out = surface(pl.w, pl.h);
  try {
    draw(world, project, 0, out, pl); // warm-up (shader compile)
    const n = 4, t0 = performance.now();
    for (let i = 0; i < n; i++) { draw(world, project, pl.from + ((pl.to - pl.from) * i) / n, out, pl); await breathe(); }
    const per = (performance.now() - t0) / n / 1000;
    return { ...pl, seconds: per * pl.frames * 1.2 + 1 };
  } finally { restore(); }
}

export async function renderStill(world, project, t, mode, minRes = 0) {
  const pl = plan(project, mode, Math.max(minRes, project.export.res)), restore = enter(world, pl), out = surface(pl.w, pl.h);
  try {
    draw(world, project, t, out, pl, 1); await breathe();
    draw(world, project, t, out, pl, 1);
    return await new Promise((r) => out.c.toBlob(r, 'image/png'));
  } finally { restore(); }
}

export async function renderVideo(world, project, { onProgress, preview, signal }) {
  // the video encoder is only downloaded when you first export
  const {
    Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, getFirstEncodableVideoCodec, canEncodeAudio,
    QUALITY_HIGH, QUALITY_MEDIUM,
  } = await import('mediabunny');
  const pl = plan(project), { w, h, fps, from, to, frames } = pl;
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h });
  if (!codec) throw new Error('This browser cannot encode video. Update iOS / Safari, or use Chrome on the Mac.');
  const out = surface(w, h);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vsrc = new CanvasSource(out.c, { codec, bitrate: pl.mode === 'fast' && w * h < 1e6 ? QUALITY_MEDIUM : QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: fps });
  let asrc = null, abuf = null;
  if (project.export.audio && audio.buffer && (abuf = sliceSong(from, to))) {
    if (!(await canEncodeAudio('aac'))) { const { registerAacEncoder } = await import('@mediabunny/aac-encoder'); registerAacEncoder(); }
    asrc = new AudioBufferSource({ codec: 'aac', bitrate: 192e3 });
    output.addAudioTrack(asrc);
  }
  await output.start();
  if (asrc) await asrc.add(abuf);
  const restore = enter(world, pl), t0 = performance.now();
  // keep the screen on while rendering (a phone that locks pauses the render)
  let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    draw(world, project, from, out, pl);
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      draw(world, project, from + i / fps, out, pl);
      await vsrc.add(i / fps, 1 / fps);
      if (preview && i % 3 === 0) preview.getContext('2d').drawImage(out.c, 0, 0, preview.width, preview.height);
      const el = (performance.now() - t0) / 1000;
      onProgress && onProgress((i + 1) / frames, el, (el / (i + 1)) * (frames - i - 1));
      if (i % 2 === 0) await breathe();
    }
    if (asrc) asrc.close();
    vsrc.close();
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch {}
    throw e;
  } finally { restore(); try { lock && (await lock.release()); } catch {} }
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
