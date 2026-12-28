// Where each track sits around your head. A track's `space` is { x, z, h, move, bars }: x to the right and z to the front
// (both -1 to 1), h up or down (-1 to 1), and how it travels, if it does. No `space` means plain left and right.
export const MOVES = [['still', 'Stay put'], ['circle', 'Circle around'], ['sway', 'Side to side'], ['over', 'Over and under'], ['drift', 'Drift']];
export const NEAR = 0.24;
const TAU = Math.PI * 2, far = s => Math.min(1, Math.max(0, (Math.hypot(s.x, s.z) - NEAR) / (1 - NEAR)));
export const loudness = s => 1.65 * (1.08 - 0.62 * far(s)), roomy = s => 0.05 + 0.3 * far(s); // further away: quieter, with more of the room
// The path as a fixed point plus slow waves: [axis, size, trips per round, starting angle]. Sound and picture both follow it.
export function path(s) {
  const r = Math.hypot(s.x, s.z) || 1, x = s.x / r, z = s.z / r, up = s.h * 1.25, c = Math.cos(up), y = Math.sin(up), a = Math.atan2(x, z);
  if (s.move === 'circle') return { x: 0, y, z: 0, w: [['x', c, 1, a], ['z', c, 1, a + TAU / 4]] };
  if (s.move === 'sway') return { x: 0, y, z: (z < 0 ? -0.45 : 0.45) * c, w: [['x', c, 1, Math.asin(Math.max(-1, Math.min(1, x)))]] };
  if (s.move === 'over') return { x: x * 0.5, y: 0, z: 0, w: [['y', 1, 1, 0], ['z', z < 0 ? -1 : 1, 1, TAU / 4]] };
  if (s.move === 'drift') return { x: x * c * 0.4, y, z: z * c * 0.4 + 0.15, w: [['x', 0.7, 1, a], ['x', 0.3, 2.3, 1], ['z', 0.6, 0.7, a + 2], ['y', 0.35, 0.5, 0]] };
  return { x: x * c, y, z: z * c, w: [] };
}
const period = (s, bpm) => (s.bars || 4) * 240 / bpm;
export function whereAt(s, t, bpm) { // for drawing
  const p = path(s), o = { x: p.x, y: p.y, z: p.z }, T = period(s, bpm); for (const [k, a, f, ph] of p.w) o[k] += a * Math.sin(TAU * f * t / T + ph); const r = Math.hypot(s.x, s.z); return { x: o.x * r, y: o.y, z: o.z * r };
}
export const keyOf = (s, bpm) => s ? [s.x, s.z, s.h, s.move, s.move === 'still' ? 0 : s.bars, s.move === 'still' ? 0 : bpm].join() : '';
export function makePanner(ctx) {
  const n = ctx.createPanner(); n.panningModel = 'HRTF'; n.rolloffFactor = 0; n.channelCount = 1; n.channelCountMode = 'clamped-max'; if (n.positionX) { n.positionZ.value = -1; } return n;
}
// Points the panner, and sets it moving if it should. `song` is the song time at context time `at`.
export function aim(n, s, bpm, ctx, song, at, moving, instant) {
  const p = path(s), pan = n.panner, axis = { x: pan.positionX, y: pan.positionY, z: pan.positionZ }; stopMoving(n, at);
  if (!axis.x) return pan.setPosition?.(...Object.values(whereAt(s, song, bpm)).map((v, i) => i === 2 ? -v : v));
  const rest = moving ? p : (() => { const q = whereAt({ ...s, x: s.x, z: s.z }, song, bpm), r = Math.hypot(s.x, s.z); return { x: q.x / r, y: q.y, z: q.z / r }; })();
  for (const k of ['x', 'y', 'z']) { const v = rest[k] * (k === 'z' ? -1 : 1), q = axis[k]; if (instant) q.value = v; else if (moving && p.w.length) q.setValueAtTime(v, at); else q.setTargetAtTime(v, Math.max(at, ctx.currentTime), 0.015); }
  if (!moving) return; const T = period(s, bpm);
  n.waves = p.w.map(([k, a, f, ph]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), start = ph + TAU * f * song / T; // the wave starts wherever the song is
    o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, Math.sin(start)]), new Float32Array([0, Math.cos(start)]), { disableNormalization: true })); o.frequency.value = f / T;
    g.gain.value = a * (k === 'z' ? -1 : 1); o.connect(g).connect(axis[k]); o.start(at); return o;
  });
}
export function stopMoving(n, at = 0) { for (const o of n.waves || []) { try { o.stop(at); } catch {} } n.waves = null; }
// Browsers delay 3D sound by a few milliseconds. This measures it, so placed tracks can start that much sooner.
const leads = new Map();
export const leadNow = rate => leads.get(rate)?.now ?? 0.0066;
export function lead(rate) {
  if (!leads.has(rate)) { const e = { now: undefined }; leads.set(rate, e); e.ready = (async () => {
    const c = new OfflineAudioContext(2, rate / 4 | 0, rate), b = c.createBuffer(1, c.length, rate), s = c.createBufferSource(); b.getChannelData(0)[500] = 1; s.buffer = b; s.connect(makePanner(c)).connect(c.destination); s.start();
    const d = (await c.startRendering()).getChannelData(0); let m = 0, at = 500; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); at = i; } e.now = Math.min(0.03, Math.max(0, (at - 500) / rate)); return e.now;
  })().catch(() => (e.now = 0)); }
  return leads.get(rate).ready;
}
