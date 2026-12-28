// Offcut project files: a zip holding project.json and each sound without quality loss.
import { buffers, uid, clamp, S, use, store } from './core.js';
import { zip, unzip, wav, peak } from './encode.js';
import { INST } from './instruments.js';
import { MOVES, NEAR } from './space.js';
export const TYPE = 'application/x-offcut', isProject = f => /\.offcut$/i.test(f.name);
const FORMAT = 1;
// Runs the export worker and hands back what it made.
export function encode(ch, rate, opts, onProgress, signal) {
  return new Promise((ok, no) => {
    const w = new Worker('js/export-worker.js', { type: 'module' }), stop = () => { w.terminate(); no(new DOMException('Stopped', 'AbortError')); }; if (signal?.aborted) return stop(); signal?.addEventListener('abort', stop);
    const end = f => v => { w.terminate(); signal?.removeEventListener('abort', stop); f(v); };
    w.onerror = e => end(no)(new Error(e.message || 'worker')); w.onmessage = ({ data }) => { if (data.progress !== undefined) onProgress?.(data.progress); else if (data.error) end(no)(new Error(data.error)); else end(ok)(data); };
    w.postMessage({ ch, rate, opts }, ch.map(c => c.buffer));
  });
}
const channels = b => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice());
// One sound as a small file, and back. The gain undoes the scaling that keeps loud peaks from clipping.
export async function packSound(b, bits, signal) {
  const ch = channels(b), top = peak(ch), gain = bits === 16 && top > 0 ? top / 0.999 : top > 0.999 ? top / 0.999 : 1; if (gain !== 1) for (const c of ch) for (let k = 0; k < c.length; k++) c[k] /= gain;
  return { blob: (await encode(ch, b.sampleRate, { format: 'flac', bits, tags: {} }, null, signal)).blob, gain, rate: b.sampleRate, channels: b.numberOfChannels };
}
export async function readSound(data, { channels: ch, rate, gain }) {
  const b = await new OfflineAudioContext(ch, 1, rate).decodeAudioData(data); if (gain > 0 && gain !== 1 && gain < 1000) for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let k = 0; k < d.length; k++) d[k] *= gain; } return b;
}
export async function packProject(song, sounds, { exact = false, onProgress, signal } = {}) { // sounds: Map of id -> AudioBuffer
  const ids = [...new Set(song.clips.map(c => c.buf))].filter(id => sounds.has(id)), files = [], audio = [];
  for (const [i, id] of ids.entries()) {
    const b = sounds.get(id), name = `audio/${String(i + 1).padStart(3, '0')}.${exact ? 'wav' : 'flac'}`, { blob, gain } = exact ? { blob: wav(channels(b), b.sampleRate, 32), gain: 1 } : await packSound(b, 24, signal);
    files.push({ name, blob }); audio.push({ id, file: name, rate: b.sampleRate, channels: b.numberOfChannels, length: b.length, gain }); onProgress?.((i + 1) / ids.length); if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
  }
  const json = JSON.stringify({ app: 'offcut', format: FORMAT, saved: new Date().toISOString(), song, audio }, null, 1);
  return zip([{ name: 'project.json', blob: new Blob([json]) }, ...files], TYPE);
}
export class ProjectError extends Error {}
// Files can come from anyone, so only known fields with sensible values are kept, and every id is made anew.
function clean(raw, ids) {
  const num = (v, d, a, b) => Number.isFinite(v) ? clamp(v, a, b) : d, str = (v, d) => (typeof v === 'string' ? v : d).slice(0, 60) || d, inst = v => INST.some(i => i.id === v) ? v : undefined, map = new Map(), list = v => Array.isArray(v) ? v : [];
  const song = { id: uid(), name: str(raw.name, 'Untitled'), bpm: Math.round(num(raw.bpm, 100, 50, 200)), touched: Date.now() }; if (raw.key) song.key = Math.round(num(raw.key, 0, 0, 11)); if (raw.chords) song.chords = str(raw.chords, '');
  song.tracks = list(raw.tracks).slice(0, 200).map((t, i) => { const id = uid(), f = t.fx || {}; map.set(t.id, id); const out = { id, name: str(t.name, 'Track'), ci: num(t.ci, i, 0, 7) % 8 | 0, vol: num(t.vol, 0.85, 0, 1.2), pan: num(t.pan, 0, -1, 1), mute: !!t.mute, solo: !!t.solo, fx: { reverb: num(f.reverb, 0, 0, 1), echo: num(f.echo, 0, 0, 1), low: num(f.low, 0, -15, 15), mid: num(f.mid, 0, -15, 15), high: num(f.high, 0, -15, 15), drive: num(f.drive, 0, 0, 1), chorus: num(f.chorus, 0, 0, 1), tone: num(f.tone, 0, -1, 1) } }; const p = t.space; if (p && typeof p === 'object') { let x = num(p.x, 0, -1, 1), z = num(p.z, 0.6, -1, 1); const r = Math.hypot(x, z); if (r < NEAR) { x = 0; z = NEAR; } else if (r > 1) { x /= r; z /= r; } out.space = { x, z, h: num(p.h, 0, -1, 1), move: MOVES.some(m => m[0] === p.move) ? p.move : 'still', bars: num(p.bars, 4, 1, 64) }; const ks = list(p.keys).slice(0, 2000).filter(k => k && [k.t, k.a, k.r, k.h].every(Number.isFinite)).map(k => ({ t: clamp(k.t, 0, 86400), a: clamp(k.a, -1e4, 1e4), r: clamp(k.r, NEAR, 1), h: clamp(k.h, -1, 1) })).sort((a, b) => a.t - b.t); if (ks.length) out.space.keys = ks; else if (out.space.move === 'path') out.space.move = 'still'; } if (t.voice) out.voice = true; if (t.loop) { const n = Math.round(num(t.loop, 0, -1, 64)); if (n < 0 || n > 1) out.loop = n; } if (inst(t.inst)) out.inst = t.inst; return out; });
  song.clips = list(raw.clips).filter(c => map.has(c.track) && ids.has(c.buf)).map(c => {
    const s = ids.get(c.buf), rate = num(c.rate, 1, 0.5, 2), off = num(c.off, 0, 0, Math.max(0, s.duration - 0.05)), dur = num(c.dur, s.duration, 0.05, Math.max(0.05, (s.duration - off) / rate)), p = c.part;
    const out = { id: uid(), track: map.get(c.track), buf: s.id, name: str(c.name, 'Clip'), start: num(c.start, 0, 0, 86400), off, dur, gain: num(c.gain, 1, 0, 2), fadeIn: num(c.fadeIn, 0, 0, dur / 2), fadeOut: num(c.fadeOut, 0, 0, dur / 2), rate, muted: !!c.muted };
    if (c.keep === true) out.keep = true;
    if (p && inst(p.inst)) { const beats = clamp(Math.ceil(num(p.beats, 4, 4, 64) / 4) * 4, 4, 64); out.part = { inst: p.inst, bpm: num(p.bpm, song.bpm, 30, 300), beats, notes: list(p.notes).slice(0, 5000).map(n => ({ n: Math.round(num(n.n, 60, 0, 127)), t: num(n.t, 0, 0, beats), d: num(n.d, 0.25, 0.05, beats), v: num(n.v, 0.8, 0, 1) })) }; }
    return out;
  });
  return song;
}
async function readWav(blob, a) { const raw = await blob.slice(44, 44 + a.length * a.channels * 4).arrayBuffer(), x = new Float32Array(raw), n = x.length / a.channels | 0, b = new AudioBuffer({ length: n, numberOfChannels: a.channels, sampleRate: a.rate }); for (let c = 0; c < a.channels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = x[i * a.channels + c]; } return b; }
export async function openProject(file, onProgress) {
  let entries, meta; try { entries = await unzip(file); meta = JSON.parse(await entries.get('project.json').text()); if (meta.app !== 'offcut' || !meta.song) throw 0; } catch { throw new ProjectError('That isn’t an Offcut project, or the file is damaged.'); }
  if (meta.format > FORMAT) throw new ProjectError('This project was made with a newer Offcut. Reload the app to update it, then try again.');
  const ids = new Map(), list = Array.isArray(meta.audio) ? meta.audio : []; let lost = 0;
  for (const [i, a] of list.entries()) {
    try {
      const blob = entries.get(a.file), ch = a.channels === 1 ? 1 : 2, rate = clamp(a.rate | 0, 8000, 96000); let b;
      if (/\.wav$/.test(a.file)) b = await readWav(blob, { ...a, channels: ch, rate });
      else b = await readSound(await blob.arrayBuffer(), { channels: ch, rate, gain: a.gain > 1 ? a.gain : 1 });
      const id = uid(); buffers.set(id, b); await store.saveBuffer(id, b); ids.set(a.id, { id, duration: b.duration });
    } catch (e) { console.warn('A sound in the project could not be read', e); lost++; }
    onProgress?.((i + 1) / list.length);
  }
  const song = clean(meta.song, ids); if (list.length && !ids.size) throw new ProjectError('None of the sounds in that project could be read.');
  await store.save(); use(song); await store.save(); return lost;
}
