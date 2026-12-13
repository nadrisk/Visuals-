// Song loading, one-time analysis (levels per frame) and playback.
// Analysis runs once when a song is loaded, so preview & export read precomputed curves.
const FR = 60; // feature frames per second

export const audio = {
  ctx: null, buffer: null, name: '', features: null, // {level,bass,highs,kick}: Float32Array
  bpm: 120, offset: 0, stems: [], midi: null, midiOffset: 0, lfo1: { rate: 1, shape: 'sine' }, lfo2: { rate: 4, shape: 'saw' },
  playing: false, src: null, startedAt: 0, offset: 0,
};

export const MOD_SOURCES = [
  ['none', 'None'], ['kick', 'Kick hits'], ['bass', 'Bass level'], ['level', 'Overall level'],
  ['highs', 'Highs (hats)'], ['lfo1', 'LFO 1'], ['lfo2', 'LFO 2'],
];

function getCtx() {
  if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
  return audio.ctx;
}

function lfoValue(l, t) {
  const period = (l.rate * 60) / audio.bpm; // rate in beats
  const ph = (((t - audio.offset) / period) % 1 + 1) % 1;
  switch (l.shape) {
    case 'saw': return ph;
    case 'square': return ph < 0.5 ? 1 : 0;
    case 'tri': return ph < 0.5 ? ph * 2 : 2 - ph * 2;
    case 'random': { const k = Math.floor(t / period); const x = Math.sin(k * 91.17 + 3.3) * 43758.5; return x - Math.floor(x); }
    default: return 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);
  }
}

// Value of a modulation source at time t, in [0,1].
export function modSource(src, t) {
  if (src === 'lfo1') return lfoValue(audio.lfo1, t);
  if (src === 'lfo2') return lfoValue(audio.lfo2, t);
  if (src.startsWith('midi')) return midiValue(src, t);
  let arr;
  if (src.startsWith('stem')) {
    const s = audio.stems[parseInt(src.slice(4))]; if (!s) return 0;
    arr = src.endsWith('H') ? s.hits : s.level;
  } else {
    const f = audio.features;
    if (!f || !f[src]) return 0;
    arr = f[src];
  }
  return sampleCurve(arr, t);
}
function sampleCurve(arr, t) {
  const x = t * FR;
  const i = Math.floor(x);
  if (i < 0) return arr[0] || 0;
  if (i >= arr.length - 1) return arr[arr.length - 1] || 0;
  const k = x - i;
  return arr[i] * (1 - k) + arr[i + 1] * k;
}

export function beatPhase(t, perBeat) {
  return (((t - audio.offset) * (audio.bpm / 60) * perBeat) % 1 + 1) % 1;
}
// Index of the current beat-grid cell of `beats` beats (for camera cuts etc.)
export function beatIndex(t, beats) {
  return Math.floor(((t - audio.offset) * audio.bpm) / 60 / beats);
}
export function beatCellStart(t, beats) {
  const len = (60 / audio.bpm) * beats;
  return audio.offset + beatIndex(t, beats) * len;
}

// ---- Tempo + first-beat detection (autocorrelation of the onset curve) ----
export function detectTempo() {
  const f = audio.features; if (!f) return null;
  const lv = f.levelRaw, bs = f.bassRaw, n = lv.length;
  const raw = new Float32Array(n);
  for (let i = 1; i < n; i++) raw[i] = Math.max(0, lv[i] - lv[i - 1]) + 1.5 * Math.max(0, bs[i] - bs[i - 1]);
  // Light gaussian smoothing so fractional beat lengths compare fairly with whole-frame ones.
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
    let sc = ac(lag) + ac(lag * 2) + ac(lag * 4) + ac(lag * 8); // 1, 2, 4, 8 beats
    sc *= 1 - 0.0025 * Math.abs(bpm - 125);
    if (sc > bestScore) { bestScore = sc; best = bpm; }
  }
  if (Math.abs(best - Math.round(best)) < 0.35) best = Math.round(best);
  // phase: offset that lines the grid up with the strongest onsets
  const P = (FR * 60) / best; let bestPh = 0, bestPhS = -1;
  for (let ph = 0; ph < P; ph += 0.25) {
    let s = 0; for (let x = ph; x < n; x += P) s += at(x);
    if (s > bestPhS) { bestPhS = s; bestPh = ph; }
  }
  return { bpm: Math.round(best * 10) / 10, offset: bestPh / FR };
}

// ---- Stems: extra audio files analyzed into their own level + hits curves ----
async function analyze(buffer) {
  const lv = await bandRms(buffer, null, 0);
  const levelRaw = Float32Array.from(lv); normalize(lv);
  return { level: smooth(lv, 0.5, 0.12), hits: kickEnvelope(lv), levelRaw };
}
export async function addStem(fileOrBlob, name) {
  const ctx = getCtx();
  const buf = await ctx.decodeAudioData(await fileOrBlob.arrayBuffer());
  const a = await analyze(buf);
  audio.stems.push({ name, level: a.level, hits: a.hits });
}
export function clearStems() { audio.stems = []; }

// ---- MIDI: note-on events become envelopes ----
export function setMidi(m) { audio.midi = m; }
function midiValue(kind, t) {
  const m = audio.midi; if (!m) return 0;
  let v = 0;
  for (const e of m.notes) {
    if (e.t + audio.midiOffset > t) break;
    if (kind === 'midiLow' && e.note >= 60) continue;
    if (kind === 'midiHigh' && e.note < 60) continue;
    const dt = t - e.t - audio.midiOffset;
    if (dt < 0.6) v = Math.max(v, (kind === 'midiVel' ? e.vel : 1) * Math.exp(-dt * 8));
  }
  return v;
}
export function modSourceList() {
  const l = [...MOD_SOURCES];
  audio.stems.forEach((s, i) => { l.push([`stem${i}L`, `Stem "${s.name}" level`], [`stem${i}H`, `Stem "${s.name}" hits`]); });
  if (audio.midi) l.push(['midiAll', 'MIDI: any note'], ['midiVel', 'MIDI: velocity'], ['midiLow', 'MIDI: low notes (< C4)'], ['midiHigh', 'MIDI: high notes (≥ C4)']);
  return l;
}

async function bandRms(buffer, type, freq) {
  const len = buffer.length, sr = buffer.sampleRate;
  const off = new OfflineAudioContext(1, len, sr);
  const src = off.createBufferSource();
  src.buffer = buffer;
  let node = src;
  if (type) {
    const f = off.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = 0.7;
    src.connect(f); node = f;
  }
  node.connect(off.destination);
  src.start();
  const out = (await off.startRendering()).getChannelData(0);
  const hop = sr / FR, n = Math.floor(len / hop);
  const env = new Float32Array(n);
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

function smooth(env, attack, release) {
  const o = new Float32Array(env.length); let v = 0;
  for (let i = 0; i < env.length; i++) { const x = env[i]; v += (x > v ? attack : release) * (x - v); o[i] = v; }
  return o;
}

function kickEnvelope(bass) {
  // Onset detection on the bass band: a hit when bass jumps above its recent average.
  const o = new Float32Array(bass.length); let avg = 0, v = 0, last = -999;
  for (let i = 0; i < bass.length; i++) {
    const x = bass[i];
    const rise = x - (i > 2 ? bass[i - 3] : 0);
    if (rise > 0.12 && x > avg * 1.15 && i - last > 6) { v = Math.max(v, Math.min(1, 0.4 + x)); last = i; }
    o[i] = v;
    v *= Math.exp(-1 / (FR * 0.12));
    avg += 0.02 * (x - avg);
  }
  return o;
}

export async function loadSong(fileOrBlob, name) {
  const ctx = getCtx();
  const buf = await fileOrBlob.arrayBuffer();
  const audioBuffer = await ctx.decodeAudioData(buf);
  stop();
  audio.buffer = audioBuffer;
  audio.name = name || fileOrBlob.name || 'song';
  const [level, bass, highs] = await Promise.all([
    bandRms(audioBuffer, null, 0), bandRms(audioBuffer, 'lowpass', 140), bandRms(audioBuffer, 'highpass', 5000),
  ]);
  const levelRaw = Float32Array.from(level), bassRaw = Float32Array.from(bass);
  normalize(level); normalize(bass); normalize(highs);
  audio.features = {
    levelRaw, bassRaw,
    level: smooth(level, 0.5, 0.12), bass: smooth(bass, 0.6, 0.15),
    highs: smooth(highs, 0.7, 0.25), kick: kickEnvelope(bass),
  };
  return audioBuffer.duration;
}

export function clearSong() { stop(); audio.buffer = null; audio.features = null; audio.name = ''; }

export function play(fromTime) {
  stop();
  audio.offset = fromTime;
  audio.playing = true;
  const ctx = getCtx();
  if (ctx.state === 'suspended') ctx.resume();
  audio.startedAt = ctx.currentTime;
  if (audio.buffer && fromTime < audio.buffer.duration) {
    const s = ctx.createBufferSource();
    s.buffer = audio.buffer; s.connect(ctx.destination); s.start(0, fromTime);
    audio.src = s;
  }
}
export function stop() {
  audio.playing = false;
  if (audio.src) { try { audio.src.stop(); } catch {} audio.src.disconnect(); audio.src = null; }
}
export function currentTime() {
  return audio.offset + (getCtx().currentTime - audio.startedAt);
}

// Slice [t0,t1] of the song as an AudioBuffer (for export).
export function sliceSong(t0, t1) {
  const b = audio.buffer; if (!b) return null;
  const sr = b.sampleRate, a = Math.floor(t0 * sr), e = Math.min(b.length, Math.floor(t1 * sr));
  if (e <= a) return null;
  const out = new AudioBuffer({ length: e - a, sampleRate: sr, numberOfChannels: b.numberOfChannels });
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(a, e), c);
  return out;
}

export const FEATURE_RATE = FR;
