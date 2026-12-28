// Song data, undo history, the audio engine and saving. No page elements in here.

import { COLORS, WINE } from './theme.js';
import { set } from './settings.js';
import { wav } from './encode.js';
import { makePanner, aim, stopMoving, keyOf, loudness, roomy, lead, leadNow } from './space.js';
export { COLORS };
export const colorOf = t => COLORS[t.ci % 8];
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, e => fn(e.detail));

// ---------- Song ----------
export const buffers = new Map(); // id -> AudioBuffer
const peakCache = new Map();
export const PEAK_RATE = 200; // peaks per second

export const S = {
  song: blankSong(), undo: [], redo: [], sel: new Set(), // sel: ids of every selected clip
  get selected() { return this.sel.size === 1 ? [...this.sel][0] : null; }, // the one selected clip, if it's only one
  set selected(id) { this.sel = new Set(id ? [id] : []); },
};
export const picked = () => S.song.clips.filter(c => S.sel.has(c.id));

export function blankSong(name = 'Untitled') {
  return { id: uid(), name, bpm: 100, tracks: [], clips: [], touched: Date.now() };
}
export const FLAT = { reverb: 0, echo: 0, low: 0, mid: 0, high: 0, drive: 0, chorus: 0, tone: 0 }; // effects at rest
export function makeTrack(name, props = {}) {
  const used = S.song.tracks.map(t => t.ci), free = COLORS.findIndex((_, i) => !used.includes(i)), ci = free < 0 ? S.song.tracks.length % 8 : free;
  return { id: uid(), name, ci, vol: 0.85, pan: 0, mute: false, solo: false,
    fx: { ...FLAT }, ...props };
}
export function makeClip(track, buf, props = {}) {
  return { id: uid(), track, buf, name: 'Clip', start: 0, off: 0, dur: buffers.get(buf).duration,
    gain: 1, fadeIn: 0, fadeOut: 0, rate: 1, muted: false, ...props };
}
export function addBuffer(b) { const id = uid(); buffers.set(id, b); store.saveBuffer(id, b); return id; }
export const clipById = id => S.song.clips.find(c => c.id === id);
export const trackById = id => S.song.tracks.find(t => t.id === id);
export const songEnd = () => laid().reduce((m, c) => Math.max(m, c.start + c.dur), 0);
// A track can repeat its clips: track.loop is how many times they play in all, or -1 to keep going until the rest of the song ends.
// laid() gives every clip plus those repeats, which aren't clips of their own: changing the original changes them all.
export const roundOf = (song, id) => { // how long one round lasts: the clips, up to the end of the beat, or of the bar for played instruments
  const cs = song.clips.filter(c => c.track === id); if (!cs.length) return null; const a = Math.min(...cs.map(c => c.start)), b = Math.max(...cs.map(c => c.start + c.dur)), spb = 60 / song.bpm, step = cs.every(c => c.part) ? spb * 4 : spb; return { cs, a, b, len: Math.max(step, Math.ceil((b - a) / step - 0.06) * step) };
};
export function laid(song = S.song, only) {
  const own = only ? song.clips.filter(c => c.track === only) : song.clips; if (!song.tracks.some(t => t.loop && (!only || t.id === only))) return own; const out = [...own], fixed = new Map(); let end = 0;
  for (const t of song.tracks) { const r = roundOf(song, t.id); if (!r) continue; fixed.set(t.id, r); end = Math.max(end, r.b, t.loop > 1 ? r.a + r.len * t.loop : 0); }
  for (const t of song.tracks) { const r = t.loop && (!only || t.id === only) && fixed.get(t.id); if (!r) continue; const stop = t.loop < 0 ? end : r.a + r.len * t.loop;
    for (let k = 1; r.a + k * r.len < stop - 0.02 && k < 500; k++) for (const c of r.cs) { const start = c.start + k * r.len; if (start >= stop - 0.01) continue; const dur = Math.min(c.dur, stop - start); out.push({ ...c, id: `${c.id}~${k}`, start, dur, fadeIn: Math.min(c.fadeIn, dur / 2), fadeOut: Math.min(c.fadeOut, dur / 2), ghost: true }); } }
  return out;
}

// Every edit goes through edit(), so undo always works.
export function snapshot() { return JSON.stringify(S.song); }
export function pushUndo(before) {
  if (before === snapshot()) return;
  S.undo.push(before); if (S.undo.length > 80) S.undo.shift();
  S.redo = []; changed();
}
export function edit(fn) { const before = snapshot(); const r = fn(S.song); pushUndo(before); return r; }
export function changed() {
  delete S.song.demo; // once touched, the demo is a project like any other
  S.song.touched = Date.now();
  for (const id of S.sel) if (!clipById(id)) S.sel.delete(id);
  prepare(); engine.sync(); store.saveSoon(); emit('change');
}
function travel(from, to) {
  if (!from.length) return false;
  to.push(snapshot()); S.song = JSON.parse(from.pop()); changed(); return true;
}
export const undo = () => travel(S.undo, S.redo);
export const redo = () => travel(S.redo, S.undo);

export function peaksOf(id) {
  if (peakCache.has(id)) return peakCache.get(id);
  const b = buffers.get(id); if (!b) return null;
  const p = computePeaks(b); peakCache.set(id, p); return p;
}
export function computePeaks(b) {
  const step = b.sampleRate / PEAK_RATE, n = Math.ceil(b.length / step), out = new Float32Array(n);
  for (let c = 0; c < Math.min(2, b.numberOfChannels); c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let m = out[i]; const e = Math.min(d.length, (i + 1) * step | 0);
      for (let j = i * step | 0; j < e; j += 2) { const v = Math.abs(d[j]); if (v > m) m = v; }
      out[i] = m;
    }
  }
  return out;
}

// ---------- Engine ----------
function impulse(ctx, secs = 2.2) {
  let seed = 7; const noise = () => (seed = seed * 48271 % 2147483647) / 2147483647; // the same room every time, so exports repeat and separate tracks add up to the mix
  const n = ctx.sampleRate * secs | 0, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (noise() * 2 - 1) * (1 - i / n) ** 3;
  }
  return b;
}
function buildMaster(ctx) {
  const input = ctx.createGain(), limit = ctx.createDynamicsCompressor(), reverb = ctx.createConvolver(), wet = ctx.createGain();
  limit.threshold.value = -3; limit.knee.value = 3; limit.ratio.value = 16; limit.attack.value = 0.002; limit.release.value = 0.12;
  reverb.buffer = impulse(ctx); wet.gain.value = 0.9;
  reverb.connect(wet).connect(input); input.connect(limit);
  return { input, limit, reverb };
}
function buildStrip(ctx, master) {
  const input = ctx.createGain(), low = ctx.createBiquadFilter(), mid = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
  low.type = 'lowshelf'; low.frequency.value = 180; mid.type = 'peaking'; mid.frequency.value = 1200; mid.Q.value = 0.8;
  high.type = 'highshelf'; high.frequency.value = 4500;
  const vol = ctx.createGain(), pan = ctx.createStereoPanner(), send = ctx.createGain();
  const drive = ctx.createWaveShaper(), tone = ctx.createBiquadFilter(), level = ctx.createGain(), flat = ctx.createGain(), post = ctx.createGain(); tone.type = 'peaking'; tone.gain.value = 0;
  const echo = ctx.createDelay(2), echoSend = ctx.createGain(), feed = ctx.createGain();
  input.connect(drive).connect(level).connect(tone).connect(low).connect(mid).connect(high).connect(vol).connect(pan).connect(flat).connect(post).connect(master.input);
  post.connect(send).connect(master.reverb);
  post.connect(echoSend).connect(echo).connect(master.input); echo.connect(feed).connect(echo); feed.gain.value = 0.38;
  return { input, drive, level, tone, low, mid, high, vol, pan, flat, post, send, echo, echoSend, amount: 0 };
}
function chorus(ctx, n) { // two copies that waver a little, one on each side
  const wet = ctx.createGain(); n.lfos = []; [[0.013, 0.63, -0.8], [0.019, 0.81, 0.8]].forEach(([d, f, side]) => { const q = ctx.createDelay(0.1), o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(); q.delayTime.value = d; o.frequency.value = f; g.gain.value = 0.0032; p.pan.value = side; o.connect(g).connect(q.delayTime); o.start(); n.lfos.push(o); n.high.connect(q).connect(p).connect(wet); }); wet.gain.value = 0; wet.connect(n.vol); return wet;
}
const grit = d => { const k = 1 + 34 * d * d + 5 * d, c = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1; c[i] = Math.tanh(k * x); } return c; };
function dispose(n) { stopMoving(n); n.lfos?.forEach(o => o.stop()); n.post.disconnect(); n.echo.disconnect(); n.send.disconnect(); n.input.disconnect(); }
function applyStrip(n, t, song, ctx, instant) {
  const anySolo = song.tracks.some(x => x.solo), heard = !t.mute && (!anySolo || t.solo);
  const set = (p, v) => instant ? (p.value = v) : p.setTargetAtTime(v, ctx.currentTime, 0.02);
  const f = { ...FLAT, ...t.fx }, sp = t.space; set(n.vol.gain, heard ? t.vol ** 1.6 * 1.3 : 0); set(n.pan.pan, t.pan);
  if (n.amount !== f.drive) { n.amount = f.drive; n.drive.curve = f.drive > 0 ? grit(f.drive) : null; set(n.level.gain, 1 / (1 + 10 * f.drive / (1 + 0.6 * f.drive))); }
  const kind = f.tone < 0 ? 'lowpass' : f.tone > 0 ? 'highpass' : 'peaking'; if (n.tone.type !== kind) n.tone.type = kind; if (f.tone) set(n.tone.frequency, f.tone < 0 ? 16000 * 2 ** (6.3 * f.tone) : 40 * 2 ** (6 * f.tone));
  if (f.chorus > 0) n.wobble ||= chorus(ctx, n); if (n.wobble) set(n.wobble.gain, f.chorus * 0.45);
  if (sp && !n.panner) { n.panner = makePanner(ctx); n.round = ctx.createGain(); n.round.gain.value = 0; n.vol.connect(n.panner).connect(n.round).connect(n.post); }
  set(n.flat.gain, sp ? 0 : 1); if (n.round) set(n.round.gain, sp ? loudness(sp) : 0);
  const key = keyOf(sp, song.bpm); if (key !== n.key) { n.key = key; if (sp) { const live = ctx === engine.ctx; aim(n, sp, song.bpm, ctx, live ? engine.now() : 0, live ? ctx.currentTime : 0, live && engine.playing, instant); } else stopMoving(n); }
  set(n.low.gain, f.low); set(n.mid.gain, f.mid); set(n.high.gain, f.high);
  set(n.send.gain, Math.min(1, f.reverb + (sp ? roomy(sp) : 0))); set(n.echoSend.gain, f.echo * 0.7); set(n.echo.delayTime, Math.min(1.9, 45 / song.bpm));
}
export function envelope(c, x) {
  let v = 1;
  if (c.fadeIn > 0) v = Math.min(v, x / c.fadeIn);
  if (c.fadeOut > 0) v = Math.min(v, (c.dur - x) / c.fadeOut);
  return clamp(v, 0, 1);
}
// Plays clip c so that song time `from` lands at context time `at`.
// Clips set to keep their pitch play from a stretched copy of the part they use. Copies are made in the background and never saved.
const copies = new Map(); let line = Promise.resolve(); // key -> { from, buffer, ready }
export const keeps = c => !!c.keep && Math.abs(c.rate - 1) > 0.002 && buffers.has(c.buf);
function regionOf(c) { const len = buffers.get(c.buf).duration, a = Math.max(0, Math.floor((c.off - 1) / 10) * 10), b = Math.min(len, Math.ceil((c.off + c.dur * c.rate + 1) / 10) * 10); return { a, b, key: [c.buf, c.rate, a, b].join() }; }
function copyFor(c) {
  const { a, b, key } = regionOf(c); if (copies.has(key)) return copies.get(key); const e = { from: a, buffer: null, dropped: false }, src = buffers.get(c.buf), rate = c.rate; copies.set(key, e);
  e.ready = line = line.catch(() => {}).then(() => e.dropped ? null : new Promise((ok, no) => {
    const part = sliceBuffer(src, a, b - a), ch = Array.from({ length: part.numberOfChannels }, (_, i) => part.getChannelData(i).slice()), w = new Worker('js/stretch-worker.js', { type: 'module' });
    w.onerror = x => { w.terminate(); copies.delete(key); emit('stretch'); no(new Error(x.message || 'stretch')); };
    w.onmessage = ({ data }) => { w.terminate(); const out = new AudioBuffer({ length: data[0].length, numberOfChannels: data.length, sampleRate: src.sampleRate }); data.forEach((d, i) => out.copyToChannel(d, i)); e.buffer = out; ok(); emit('stretch'); if (engine.playing) engine.sync(); };
    w.postMessage({ ch, sr: src.sampleRate, rate }, ch.map(x => x.buffer));
  })); e.ready.catch(() => {}); return e;
}
export const stretching = c => keeps(c) && !copyFor(c).buffer;
function prepare() { // make the copies this song needs, let go of the rest
  const need = new Set(); for (const c of laid()) if (keeps(c)) { need.add(regionOf(c).key); copyFor(c); } for (const [k, e] of copies) if (!need.has(k)) { e.dropped = true; copies.delete(k); }
}
function scheduleClip(ctx, c, dest, at, from) {
  const buf = buffers.get(c.buf);
  if (!buf || c.muted || c.start + c.dur <= from + 0.002) return null;
  const into = Math.max(0, from - c.start), when = at + Math.max(0, c.start - from), left = c.dur - into;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  const copy = keeps(c) ? copyFor(c) : null, flat = copy?.buffer; src.buffer = flat || buf; src.playbackRate.value = flat ? 1 : c.rate;
  const e = { dur: c.dur, fadeIn: Math.max(c.fadeIn, 0.004), fadeOut: Math.max(c.fadeOut, 0.004) }, p = g.gain;
  p.setValueAtTime(envelope(e, into) * c.gain, when);
  if (into < e.fadeIn) p.linearRampToValueAtTime(c.gain, when + e.fadeIn - into);
  const out = c.dur - e.fadeOut;
  if (into < out) p.setValueAtTime(c.gain, when + Math.max(out, e.fadeIn) - into);
  p.linearRampToValueAtTime(0, when + left);
  src.connect(g).connect(dest); if (flat) src.start(when, (c.off - copy.from) / c.rate + into, left); else src.start(when, c.off + into * c.rate, left * c.rate);
  return src;
}

export const engine = {
  ctx: null, playing: false, pos: 0, metro: set.metro, strips: new Map(), live: [], base: 0, from: 0, nextBeat: 0, rec: null, perf: false, gates: [], loop: null, next: null, // loop: the part to repeat, { a, b } in seconds; next: the coming round, already lined up
  ready() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // sound even with the iPhone silent switch on
      const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.master = buildMaster(ctx); this.out = ctx.createAnalyser(); this.out.fftSize = 2048; this.out.smoothingTimeConstant = 0.78;
      this.master.limit.connect(this.out).connect(ctx.destination); lead(ctx.sampleRate); setInterval(() => this.playing && this.tick(), 200); // the screen's own timer stops when the page is hidden
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
    return this.ctx;
  },
  strip(t) {
    let n = this.strips.get(t.id);
    if (!n) {
      n = buildStrip(this.ctx, this.master); n.meter = this.ctx.createAnalyser(); n.meter.fftSize = 512; n.post.connect(n.meter);
      applyStrip(n, t, S.song, this.ctx, true); this.strips.set(t.id, n);
    }
    return n;
  },
  applyMix() { if (this.ctx) for (const t of S.song.tracks) applyStrip(this.strip(t), t, S.song, this.ctx); },
  now() { if (!this.playing) return this.pos; if (this.next && this.ctx.currentTime >= this.next.base) this.turn(); return Math.max(this.from, this.from + this.ctx.currentTime - this.base); },
  repeats() { return this.loop && !this.rec && !this.perf ? this.loop : null; },
  setLoop(l) { this.loop = l; if (this.playing && !this.rec) this.play(this.now()); emit('loop'); },
  turn() { const n = this.next, old = this.gates; this.next = null; this.base = n.base; this.from = this.pos = n.from; this.live = n.live; this.gates = n.gates; this.nextBeat = n.beat; for (const g of old) g.disconnect(); emit('turn'); },
  line(from, at, to = Infinity) { // lines up every clip from song time `from`, stopping at `to`
    const ctx = this.ctx, live = [], gates = new Map();
    for (const c of laid()) {
      const t = trackById(c.track); if (!t || c.start >= to) continue; let g = gates.get(t.id); const early = t.space ? leadNow(ctx.sampleRate) : 0;
      if (!g) { g = ctx.createGain(); g.connect(this.strip(t).input); if (to < Infinity) { const end = at - early + to - from; g.gain.setValueAtTime(1, end - 0.006); g.gain.linearRampToValueAtTime(0, end); } gates.set(t.id, g); }
      const s = scheduleClip(ctx, c, g, at - early, from); if (s) { if (to < Infinity) s.stop(at + to - from + 0.01); live.push(s); }
    }
    return { live, gates: [...gates.values()] };
  },
  travel(from, at) { for (const t of S.song.tracks) if (t.space) { const n = this.strip(t); aim(n, t.space, S.song.bpm, this.ctx, from, at, true); } },
  sync() { // after an edit: refresh mixer and, if playing, what's scheduled
    if (!this.ctx) return;
    for (const [id, n] of this.strips) if (!trackById(id)) { dispose(n); this.strips.delete(id); }
    this.applyMix();
    if (this.playing && !this.rec) { clearTimeout(this.resync); this.resync = setTimeout(() => this.playing && !this.rec && this.play(this.now()), 40); }
  },
  silence() { for (const s of [...this.live, ...this.next?.live || []]) { try { s.stop(); } catch {} } for (const g of [...this.gates, ...this.next?.gates || []]) g.disconnect(); this.live = []; this.gates = []; this.next = null; for (const n of this.strips.values()) stopMoving(n); },
  play(from = this.pos, delay = 0.06) {
    const ctx = this.ready(); this.silence(); this.applyMix();
    this.base = ctx.currentTime + delay; this.from = this.pos = from; this.playing = true;
    const l = this.repeats(); Object.assign(this, this.line(from, this.base, l && from < l.b ? l.b : undefined)); this.travel(from, ctx.currentTime);
    this.nextBeat = Math.ceil(from / (60 / S.song.bpm) - 1e-6);
    emit('transport');
  },
  // Closing or reloading the page with sound running can freeze the browser, so the sound is cut first, and joined up again if the page comes back.
  leave() { if (!this.ctx) return; this.pause(); this.master.limit.disconnect(); this.out.disconnect(); this.ctx.suspend(); this.left = true; },
  back() { if (!this.left) return; this.left = false; this.master.limit.connect(this.out).connect(this.ctx.destination); },
  pause() { if (!this.playing) return; this.pos = this.now(); this.playing = false; this.silence(); emit('transport'); },
  seek(t) { t = Math.max(0, t); if (this.playing && !this.rec) this.play(t); else if (!this.rec) this.pos = t; emit('seek'); },
  click(when, strong) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = strong ? 1650 : 1100; g.gain.setValueAtTime(Math.max(0.002, set.click), when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
    o.connect(g).connect(this.ctx.destination); o.start(when); o.stop(when + 0.06); this.live.push(o);
  },
  tick() { // called every frame
    if (!this.playing) return;
    const spb = 60 / S.song.bpm, t = this.now(), l = this.repeats(), round = l && this.from < l.b;
    if (round && !this.next && t > l.b - 0.6) {
      const base = this.base + l.b - this.from, beat = Math.ceil(l.a / spb - 1e-6); this.next = { base, from: l.a, beat, ...this.line(l.a, base, l.b) }; this.travel(l.a, base);
      if (this.metro && Math.abs(beat * spb - l.a) < 0.001) { const own = this.live; this.live = this.next.live; this.click(base, beat % 4 === 0); this.live = own; this.next.beat++; }
    }
    while (this.nextBeat * spb < t + 0.25 && !(round && this.nextBeat * spb > l.b - 0.001)) {
      if (this.metro) this.click(Math.max(this.ctx.currentTime, this.base + this.nextBeat * spb - this.from), this.nextBeat % 4 === 0);
      this.nextBeat++;
    }
    if (!round && !this.rec && !this.perf && t > songEnd() + 0.05 && songEnd() > 0) { this.pause(); this.pos = 0; emit('seek'); emit('ended'); }
  },
  level(id) {
    const a = id ? this.strips.get(id)?.meter : this.out; if (!a || !this.playing) return 0;
    const d = this.tmp ||= new Float32Array(2048), n = a.fftSize; a.getFloatTimeDomainData(d.length === n ? d : d.subarray(0, n));
    let m = 0; for (let i = 0; i < n; i += 2) m = Math.max(m, Math.abs(d[i])); return Math.min(1, m);
  },

  // ----- Recording -----
  async openMic() {
    const ctx = this.ready();
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('mic'), { name: 'Insecure' });
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: set.echo, noiseSuppression: set.noise, autoGainControl: set.agc, ...(set.mic && { deviceId: { ideal: set.mic } }) } });
    if (!this.workletReady) { await ctx.audioWorklet.addModule('js/recorder-worklet.js'); this.workletReady = true; }
    await ctx.resume();
    return stream;
  },
  startRecording(stream, bars) { // bars to count in first
    const ctx = this.ctx, src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'recorder', { numberOfOutputs: 1 });
    const mute = ctx.createGain(); mute.gain.value = 0; src.connect(node).connect(mute).connect(ctx.destination);
    const spb = 60 / S.song.bpm, wait = spb * 4 * bars, at = this.pos;
    const rec = this.rec = { chunks: [], first: null, at, peaks: [], level: 0, src, node, stream, begin: 0 };
    node.port.onmessage = ({ data }) => {
      if (rec.first === null) rec.first = data.time;
      rec.chunks.push(data.samples);
      let m = 0; for (let i = 0; i < data.samples.length; i += 2) m = Math.max(m, Math.abs(data.samples[i]));
      rec.level = m; if (data.time >= rec.begin) rec.peaks.push(m);
    };
    this.play(at, wait + 0.12); rec.begin = this.base; rec.chunkSecs = 1024 / ctx.sampleRate;
    for (let i = 0; i < 4 * bars; i++) this.click(this.base - wait + i * spb, i % 4 === 0);
    emit('transport'); return rec;
  },
  stopRecording() {
    const rec = this.rec, ctx = this.ctx; if (!rec) return null;
    const end = ctx.currentTime; this.pause(); this.rec = null;
    rec.node.port.onmessage = null; rec.src.disconnect(); rec.node.disconnect(); rec.stream.getTracks().forEach(t => t.stop());
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    emit('transport');
    if (rec.first === null || end <= rec.begin + 0.1) return null;
    // Shift by the round trip through speaker and mic so the take lines up with the song.
    const inLat = rec.stream.getAudioTracks()[0]?.getSettings?.().latency || 0.01;
    const lag = (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + inLat;
    const all = new Float32Array(rec.chunks.reduce((n, c) => n + c.length, 0)); let o = 0;
    for (const c of rec.chunks) { all.set(c, o); o += c.length; }
    const cut = clamp(Math.round((rec.begin + lag - rec.first) * ctx.sampleRate), 0, all.length), len = all.length - cut;
    if (len < ctx.sampleRate * 0.1) return null;
    const b = ctx.createBuffer(1, len, ctx.sampleRate); b.copyToChannel(all.subarray(cut), 0);
    this.pos = rec.at; emit('seek');
    return { buffer: b, at: rec.at };
  },
};

export async function decode(arrayBuffer) {
  const ctx = engine.ctx || new OfflineAudioContext(2, 1, 44100);
  return new Promise((ok, no) => { const p = ctx.decodeAudioData(arrayBuffer, ok, no); p?.catch?.(no); });
}
export const loudEnd = song => laid(song).reduce((m, c) => c.muted ? m : Math.max(m, c.start + c.dur), 0);
export async function renderSong(song = S.song, onProgress, { rate = 44100, from = 0, to = 0, limit = true } = {}) {
  const all = laid(song); for (const c of all) if (keeps(c) && !c.muted) { const e = copyFor(c); await e.ready; if (!e.buffer) await copyFor(c).ready; }
  const end = loudEnd(song), wet = song.tracks.some(t => t.fx.reverb || t.fx.echo || t.space), secs = to && to < end - 0.001 ? to - from : end - from + (wet ? 2.5 : 0.1);
  const shift = song.tracks.some(t => t.space) ? Math.round(await lead(rate) * rate) : 0; // placed tracks start first, the rest wait for them, then the wait is cut off
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(secs * rate)) + shift, rate), master = buildMaster(ctx); (limit ? master.limit : master.input).connect(ctx.destination);
  for (const t of song.tracks) {
    const n = buildStrip(ctx, master); applyStrip(n, t, song, ctx, true);
    if (t.space) aim(n, t.space, song.bpm, ctx, from, 0, true, true);
    for (const c of all) if (c.track === t.id) scheduleClip(ctx, c, n.input, t.space ? 0 : shift / rate, from);
  }
  const iv = onProgress && setInterval(() => onProgress(ctx.currentTime / (ctx.length / rate)), 100);
  try {
    const b = await ctx.startRendering(); if (!shift) return b;
    const out = new AudioBuffer({ length: b.length - shift, numberOfChannels: 2, sampleRate: rate }); for (let c = 0; c < 2; c++) out.copyToChannel(b.getChannelData(c).subarray(shift), c); return out;
  } finally { clearInterval(iv); }
}
// The sound of one clip by itself (its slice of the source, no fades), for the stem splitter.
export function sliceBuffer(b, off, secs) {
  const a = Math.round(off * b.sampleRate), n = Math.max(1, Math.min(b.length - a, Math.round(secs * b.sampleRate)));
  const out = new AudioBuffer({ length: n, numberOfChannels: Math.min(2, b.numberOfChannels), sampleRate: b.sampleRate });
  for (let c = 0; c < out.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(a, a + n), c);
  return out;
}
export const toWav = b => wav(Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c)), b.sampleRate, 16);

// ---------- Saving (this device only) ----------
let dbp;
const idb = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('offcut', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('songs'); r.result.createObjectStore('buffers'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const op = async (name, mode, fn) => {
  const db = await idb();
  return new Promise((ok, no) => { const tx = db.transaction(name, mode), r = fn(tx.objectStore(name)); tx.oncomplete = () => ok(r?.result); tx.onerror = tx.onabort = () => no(tx.error); });
};
const failed = e => { console.warn('Saving failed', e); emit('savefail'); };
export const store = {
  timer: 0,
  saveSoon() { clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 500); },
  async save() {
    clearTimeout(this.timer); const song = JSON.parse(snapshot());
    if (!song.clips.length && !song.tracks.length && /^Untitled/.test(song.name)) return;
    try { await op('songs', 'readwrite', s => s.put(song, song.id)); localStorage.setItem('offcut-last', song.id); } catch (e) { failed(e); }
  },
  hold: new Set(), // sounds on their way in, before the song that uses them is saved
  saveBuffer(id, b) { return this.writeBuffer(id, b).catch(failed); },
  writeBuffer(id, b) {
    const ch = []; for (let c = 0; c < b.numberOfChannels; c++) ch.push(b.getChannelData(c).slice());
    return op('buffers', 'readwrite', s => s.put({ rate: b.sampleRate, ch }, id));
  },
  async put(song) { delete song.demo; await op('songs', 'readwrite', s => s.put(song, song.id)); emit('stored'); },
  all: () => op('songs', 'readonly', s => s.getAll()),
  has: async id => buffers.has(id) || !!await op('buffers', 'readonly', s => s.count(id)),
  get: id => op('songs', 'readonly', s => s.get(id)),
  async sounds(song) { // every sound a saved song uses, without opening it
    const out = new Map(); for (const id of new Set(song.clips.map(c => c.buf))) { const b = buffers.get(id) || await this.buffer(id); if (b) out.set(id, b); } return out;
  },
  async buffer(id) {
    const r = await op('buffers', 'readonly', s => s.get(id)); if (!r) return null;
    const b = new AudioBuffer({ length: r.ch[0].length, numberOfChannels: r.ch.length, sampleRate: r.rate }); r.ch.forEach((d, i) => b.copyToChannel(d, i)); return b;
  },
  async list() { try { return (await op('songs', 'readonly', s => s.getAll())).sort((a, b) => b.touched - a.touched); } catch { return []; } },
  async open(id) {
    const song = await op('songs', 'readonly', s => s.get(id)); if (!song) return false;
    for (const b of new Set(song.clips.map(c => c.buf))) if (!buffers.has(b)) {
      const ab = await this.buffer(b); if (ab) buffers.set(b, ab);
    }
    song.clips = song.clips.filter(c => buffers.has(c.buf));
    use(song); this.tidy(); return true;
  },
  async remove(id, quiet) { if (!quiet) emit('removed', id); await op('songs', 'readwrite', s => s.delete(id)); if (localStorage.getItem('offcut-last') === id) localStorage.removeItem('offcut-last'); this.tidy(); },
  async tidy() { // drop sounds no saved song or undo step uses
    const keep = new Set(this.hold); [snapshot(), ...S.undo, ...S.redo].forEach(j => JSON.parse(j).clips.forEach(c => keep.add(c.buf)));
    try {
      for (const s of await op('songs', 'readonly', s => s.getAll())) s.clips.forEach(c => keep.add(c.buf)); // if this fails, nothing is dropped
      for (const k of await op('buffers', 'readonly', s => s.getAllKeys())) if (!keep.has(k)) await op('buffers', 'readwrite', s => s.delete(k)); } catch {}
    for (const k of buffers.keys()) if (!keep.has(k)) { buffers.delete(k); peakCache.delete(k); }
  },
};
export function use(song) {
  for (const t of song.tracks) t.fx = { ...FLAT, ...t.fx };
  for (const t of song.tracks) if (t.ci === undefined) { t.ci = Math.max(0, WINE.indexOf(t.color)); delete t.color; } // songs from before themes
  engine.pause(); S.song = song; S.undo = []; S.redo = []; S.selected = null; engine.pos = 0; engine.loop = null; prepare(); engine.sync(); emit('change'); emit('opened'); emit('seek'); emit('loop');
}
