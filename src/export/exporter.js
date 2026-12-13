// Frame-by-frame export. Each frame is rendered as long as it needs, so weak devices still produce
// smooth video. Uses WebCodecs via Mediabunny (MP4 / H.264 + AAC).
import {
  Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, getFirstEncodableVideoCodec, canEncodeAudio,
  QUALITY_HIGH, QUALITY_MEDIUM,
} from 'mediabunny';
import { sliceSong, audio } from '../core/audio.js';
import { QUALITY } from '../scene/stage.js';
import { ASPECTS } from '../scene/world3d.js';

export const RESOLUTIONS = [360, 540, 720, 1080];
export const FPS = [15, 24, 30, 60];

export function outputSize(aspectKey, res) {
  const a = ASPECTS[aspectKey];
  let w, h;
  if (a >= 1) { h = res; w = Math.round(res * a); } else { w = res; h = Math.round(res / a); }
  return { w: w & ~1, h: h & ~1 };
}

export function plan(project) {
  const e = project.export, q = QUALITY[e.quality];
  const res = Math.max(180, Math.round(e.res * q.resScale));
  const fps = q.maxFps ? Math.min(e.fps, q.maxFps) : e.fps;
  const from = Math.max(0, e.from || 0);
  const to = e.to && e.to > from ? Math.min(e.to, project.duration) : project.duration;
  const { w, h } = outputSize(project.aspect, res);
  return { w, h, fps, from, to, frames: Math.max(1, Math.round((to - from) * fps)), q, quality: e.quality };
}

// Prepare engine for offscreen-size rendering; returns restore().
function enterRenderMode(world, w, h, ss, qualityName) {
  const st = world.stage, eng = st.engine;
  const prevScale = eng.getHardwareScalingLevel();
  const prevQ = Object.keys(QUALITY).find((k) => QUALITY[k] === st.quality);
  const canvas = st.canvas;
  const prevStyle = canvas.getAttribute('style') || '';
  st.setQuality(qualityName);
  world.syncStructure();
  const prevFps = world.fps;
  world.objects.setHighlight(null, false);
  eng.setHardwareScalingLevel(1);
  canvas.style.width = (w * ss) / (window.devicePixelRatio || 1) + 'px';
  eng.setSize(w * ss, h * ss);
  return () => {
    world.fps = prevFps;
    canvas.setAttribute('style', prevStyle);
    st.setQuality(prevQ || 'standard');
    world.syncStructure();
    eng.setHardwareScalingLevel(prevScale);
    eng.resize();
  };
}

function makeOut(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { alpha: false }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  return { c, g };
}

function drawFrame(world, out, w, h) {
  world.render();
  out.g.drawImage(world.stage.canvas, 0, 0, w, h);
}

// Time a few frames to estimate total render time.
export async function estimate(world, project) {
  const pl = plan(project);
  const restore = enterRenderMode(world, pl.w, pl.h, pl.q.ss, pl.quality);
  const out = makeOut(pl.w, pl.h);
  try {
    const n = 4; const aspect = pl.w / pl.h;
    drawFrame(world, out, pl.w, pl.h); // warm-up (shader compile)
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      world.frame(pl.from + ((pl.to - pl.from) * i) / n, aspect);
      drawFrame(world, out, pl.w, pl.h);
      await new Promise((r) => setTimeout(r, 0));
    }
    const per = (performance.now() - t0) / n / 1000;
    return { ...pl, seconds: per * pl.frames * 1.25 + 1 };
  } finally { restore(); }
}

export async function renderStill(world, project, t) {
  const pl = plan(project);
  const restore = enterRenderMode(world, pl.w, pl.h, pl.q.ss, pl.quality);
  const out = makeOut(pl.w, pl.h);
  try {
    world.frame(t, pl.w / pl.h); drawFrame(world, out, pl.w, pl.h);
    world.frame(t, pl.w / pl.h); drawFrame(world, out, pl.w, pl.h);
    return await new Promise((r) => out.c.toBlob(r, 'image/png'));
  } finally { restore(); }
}

export async function renderVideo(world, project, { onProgress, preview, signal }) {
  const pl = plan(project);
  const { w, h, fps, from, to, frames } = pl;
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h });
  if (!codec) throw new Error('This browser cannot encode video. Update iOS / Safari, or use Chrome on the Mac.');
  const out = makeOut(w, h);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vsrc = new CanvasSource(out.c, { codec, bitrate: pl.quality === 'draft' ? QUALITY_MEDIUM : QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: fps });
  let asrc = null, abuf = null;
  if (project.export.audio && audio.buffer) {
    abuf = sliceSong(from, to);
    if (abuf) {
      if (!(await canEncodeAudio('aac'))) {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        registerAacEncoder();
      }
      asrc = new AudioBufferSource({ codec: 'aac', bitrate: 192e3 });
      output.addAudioTrack(asrc);
    }
  }
  await output.start();
  if (asrc) await asrc.add(abuf);
  const restore = enterRenderMode(world, w, h, pl.q.ss, pl.quality);
  world.fps = fps;
  const t0 = performance.now();
  try {
    const aspect = w / h;
    drawFrame(world, out, w, h);
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      world.frame(from + i / fps, aspect);
      drawFrame(world, out, w, h);
      await vsrc.add(i / fps, 1 / fps);
      if (preview && i % 3 === 0) preview.getContext('2d').drawImage(out.c, 0, 0, preview.width, preview.height);
      const el = (performance.now() - t0) / 1000;
      onProgress && onProgress((i + 1) / frames, el, (el / (i + 1)) * (frames - i - 1));
      if (i % 2 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (asrc) asrc.close();
    vsrc.close();
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch {}
    throw e;
  } finally { restore(); }
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
