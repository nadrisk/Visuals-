// Minimal Standard MIDI File reader: returns note-on events in seconds (follows tempo changes).
export function parseMidi(buf) {
  const d = new DataView(buf); let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hl = u32(); u16(); const ntrk = u16(); const div = u16(); p += hl - 6;
  if (div & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');
  const tempos = [{ tick: 0, us: 500000 }]; const raw = [];
  for (let t = 0; t < ntrk && p < d.byteLength; t++) {
    const id = str(4), len = u32(), end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, run = 0;
    while (p < end) {
      tick += vlq();
      let st = d.getUint8(p);
      if (st & 0x80) p++; else st = run;
      if (st === 0xff) { const type = d.getUint8(p++); const l = vlq(); if (type === 0x51) tempos.push({ tick, us: (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2) }); p += l; continue; }
      if (st === 0xf0 || st === 0xf7) { p += vlq(); continue; }
      run = st; const hi = st & 0xf0;
      const a = d.getUint8(p++); const b = hi === 0xc0 || hi === 0xd0 ? 0 : d.getUint8(p++);
      if (hi === 0x90 && b > 0) raw.push({ tick, note: a, vel: b / 127 });
    }
    p = end;
  }
  tempos.sort((x, y) => x.tick - y.tick);
  const toSec = (tick) => {
    let s = 0, last = 0, us = 500000;
    for (const tp of tempos) { if (tp.tick > tick) break; s += ((tp.tick - last) * us) / div / 1e6; last = tp.tick; us = tp.us; }
    return s + ((tick - last) * us) / div / 1e6;
  };
  const notes = raw.map((e) => ({ t: toSec(e.tick), note: e.note, vel: e.vel })).sort((x, y) => x.t - y.t);
  return { notes, bpm: Math.round((60e6 / tempos[tempos.length > 1 ? 1 : 0].us) * 10) / 10 };
}
