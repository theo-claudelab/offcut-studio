// Where each track sits around your head. A track's `space` is { x, z, h, move, bars }: x to the right and z to the front
// (both -1 to 1), h up or down (-1 to 1), and how it travels, if it does. No `space` means plain left and right.
// Timed moves (`path`) use `keys`: { t, a, r, h }, where to be at song time t. The angle a (0 in front, growing clockwise) keeps counting past a full turn, so a track can go round and round.
export const MOVES = [['still', 'Stay put'], ['circle', 'Circle around'], ['back', 'Circle the other way'], ['sway', 'Side to side'], ['eight', 'Figure of eight'], ['over', 'Over and under'], ['drift', 'Drift'], ['path', 'Timed moves']];
export const NEAR = 0.24;
const TAU = Math.PI * 2, timed = s => s.move === 'path' && s.keys?.length > 0;
export function pose(s, t) { // where a track is at song time t, as angle, distance and height
  if (!timed(s)) return { a: Math.atan2(s.x, s.z), r: Math.hypot(s.x, s.z), h: s.h };
  const k = s.keys; let lo = 0, hi = k.length - 1; if (t <= k[0].t) return k[0]; if (t >= k[hi].t) return k[hi]; while (hi - lo > 1) { const m = lo + hi >> 1; k[m].t <= t ? lo = m : hi = m; }
  const p = k[lo], q = k[hi], f = (t - p.t) / (q.t - p.t || 1); return { a: p.a + (q.a - p.a) * f, r: p.r + (q.r - p.r) * f, h: p.h + (q.h - p.h) * f };
}
const unit = p => { const up = p.h * 1.25, c = Math.cos(up); return { x: Math.sin(p.a) * c, y: Math.sin(up), z: Math.cos(p.a) * c }; };
const far = s => Math.min(1, Math.max(0, (pose(s, Infinity).r - NEAR) / (1 - NEAR)));
export const loudness = s => 1.65 * (1.08 - 0.62 * far(s)), roomy = s => 0.05 + 0.3 * far(s); // further away: quieter, with more of the room
// The path as a fixed point plus slow waves: [axis, size, trips per round, starting angle]. Sound and picture both follow it.
export function path(s) {
  const r = Math.hypot(s.x, s.z) || 1, x = s.x / r, z = s.z / r, up = s.h * 1.25, c = Math.cos(up), y = Math.sin(up), a = Math.atan2(x, z);
  if (s.move === 'circle') return { x: 0, y, z: 0, w: [['x', c, 1, a], ['z', c, 1, a + TAU / 4]] };
  if (s.move === 'back') return { x: 0, y, z: 0, w: [['x', c, 1, TAU / 2 - a], ['z', c, 1, TAU / 4 - a]] };
  if (s.move === 'eight') return { x: 0, y, z: 0, w: [['x', c, 1, a], ['z', c * 0.75, 2, 2 * a + TAU / 4]] };
  if (s.move === 'sway') return { x: 0, y, z: (z < 0 ? -0.45 : 0.45) * c, w: [['x', c, 1, Math.asin(Math.max(-1, Math.min(1, x)))]] };
  if (s.move === 'over') return { x: x * 0.5, y: 0, z: 0, w: [['y', 1, 1, 0], ['z', z < 0 ? -1 : 1, 1, TAU / 4]] };
  if (s.move === 'drift') return { x: x * c * 0.4, y, z: z * c * 0.4 + 0.15, w: [['x', 0.7, 1, a], ['x', 0.3, 2.3, 1], ['z', 0.6, 0.7, a + 2], ['y', 0.35, 0.5, 0]] };
  return { x: x * c, y, z: z * c, w: [] };
}
const period = (s, bpm) => (s.bars || 4) * 240 / bpm;
export function whereAt(s, t, bpm) { // for drawing
  if (timed(s)) { const q = pose(s, t), v = unit(q); return { x: v.x * q.r, y: v.y, z: v.z * q.r }; }
  const p = path(s), o = { x: p.x, y: p.y, z: p.z }, T = period(s, bpm); for (const [k, a, f, ph] of p.w) o[k] += a * Math.sin(TAU * f * t / T + ph); const r = Math.hypot(s.x, s.z); return { x: o.x * r, y: o.y, z: o.z * r };
}
export const keyOf = (s, bpm) => !s ? '' : timed(s) ? 'path' + s.keys.map(k => [k.t, k.a, k.r, k.h]).join() : [s.x, s.z, s.h, s.move, s.move === 'still' ? 0 : s.bars, s.move === 'still' ? 0 : bpm].join();
export function makePanner(ctx) {
  const n = ctx.createPanner(); n.panningModel = 'HRTF'; n.rolloffFactor = 0; n.channelCount = 1; n.channelCountMode = 'clamped-max'; if (n.positionX) { n.positionZ.value = -1; } return n;
}
// Points the panner, and sets it moving if it should. `song` is the song time at context time `at`.
export function aim(n, s, bpm, ctx, song, at, moving, instant) {
  const p = path(s), pan = n.panner, axis = { x: pan.positionX, y: pan.positionY, z: pan.positionZ }; stopMoving(n, at);
  if (timed(s)) return follow(n, s, ctx, song, at, moving, instant, axis);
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
// Timed moves: the settings rest at the last stop, and a slow signal adds the difference from there until it's reached.
const STEP = 100; // points a second
function follow(n, s, ctx, song, at, moving, instant, axis) {
  const last = pose(s, Infinity), end = unit(last), near = r => ({ x: r, z: 0 }), here = moving ? last : pose(s, song), v = unit(here);
  if (!axis.x) return n.panner.setPosition?.(v.x, v.y, -v.z); const now = Math.max(at, ctx.currentTime), to = (q, x) => instant ? (q.value = x) : moving ? q.setValueAtTime(x, at) : q.setTargetAtTime(x, now, 0.015);
  to(axis.x, v.x); to(axis.y, v.y); to(axis.z, -v.z); if (!moving) return; const left = s.keys.at(-1).t - song; if (left <= 0) return;
  const len = Math.ceil(left * STEP) + 2, lines = [axis.x, axis.y, axis.z, n.round.gain, n.send.gain].map(q => [q, ctx.createBuffer(1, len, 8000)]), d = lines.map(l => l[1].getChannelData(0)), l0 = loudness(near(last.r)), r0 = roomy(near(last.r));
  for (let i = 0; i < len - 1; i++) { const p = pose(s, song + i / STEP), u = unit(p); d[0][i] = u.x - end.x; d[1][i] = u.y - end.y; d[2][i] = end.z - u.z; d[3][i] = loudness(near(p.r)) - l0; d[4][i] = roomy(near(p.r)) - r0; }
  n.waves = lines.map(([q, b]) => { const o = ctx.createBufferSource(); o.buffer = b; o.playbackRate.value = STEP / 8000; o.connect(q); o.start(at); return o; });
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
