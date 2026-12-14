// Song loading, one-time analysis and playback. Analysis runs once on load; preview and export
// only read the precomputed curves.
export const FR = 60; // analysis frames per second

export const audio = {
  ctx: null, buffer: null,
  curves: null, // { level, bass, mid, high, levelRaw, bassRaw } Float32Array @ FR
  hits: null, // { kick, snare, hats } from findHits()
  playing: false, src: null, startedAt: 0, playFrom: 0,
};

function ctx() {
  if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
  return audio.ctx;
}

async function bandRms(buffer, type, freq) {
  const len = buffer.length, sr = buffer.sampleRate;
  const off = new OfflineAudioContext(1, len, sr);
  const src = off.createBufferSource(); src.buffer = buffer;
  let node = src;
  if (type) { const f = off.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.7; src.connect(f); node = f; }
  node.connect(off.destination); src.start();
  const out = (await off.startRendering()).getChannelData(0);
  const hop = sr / FR, n = Math.floor(len / hop), env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0; const a = Math.floor(i * hop), b = Math.min(len, Math.floor((i + 1) * hop));
    for (let j = a; j < b; j++) s += out[j] * out[j];
    env[i] = Math.sqrt(s / Math.max(1, b - a));
  }
  return env;
}
function normalize(env) {
  const sorted = Float32Array.from(env).sort();
  const ref = sorted[Math.floor(sorted.length * 0.98)] || 1;
  for (let i = 0; i < env.length; i++) env[i] = Math.min(1, env[i] / ref);
  return env;
}

export async function loadSong(blob) {
  const buffer = await ctx().decodeAudioData(await blob.arrayBuffer());
  stop();
  const [level, bass, mid, high] = await Promise.all([
    bandRms(buffer, null, 0), bandRms(buffer, 'lowpass', 140), bandRms(buffer, 'bandpass', 1800), bandRms(buffer, 'highpass', 6000),
  ]);
  const levelRaw = Float32Array.from(level), bassRaw = Float32Array.from(bass);
  audio.buffer = buffer;
  audio.curves = { level: normalize(level), bass: normalize(bass), mid: normalize(mid), high: normalize(high), levelRaw, bassRaw };
  return buffer.duration;
}
// Bass, mid and high (0..1) around time t, smoothed over a few frames. Without a song, a pulse on
// the beat stands in so sound-driven things still move.
export function bandsAt(t, bpm = 120) {
  const c = audio.curves;
  if (!c) { const b = (t * bpm) / 60, ph = b - Math.floor(b); return { bass: Math.exp(-ph * 5), mid: 0.35 + 0.25 * Math.sin(b * 0.5), high: Math.exp(-((b * 2) % 1) * 7) * 0.6 }; }
  const i = Math.round(t * FR), out = {};
  for (const k of ['bass', 'mid', 'high']) {
    const a = c[k]; let s = 0, n = 0;
    for (let j = i - 2; j <= i + 1; j++) if (j >= 0 && j < a.length) { s += a[j]; n++; }
    out[k] = n ? s / n : 0;
  }
  return out;
}
export function clearSong() { stop(); audio.buffer = null; audio.curves = null; audio.hits = null; }

// ---- Tempo + first beat (autocorrelation of a smoothed onset curve, checked over 1/2/4/8 beats) ----
export function detectTempo() {
  const f = audio.curves; if (!f) return null;
  const lv = f.levelRaw, bs = f.bassRaw, n = lv.length;
  const raw = new Float32Array(n);
  for (let i = 1; i < n; i++) raw[i] = Math.max(0, lv[i] - lv[i - 1]) + 1.5 * Math.max(0, bs[i] - bs[i - 1]);
  const G = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => Math.exp(-0.5 * (k / 1.5) ** 2));
  const gs = G.reduce((a, b) => a + b, 0);
  const on = new Float32Array(n); let mean = 0;
  for (let i = 0; i < n; i++) { let v = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < n) v += raw[j] * G[k + 4]; } on[i] = v / gs; mean += on[i]; }
  mean /= n;
  for (let i = 0; i < n; i++) on[i] = Math.max(0, on[i] - mean);
  const at = (x) => { const i = Math.floor(x), k = x - i; return i + 1 < n ? on[i] * (1 - k) + on[i + 1] * k : 0; };
  const ac = (lag) => { let s = 0; for (let i = 0; i + lag < n - 1; i++) s += on[i] * at(i + lag); return s; };
  let best = 120, bestScore = -1;
  for (let bpm = 70; bpm <= 180; bpm += 0.1) {
    const lag = (FR * 60) / bpm;
    const sc = (ac(lag) + ac(lag * 2) + ac(lag * 4) + ac(lag * 8)) * (1 - 0.0025 * Math.abs(bpm - 125));
    if (sc > bestScore) { bestScore = sc; best = bpm; }
  }
  if (Math.abs(best - Math.round(best)) < 0.35) best = Math.round(best);
  const P = (FR * 60) / best; let bestPh = 0, bestPhS = -1;
  for (let ph = 0; ph < P; ph += 0.25) {
    let s = 0; for (let x = ph; x < n; x += P) s += at(x);
    if (s > bestPhS) { bestPhS = s; bestPh = ph; }
  }
  return { bpm: Math.round(best * 10) / 10, offset: bestPh / FR };
}

// ---- playback ----
export function play(from) {
  stop();
  const c = ctx(); if (c.state === 'suspended') c.resume();
  audio.playing = true; audio.playFrom = from; audio.startedAt = c.currentTime;
  if (audio.buffer && from < audio.buffer.duration) {
    const s = c.createBufferSource(); s.buffer = audio.buffer; s.connect(c.destination); s.start(0, from);
    audio.src = s;
  }
}
export function stop() {
  audio.playing = false;
  if (audio.src) { try { audio.src.stop(); } catch {} audio.src.disconnect(); audio.src = null; }
}
export const playhead = () => audio.playFrom + (ctx().currentTime - audio.startedAt);

// [t0, t1] of the song as an AudioBuffer (for export).
export function sliceSong(t0, t1) {
  const b = audio.buffer; if (!b) return null;
  const sr = b.sampleRate, a = Math.floor(t0 * sr), e = Math.min(b.length, Math.floor(t1 * sr));
  if (e <= a) return null;
  const out = new AudioBuffer({ length: e - a, sampleRate: sr, numberOfChannels: b.numberOfChannels });
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(a, e), c);
  return out;
}

// ---- Transients: kick (low), snare / clap (mid), hats / percussion (high) ----
// Onset = a sharp rise above the recent average. Sensitivity 0..1 lowers the threshold.
// Returns { kick: [{t, v}], snare: [...], hats: [...] } in seconds, strength v 0..1.
export function findHits(sens = { kick: 0.5, snare: 0.5, hats: 0.5 }) {
  const c = audio.curves; if (!c) return { kick: [], snare: [], hats: [] };
  const band = (x, s, minGap) => {
    const out = [], n = x.length; let avg = 0, last = -1e9;
    const thr = 0.16 - 0.12 * s; // rise needed
    for (let i = 3; i < n; i++) {
      const rise = x[i] - Math.min(x[i - 1], x[i - 2], x[i - 3]);
      avg += 0.03 * (x[i] - avg);
      if (rise > thr && x[i] > avg * (1.25 - 0.3 * s) && x[i] >= x[i - 1] && (i + 1 >= n || x[i] >= x[i + 1]) && i - last > minGap) {
        out.push({ t: i / FR, v: Math.min(1, 0.35 + rise * 2.5) }); last = i;
      }
    }
    return out;
  };
  return { kick: band(c.bass, sens.kick, 10), snare: band(c.mid, sens.snare, 12), hats: band(c.high, sens.hats, 6) };
}
