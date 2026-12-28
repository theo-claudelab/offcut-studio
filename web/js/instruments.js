// Playable instruments: real recordings, plus a few sounds made from scratch.
import { engine, decode } from './core.js';
const span = (a, b, s) => Array.from({ length: Math.ceil((b - a) / s) }, (_, i) => a + i * s);
export const INST = [
  { id: 'piano', fam: 0, name: 'Piano', icon: 'piano', notes: span(24, 100, 4), gain: 4.2, rel: 0.18, oct: 4, chords: 1 },
  { id: 'epiano', fam: 0, name: 'Electric piano', icon: 'piano', notes: span(28, 93, 4), gain: 4, rel: 0.15, oct: 4, chords: 1 },
  { id: 'guitar', fam: 1, name: 'Acoustic guitar', icon: 'guitar', notes: span(36, 89, 3), gain: 4, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'eguitar', fam: 1, name: 'Electric guitar', icon: 'guitar', notes: span(36, 89, 3), gain: 4, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'rock', fam: 1, name: 'Rock guitar', icon: 'guitar', notes: span(36, 85, 4), gain: 2.6, rel: 0.1, oct: 3, chords: 1, strum: 1 },
  { id: 'bass', fam: 2, name: 'Bass guitar', icon: 'bass', notes: span(24, 64, 3), gain: 4.6, rel: 0.08, oct: 2 },
  { id: 'kit', fam: 7, name: 'Drum kit', icon: 'drums', drums: ['Kick', 'Snare', 'Hat', 'Open hat', 'Stick', 'Pedal hat', 'High tom', 'Low tom', 'Crash', 'Ride', 'Bell', 'Splash'], gain: 0.85 },
  { id: 'beat', fam: 7, made: 1, name: 'Beat machine', icon: 'drums', drums: ['Kick', 'Snare', 'Hat', 'Open hat', 'Clap', 'Sub', 'High tom', 'Low tom', 'Crash', 'Rim', 'Cowbell', 'Shaker'], gain: 0.8 },
  { id: 'strings', fam: 3, name: 'Strings', icon: 'bow', notes: span(36, 93, 4), gain: 3.4, rel: 0.35, oct: 4, chords: 1 },
  { id: 'organ', fam: 0, name: 'Organ', icon: 'piano', notes: span(36, 93, 4), gain: 2.8, rel: 0.06, oct: 4, chords: 1 },
  { id: 'trumpet', fam: 4, name: 'Trumpet', icon: 'horn', notes: span(48, 89, 4), gain: 3, rel: 0.08, oct: 4 },
  { id: 'sax', fam: 4, name: 'Saxophone', icon: 'horn', notes: span(44, 85, 4), gain: 3, rel: 0.08, oct: 4 },
  { id: 'synth', fam: 6, name: 'Synth', icon: 'tune', notes: span(24, 97, 6), made: 1, gain: 0.55, rel: 0.12, oct: 4, chords: 1 },
  { id: 'pad', fam: 6, name: 'Soft pad', icon: 'tune', notes: span(36, 91, 6), made: 1, gain: 0.7, rel: 0.6, oct: 4, chords: 1 },
  { id: 'harpsi', name: 'Harpsichord', icon: 'piano', fam: 0, more: 1, notes: span(36, 89, 6), gain: 3.5, rel: 0.1, oct: 4, chords: 1 },
  { id: 'clav', name: 'Clavinet', icon: 'piano', fam: 0, more: 1, notes: span(36, 89, 6), gain: 3.1, rel: 0.06, oct: 3, chords: 1 },
  { id: 'church', name: 'Church organ', icon: 'piano', fam: 0, more: 1, notes: span(36, 92, 6), gain: 2.7, rel: 0.25, oct: 4, chords: 1 },
  { id: 'accordion', name: 'Accordion', icon: 'piano', fam: 0, more: 1, notes: span(48, 89, 5), gain: 3.3, rel: 0.1, oct: 4, chords: 1 },
  { id: 'nylon', name: 'Nylon guitar', icon: 'guitar', fam: 1, more: 1, notes: span(40, 89, 5), gain: 3.1, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'jazz', name: 'Jazz guitar', icon: 'guitar', fam: 1, more: 1, notes: span(40, 87, 5), gain: 3.1, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'muted', name: 'Muted guitar', icon: 'guitar', fam: 1, more: 1, notes: span(40, 81, 5), gain: 3.6, rel: 0.06, oct: 3, chords: 1, strum: 1 },
  { id: 'banjo', name: 'Banjo', icon: 'guitar', fam: 1, more: 1, notes: span(48, 87, 5), gain: 3.5, rel: 0.12, oct: 3, chords: 1, strum: 1 },
  { id: 'sitar', name: 'Sitar', icon: 'guitar', fam: 1, more: 1, notes: span(48, 83, 5), gain: 4.8, rel: 0.25, oct: 4 },
  { id: 'koto', name: 'Koto', icon: 'guitar', fam: 1, more: 1, notes: span(48, 85, 5), gain: 3.3, rel: 0.25, oct: 4 },
  { id: 'upright', name: 'Upright bass', icon: 'bass', fam: 2, more: 1, notes: span(28, 63, 4), gain: 2.3, rel: 0.1, oct: 2 },
  { id: 'slap', name: 'Slap bass', icon: 'bass', fam: 2, more: 1, notes: span(28, 63, 4), gain: 3.2, rel: 0.07, oct: 2 },
  { id: 'synbass', name: 'Synth bass', icon: 'bass', fam: 2, more: 1, notes: span(24, 63, 5), gain: 3.0, rel: 0.07, oct: 2 },
  { id: 'violin', name: 'Violin', icon: 'bow', fam: 3, more: 1, notes: span(55, 97, 4), gain: 3.1, rel: 0.15, oct: 5 },
  { id: 'cello', name: 'Cello', icon: 'bow', fam: 3, more: 1, notes: span(36, 77, 4), gain: 3.3, rel: 0.2, oct: 3 },
  { id: 'pizz', name: 'Plucked strings', icon: 'bow', fam: 3, more: 1, notes: span(40, 91, 5), gain: 2.6, rel: 0.15, oct: 4, chords: 1 },
  { id: 'harp', name: 'Harp', icon: 'bow', fam: 3, more: 1, notes: span(36, 97, 6), gain: 4.3, rel: 0.4, oct: 4, chords: 1 },
  { id: 'choir', name: 'Choir', icon: 'vocals', fam: 3, more: 1, notes: span(43, 85, 5), gain: 3.3, rel: 0.35, oct: 4, chords: 1 },
  { id: 'trombone', name: 'Trombone', icon: 'horn', fam: 4, more: 1, notes: span(40, 75, 4), gain: 2.2, rel: 0.08, oct: 3 },
  { id: 'frhorn', name: 'French horn', icon: 'horn', fam: 4, more: 1, notes: span(40, 79, 4), gain: 2.3, rel: 0.12, oct: 3 },
  { id: 'brass', name: 'Brass section', icon: 'horn', fam: 4, more: 1, notes: span(43, 85, 5), gain: 3.1, rel: 0.1, oct: 4, chords: 1 },
  { id: 'clarinet', name: 'Clarinet', icon: 'horn', fam: 4, more: 1, notes: span(50, 91, 5), gain: 2.4, rel: 0.08, oct: 4 },
  { id: 'oboe', name: 'Oboe', icon: 'horn', fam: 4, more: 1, notes: span(58, 92, 4), gain: 3.2, rel: 0.08, oct: 5 },
  { id: 'flute', name: 'Flute', icon: 'horn', fam: 4, more: 1, notes: span(60, 97, 4), gain: 2.7, rel: 0.1, oct: 5 },
  { id: 'panflute', name: 'Pan flute', icon: 'horn', fam: 4, more: 1, notes: span(60, 95, 5), gain: 2.6, rel: 0.12, oct: 5 },
  { id: 'harmonica', name: 'Harmonica', icon: 'horn', fam: 4, more: 1, notes: span(60, 89, 4), gain: 4.1, rel: 0.08, oct: 4 },
  { id: 'musicbox', name: 'Music box', icon: 'bell', fam: 5, more: 1, notes: span(60, 99, 6), gain: 3.9, rel: 0.4, oct: 5, chords: 1 },
  { id: 'vibes', name: 'Vibraphone', icon: 'bell', fam: 5, more: 1, notes: span(53, 90, 5), gain: 4.9, rel: 0.4, oct: 4, chords: 1 },
  { id: 'marimba', name: 'Marimba', icon: 'bell', fam: 5, more: 1, notes: span(45, 94, 6), gain: 2.6, rel: 0.25, oct: 4, chords: 1 },
  { id: 'kalimba', name: 'Kalimba', icon: 'bell', fam: 5, more: 1, notes: span(53, 90, 5), gain: 3.9, rel: 0.3, oct: 4, chords: 1 },
  { id: 'steel', name: 'Steel drums', icon: 'bell', fam: 5, more: 1, notes: span(55, 92, 5), gain: 3.3, rel: 0.3, oct: 4, chords: 1 },
  { id: 'lead', name: 'Synth lead', icon: 'tune', fam: 6, notes: span(36, 97, 6), made: 1, gain: 0.55, rel: 0.1, oct: 5 },
  { id: 'pluck', name: 'Synth pluck', icon: 'tune', fam: 6, notes: span(36, 97, 6), made: 1, gain: 0.7, rel: 0.2, oct: 4, chords: 1 },
  { id: 'sub', name: '808 bass', icon: 'bass', fam: 2, notes: span(24, 61, 6), made: 1, gain: 0.5, rel: 0.08, oct: 2 },
  { id: 'trap', made: 1, name: 'Trap kit', icon: 'drums', fam: 7, drums: ['Kick', 'Snare', 'Hat', 'Open hat', 'Clap', '808', 'High 808', 'Snap', 'Crash', 'Rim', 'Tick', 'Riser'], gain: 0.8 },
  { id: 'perc', made: 1, name: 'Percussion', icon: 'drums', fam: 7, drums: ['High conga', 'Low conga', 'Slap', 'High bongo', 'Low bongo', 'Shaker', 'Tambourine', 'Wood block', 'Claves', 'Cowbell', 'Guiro', 'Triangle'], gain: 0.8 },
  { id: 'adlib', name: 'Adlibs', icon: 'vocals', fam: 8, more: 'vox', drums: ['Hey', 'Ayy', 'Ah yeah', 'Oh yeah', 'Ooh', 'Woo', 'Let’s go', 'Go', 'Wow', 'Yes', 'Crowd hey', 'Echo ayy'], gain: 0.9 },
  { id: 'counthi', name: 'Count and call', icon: 'vocals', fam: 8, more: 'vox', drums: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Go', 'Stop', 'Up', 'Down'], gain: 0.9 },
  { id: 'countlo', name: 'Count, low voice', icon: 'vocals', fam: 8, more: 'vox', drums: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Go', 'Stop', 'Up', 'Down'], gain: 0.9 },
  { id: 'chop', name: 'Vocal chops', icon: 'vocals', fam: 8, more: 'vox', notes: [51, 58, 61, 66], gain: 0.9, rel: 0.06, oct: 4, chords: 1 },
  { id: 'oohs', name: 'Oohs', icon: 'vocals', fam: 8, more: 'vox', notes: span(43, 86, 5), gain: 3.3, rel: 0.25, oct: 4, chords: 1 },
  { id: 'vox', name: 'Synth voices', icon: 'vocals', fam: 8, more: 'vox', notes: span(43, 86, 5), gain: 3, rel: 0.3, oct: 4, chords: 1 },
];
export const FAMILIES = ['Keys', 'Guitars', 'Bass', 'Strings and choir', 'Wind and brass', 'Bells and mallets', 'Synths', 'Drums', 'Voices'];
export const instOf = id => INST.find(i => i.id === id) || INST[0];
export const files = () => ['sounds/index.json', ...INST.filter(i => !i.made && !i.more).map(i => `sounds/${i.id}.mp3`)];
export const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const hz = n => 440 * 2 ** ((n - 69) / 12), bank = new Map();
// Each instrument is one file: its notes' MP3s end to end, with index.json saying where each starts.
const grab = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r; };
const index = {};
async function pack(id) {
  const m = instOf(id).more, from = m === 1 ? 'more' : m || 'index'; index[from] ||= grab(`sounds/${from}.json`).then(r => r.json()); let all; try { all = await index[from]; } catch (e) { index[from] = null; throw e; }
  const raw = await (await grab(`sounds/${id}.mp3`)).arrayBuffer(); return Promise.all(all[id].map(async ([k, at, n]) => [k, await ready(raw.slice(at, at + n))]));
}
async function ready(bytes) {
  const b = await decode(bytes), d = b.getChannelData(0);
  let i = 0; const max = b.sampleRate * 0.06; while (i < max && Math.abs(d[i]) < 0.002) i++; return { b, at: i < max ? Math.max(0, i - 20) / b.sampleRate : 0 }; // skip the silence MP3s start with
}
const offline = (s, fn) => { const c = new OfflineAudioContext(2, s * 44100 | 0, 44100); fn(c); return c.startRendering().then(b => ({ b, at: 0 })); };
function voice(id, n) {
  if (id === 'lead') return offline(4, c => { const f = c.createBiquadFilter(), g = c.createGain(), v = c.createOscillator(), d = c.createGain(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.value = Math.min(12000, hz(n) * 7); v.frequency.value = 5.2; d.gain.setValueAtTime(0, 0.25); d.gain.linearRampToValueAtTime(9, 0.7); v.connect(d); v.start(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.2, 0.012); g.gain.linearRampToValueAtTime(0.15, 3.9); f.connect(g).connect(c.destination); for (const [t, k] of [['square', 0], ['sawtooth', 7]]) { const o = c.createOscillator(); o.type = t; o.frequency.value = hz(n); o.detune.value = k; d.connect(o.detune); o.connect(f); o.start(); } });
  if (id === 'pluck') return offline(2, c => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 7; f.frequency.setValueAtTime(Math.min(16000, hz(n) * 16), 0); f.frequency.exponentialRampToValueAtTime(hz(n) * 1.2, 0.28); g.gain.setValueAtTime(0.4, 0); g.gain.exponentialRampToValueAtTime(0.001, 1.6); f.connect(g).connect(c.destination); [-6, 6].forEach(k => { const o = c.createOscillator(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = k; p.pan.value = k / 12; o.connect(p).connect(f); o.start(); }); });
  if (id === 'sub') return offline(3, c => { const o = c.createOscillator(), w = c.createWaveShaper(), g = c.createGain(); w.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2)); o.frequency.setValueAtTime(hz(n) * 2.6, 0); o.frequency.exponentialRampToValueAtTime(hz(n), 0.045); g.gain.setValueAtTime(0.75, 0); g.gain.setTargetAtTime(0, 0.5, 0.75); o.connect(w).connect(g).connect(c.destination); o.start(); });
  return offline(id === 'pad' ? 6 : 4, c => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.connect(g).connect(c.destination);
    if (id === 'synth') { f.Q.value = 5; f.frequency.setValueAtTime(Math.min(15000, hz(n) * 14), 0); f.frequency.exponentialRampToValueAtTime(Math.min(9000, hz(n) * 4), 0.5); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.3, 0.004); g.gain.exponentialRampToValueAtTime(0.14, 3.9); }
    else { f.frequency.value = Math.min(5000, hz(n) * 5); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.22, 0.35); g.gain.linearRampToValueAtTime(0.18, 5.9); }
    [-9, 0, 9].forEach((d, i) => { const o = c.createOscillator(), p = c.createStereoPanner(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = d; p.pan.value = (i - 1) * 0.6; o.connect(p).connect(f); o.start(); }); });
}
const HITS = [], TRAP = [], PERC = [], SETS = { beat: HITS, trap: TRAP, perc: PERC };
{
  const noise = (c, len, type, freq, vol, at = 0, q = 0.8) => { const b = c.createBuffer(1, 44100 * len | 0, 44100), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len); s.connect(f).connect(g).connect(c.destination); s.start(at); };
  const tone = (c, from, to, len, vol, drop = 0.07, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, 0); o.frequency.exponentialRampToValueAtTime(to, drop); g.gain.setValueAtTime(vol, 0); g.gain.exponentialRampToValueAtTime(0.0008, len); o.connect(g).connect(c.destination); o.start(); o.stop(len); };
  HITS.push([0.6, c => { tone(c, 190, 48, 0.55, 0.95); noise(c, 0.012, 'highpass', 3000, 0.3); }], [0.3, c => { tone(c, 260, 170, 0.14, 0.5); noise(c, 0.24, 'highpass', 1400, 0.6); }], [0.08, c => noise(c, 0.06, 'highpass', 8000, 0.75)], [0.42, c => noise(c, 0.4, 'highpass', 7200, 0.6)],
    [0.3, c => { for (const t of [0, 0.011, 0.022]) noise(c, t === 0.022 ? 0.22 : 0.02, 'bandpass', 1500, 1.4, t, 1.4); }], [1.3, c => tone(c, 120, 41, 1.25, 0.95, 0.09)], [0.4, c => tone(c, 300, 170, 0.36, 0.8, 0.12)], [0.5, c => tone(c, 190, 95, 0.46, 0.85, 0.12)],
    [1.6, c => { noise(c, 1.5, 'highpass', 5200, 0.55); noise(c, 0.5, 'bandpass', 3400, 0.4); }], [0.07, c => { tone(c, 1750, 1650, 0.05, 0.7, 0.03, 'triangle'); noise(c, 0.02, 'highpass', 2500, 0.3); }], [0.35, c => { tone(c, 562, 560, 0.32, 0.28, 0.1, 'square'); tone(c, 845, 843, 0.32, 0.24, 0.1, 'square'); }], [0.12, c => noise(c, 0.1, 'bandpass', 6200, 0.9)]);
  const skin = (f, len, v = 0.8) => [len + 0.05, c => { tone(c, f * 1.35, f, len, v, 0.03); noise(c, 0.012, 'bandpass', f * 6, 0.5); }], ring = (fs, len, v, type = 'square') => [len + 0.05, c => { for (const f of fs) tone(c, f, f, len, v / fs.length, 0.1, type); }];
  TRAP.push([0.4, c => { tone(c, 230, 52, 0.36, 1, 0.05); noise(c, 0.008, 'highpass', 4000, 0.4); }], [0.3, c => { tone(c, 320, 190, 0.1, 0.45, 0.04); noise(c, 0.2, 'highpass', 2200, 0.8); }], [0.05, c => noise(c, 0.035, 'highpass', 9500, 0.8)], [0.35, c => noise(c, 0.3, 'highpass', 8500, 0.55)], HITS[4], [2.2, c => { tone(c, 150, 43.6, 2.1, 0.95, 0.07); tone(c, 150, 87.3, 0.6, 0.18, 0.07, 'triangle'); }], [1.8, c => { tone(c, 190, 65.4, 1.7, 0.9, 0.07); tone(c, 190, 130.8, 0.5, 0.16, 0.07, 'triangle'); }], [0.1, c => { noise(c, 0.05, 'bandpass', 2600, 1.6, 0, 2.5); tone(c, 1900, 1200, 0.03, 0.3, 0.02); }], HITS[8], HITS[9], [0.03, c => noise(c, 0.018, 'bandpass', 5200, 1.2, 0, 3)], [2, c => { const b = c.createBuffer(1, 88200, 44100), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const q = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); q.buffer = b; f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(400, 0); f.frequency.exponentialRampToValueAtTime(9000, 1.95); g.gain.setValueAtTime(0.02, 0); g.gain.linearRampToValueAtTime(0.7, 1.95); g.gain.linearRampToValueAtTime(0, 2); q.connect(f).connect(g).connect(c.destination); q.start(); }]);
  PERC.push(skin(310, 0.22), skin(205, 0.3), [0.1, c => { tone(c, 620, 380, 0.06, 0.6, 0.02); noise(c, 0.05, 'bandpass', 1900, 1.2); }], skin(480, 0.13, 0.7), skin(350, 0.16, 0.75), [0.12, c => noise(c, 0.09, 'bandpass', 7000, 1, 0, 1.2)], [0.25, c => { noise(c, 0.2, 'highpass', 7500, 0.5); for (const f of [6100, 7400, 8900]) tone(c, f, f, 0.14, 0.07, 0.1, 'square'); }], ring([980, 1475], 0.07, 1.1, 'sine'), ring([2480], 0.06, 0.8, 'sine'), HITS[10], [0.28, c => { for (let i = 0; i < 11; i++) noise(c, 0.02, 'bandpass', 3200, 0.8, i * 0.021, 3); }], ring([4100, 6270, 8800], 1.1, 0.4, 'sine'));
}
export function load(id) { // -> Map of note -> sample
  if (!bank.has(id)) { const i = instOf(id), keys = i.drums ? i.drums.map((_, k) => k) : i.notes;
    const p = (i.made ? Promise.all(keys.map(async k => [k, await (i.drums ? offline(...SETS[id][k]) : voice(id, k))])) : pack(id)).then(a => { const m = new Map(a); m.keysList = [...m.keys()]; p.ready = m; return m; });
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
