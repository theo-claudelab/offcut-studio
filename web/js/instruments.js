// Playable instruments: real recordings, plus a few sounds made from scratch.
import { engine, decode } from './core.js';
const span = (a, b, s) => Array.from({ length: Math.ceil((b - a) / s) }, (_, i) => a + i * s);
export const INST = [
  { id: 'piano', name: 'Piano', icon: 'piano', notes: span(24, 100, 4), gain: 4.2, rel: 0.18, oct: 4, chords: 1 },
  { id: 'epiano', name: 'Electric piano', icon: 'piano', notes: span(28, 93, 4), gain: 4, rel: 0.15, oct: 4, chords: 1 },
  { id: 'guitar', name: 'Acoustic guitar', icon: 'guitar', notes: span(36, 89, 3), gain: 4, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'eguitar', name: 'Electric guitar', icon: 'guitar', notes: span(36, 89, 3), gain: 4, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'rock', name: 'Rock guitar', icon: 'guitar', notes: span(36, 85, 4), gain: 2.6, rel: 0.1, oct: 3, chords: 1, strum: 1 },
  { id: 'bass', name: 'Bass guitar', icon: 'bass', notes: span(24, 64, 3), gain: 4.6, rel: 0.08, oct: 2 },
  { id: 'kit', name: 'Drum kit', icon: 'drums', drums: ['Kick', 'Snare', 'Hat', 'Open hat', 'Stick', 'Pedal hat', 'High tom', 'Low tom', 'Crash', 'Ride', 'Bell', 'Splash'], gain: 0.85 },
  { id: 'beat', made: 1, name: 'Beat machine', icon: 'drums', drums: ['Kick', 'Snare', 'Hat', 'Open hat', 'Clap', 'Sub', 'High tom', 'Low tom', 'Crash', 'Rim', 'Cowbell', 'Shaker'], gain: 0.8 },
  { id: 'strings', name: 'Strings', icon: 'bow', notes: span(36, 93, 4), gain: 3.4, rel: 0.35, oct: 4, chords: 1 },
  { id: 'organ', name: 'Organ', icon: 'piano', notes: span(36, 93, 4), gain: 2.8, rel: 0.06, oct: 4, chords: 1 },
  { id: 'trumpet', name: 'Trumpet', icon: 'horn', notes: span(48, 89, 4), gain: 3, rel: 0.08, oct: 4 },
  { id: 'sax', name: 'Saxophone', icon: 'horn', notes: span(44, 85, 4), gain: 3, rel: 0.08, oct: 4 },
  { id: 'synth', name: 'Synth', icon: 'tune', notes: span(24, 97, 6), made: 1, gain: 0.55, rel: 0.12, oct: 4, chords: 1 },
  { id: 'pad', name: 'Soft pad', icon: 'tune', notes: span(36, 91, 6), made: 1, gain: 0.7, rel: 0.6, oct: 4, chords: 1 },
];
export const instOf = id => INST.find(i => i.id === id) || INST[0];
export const files = () => ['sounds/index.json', ...INST.filter(i => !i.made).map(i => `sounds/${i.id}.mp3`)];
export const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const hz = n => 440 * 2 ** ((n - 69) / 12), bank = new Map();
// Each instrument is one file: its notes' MP3s end to end, with index.json saying where each starts.
const grab = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r; };
let index;
async function pack(id) {
  index ||= grab('sounds/index.json').then(r => r.json()); let all; try { all = await index; } catch (e) { index = null; throw e; }
  const raw = await (await grab(`sounds/${id}.mp3`)).arrayBuffer(); return Promise.all(all[id].map(async ([k, at, n]) => [k, await ready(raw.slice(at, at + n))]));
}
async function ready(bytes) {
  const b = await decode(bytes), d = b.getChannelData(0);
  let i = 0; const max = b.sampleRate * 0.06; while (i < max && Math.abs(d[i]) < 0.002) i++; return { b, at: i < max ? Math.max(0, i - 20) / b.sampleRate : 0 }; // skip the silence MP3s start with
}
const offline = (s, fn) => { const c = new OfflineAudioContext(2, s * 44100 | 0, 44100); fn(c); return c.startRendering().then(b => ({ b, at: 0 })); };
function voice(id, n) {
  return offline(id === 'pad' ? 6 : 4, c => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.connect(g).connect(c.destination);
    if (id === 'synth') { f.Q.value = 5; f.frequency.setValueAtTime(Math.min(15000, hz(n) * 14), 0); f.frequency.exponentialRampToValueAtTime(Math.min(9000, hz(n) * 4), 0.5); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.3, 0.004); g.gain.exponentialRampToValueAtTime(0.14, 3.9); }
    else { f.frequency.value = Math.min(5000, hz(n) * 5); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.22, 0.35); g.gain.linearRampToValueAtTime(0.18, 5.9); }
    [-9, 0, 9].forEach((d, i) => { const o = c.createOscillator(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = d; p.pan.value = (i - 1) * 0.6; o.connect(p).connect(f); o.start(); }); });
}
const HITS = [];
{
  const noise = (c, len, type, freq, vol, at = 0, q = 0.8) => { const b = c.createBuffer(1, 44100 * len | 0, 44100), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len); s.connect(f).connect(g).connect(c.destination); s.start(at); };
  const tone = (c, from, to, len, vol, drop = 0.07, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, 0); o.frequency.exponentialRampToValueAtTime(to, drop); g.gain.setValueAtTime(vol, 0); g.gain.exponentialRampToValueAtTime(0.0008, len); o.connect(g).connect(c.destination); o.start(); o.stop(len); };
  HITS.push([0.6, c => { tone(c, 190, 48, 0.55, 0.95); noise(c, 0.012, 'highpass', 3000, 0.3); }], [0.3, c => { tone(c, 260, 170, 0.14, 0.5); noise(c, 0.24, 'highpass', 1400, 0.6); }], [0.08, c => noise(c, 0.06, 'highpass', 8000, 0.75)], [0.42, c => noise(c, 0.4, 'highpass', 7200, 0.6)],
    [0.3, c => { for (const t of [0, 0.011, 0.022]) noise(c, t === 0.022 ? 0.22 : 0.02, 'bandpass', 1500, 1.4, t, 1.4); }], [1.3, c => tone(c, 120, 41, 1.25, 0.95, 0.09)], [0.4, c => tone(c, 300, 170, 0.36, 0.8, 0.12)], [0.5, c => tone(c, 190, 95, 0.46, 0.85, 0.12)],
    [1.6, c => { noise(c, 1.5, 'highpass', 5200, 0.55); noise(c, 0.5, 'bandpass', 3400, 0.4); }], [0.07, c => { tone(c, 1750, 1650, 0.05, 0.7, 0.03, 'triangle'); noise(c, 0.02, 'highpass', 2500, 0.3); }], [0.35, c => { tone(c, 562, 560, 0.32, 0.28, 0.1, 'square'); tone(c, 845, 843, 0.32, 0.24, 0.1, 'square'); }], [0.12, c => noise(c, 0.1, 'bandpass', 6200, 0.9)]);
}
export function load(id) { // -> Map of note -> sample
  if (!bank.has(id)) { const i = instOf(id), keys = i.drums ? i.drums.map((_, k) => k) : i.notes;
    const p = (i.made ? Promise.all(keys.map(async k => [k, await (i.drums ? offline(...HITS[k]) : voice(id, k))])) : pack(id)).then(a => { const m = new Map(a); m.keysList = [...m.keys()]; p.ready = m; return m; });
    bank.set(id, p); p.catch(() => bank.delete(id)); }
  return bank.get(id);
}
// Sounds one note. With no length it rings until .stop() is called.
export function sound(ctx, dest, id, n, when, len, vel = 0.8) {
  const m = bank.get(id)?.ready, i = instOf(id); if (!m) return null; const k = i.drums ? n : m.keysList.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a), s = m.get(k); if (!s) return null;
  const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = s.b; if (!i.drums) src.playbackRate.value = 2 ** ((n - k) / 12);
  const v = i.gain * vel ** 1.4; g.gain.setValueAtTime(v, when); src.connect(g).connect(dest); src.start(when, s.at); let over = false;
  const stop = t => { if (over || i.drums) return; over = true; g.gain.setTargetAtTime(0, t, i.rel / 3); src.stop(t + i.rel * 2.5); }; if (len != null) stop(when + len);
  return { stop, kill() { try { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, ctx.currentTime, 0.008); src.stop(ctx.currentTime + 0.05); } catch {} } };
}
// part = { inst, bpm, beats, notes: [{ n, t, d, v }] } with times in beats
export async function renderPart(p) {
  await load(p.inst); const s = 60 / p.bpm, len = p.beats * s + (instOf(p.inst).drums ? 1 : 1.5), c = new OfflineAudioContext(2, Math.ceil(len * 44100), 44100);
  for (const x of p.notes) sound(c, c.destination, p.inst, x.n, x.t * s, x.d * s, x.v); return c.startRendering();
}
export const barsFor = beats => Math.max(1, Math.ceil(beats / 4 - 0.02)) * 4;
// Chords that belong to a key, and how a guitar would hold them
export const chordsIn = key => [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [10, ''], [7, '7']].map(([d, q]) => { const root = (key + d) % 12; return { root, name: FLATS[root] + q, tones: [0, q === 'm' ? 3 : 4, 7, ...(q === '7' ? [10] : [])].map(x => (root + x) % 12) }; });
export const strings = ch => { const open = [40, 45, 50, 55, 59, 64]; let started = false; return open.map((o, i) => { for (let f = 0; f <= 4; f++) if (started ? ch.tones.includes((o + f) % 12) : (o + f) % 12 === ch.root) { started = true; return o + f; } return null; }); };
export const voicing = (ch, oct) => { const b = 12 * oct + ch.root + (ch.root > 7 ? -12 : 0); return [b, ...ch.tones.map(t => { let n = 12 * (oct + 1) + t; return t > 7 ? n - 12 + 0 : n; })].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b); };
