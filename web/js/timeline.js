// The timeline: one canvas for speed, with touch, mouse, pen and keyboard control.
import { instOf } from './instruments.js';
import { S, engine, peaksOf, PEAK_RATE, clipById, trackById, songEnd, laid, clamp, snapshot, pushUndo, makeTrack, emit, on, buffers, envelope, colorOf } from './core.js';
import { C, mix } from './theme.js';
import { set, ui, calm, watch } from './settings.js';
export let RULER = 24, LANE = 64, HEAD = 78, U = 1; // set by measure()
export const wide = () => W >= 680 * U;
const born = new Map(); // clip id -> time it appeared, for the grow-in
export const view = { pps: 40, x: 0, y: 0, snap: true, follow: true, many: false };
let cv, g, W = 0, H = 0, dpr = 1, drag = null, dirty = true, snapLine = null, vel = 0, level = 0;
const pointers = new Map();
export const redraw = () => { dirty = true; };
let vx = 0, head = 0, lastFrame = 0; // vx: view.x on whole screen pixels, so nothing shimmers while scrolling. head: the playhead as drawn
const X = t => HEAD + (t - vx) * view.pps, T = x => (x - HEAD) / view.pps + view.x;
const minX = () => -10 / view.pps;
const bound = () => {
  view.x = clamp(view.x, minX(), Math.max(minX(), Math.max(songEnd(), engine.rec ? engine.now() : 0) + 8 - (W - HEAD) / view.pps * 0.5));
  view.y = clamp(view.y, 0, Math.max(0, S.song.tracks.length * LANE + 60 - (H - RULER)));
};
// Sizes follow the interface size, the screen and, on automatic, how many tracks there are.
function measure() {
  U = ui.u; const big = wide(), least = (big ? 42 : 54) * U, n = S.song.tracks.length; RULER = Math.round(24 * U); HEAD = Math.round((big ? 204 : 78) * U);
  LANE = Math.round(set.lanes === 'auto' ? clamp((H - RULER - 46 * U) / Math.max(1, n), Math.max(least, 56 * U), 70 * U) : Math.max(least, { short: 42, medium: 64, tall: 104 }[set.lanes] * U));
  const st = cv.parentElement; st.style.setProperty('--lane', LANE + 'px'); st.style.setProperty('--head', HEAD + 'px'); st.style.setProperty('--ruler', RULER + 'px'); st.classList.toggle('wide', big); st.classList.toggle('low', LANE < 62 * U);
}
const tones = new Map(); let toneKey = '';
function tone(color) { // body, waveform and bar colors of a clip
  const k = C.low + C.ink + C.bg; if (k !== toneKey) { tones.clear(); toneKey = k; }
  if (!tones.has(color)) tones.set(color, C.dark ? { body: mix(color, C.low, 0.74), wave: mix(color, '#ffffff', 0.12), edge: mix(color, C.low, 0.35) } : { body: mix(color, '#ffffff', 0.62), wave: mix(color, '#1c1016', 0.45), edge: mix(color, '#1c1016', 0.2) });
  return tones.get(color);
}
export function fit() {
  const end = Math.max(songEnd(), 4); view.pps = clamp((W - HEAD - 28) / end, 2, 400); view.x = minX(); view.y = 0; redraw();
}
export function zoomTo(pps, cx = W / 2) { const t = T(cx); view.pps = clamp(pps, 2, 600); view.x = t - (cx - HEAD) / view.pps; bound(); redraw(); }
export function scrollBy(dy) { const was = view.y; view.y += dy; bound(); redraw(); return view.y - was; }
export function reveal(t) { const x = HEAD + (t - view.x) * view.pps; if (x < HEAD || x > W - 20) { view.x = t - 30 / view.pps; bound(); } redraw(); }
export function pop(ids) { ids.forEach((id, i) => born.set(id, performance.now() + i * 70)); redraw(); }
export function showTrack(id) { const i = S.song.tracks.findIndex(t => t.id === id); if (i < 0) return; const y = i * LANE; if (y < view.y) view.y = y; if (y + LANE > view.y + H - RULER) view.y = y + LANE - (H - RULER); bound(); redraw(); }

const GRID = { bar: 4, 1: 1, 2: 0.5, 4: 0.25, 8: 0.125, 3: 1 / 3 };
const snapStep = () => set.grid === 'auto' ? gridStep() : GRID[set.grid] * 60 / S.song.bpm;
function gridStep() { const spb = 60 / S.song.bpm; for (const m of [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128]) if (spb * m * view.pps >= 13) return spb * m; return spb * 256; }
export function snapTime(t, skip, edges = [0]) { // edges: offsets of the moving clip that may stick
  snapLine = null; if (!view.snap) return Math.max(0, t);
  const step = snapStep(), reach = Math.max(11 / view.pps, set.grid === 'auto' ? 0 : step * 0.5); let best = null;
  const tryAt = (at, e, pull) => { const d = Math.abs(t + e - at) / pull; if (d < reach && (!best || d < best.d)) best = { d, t: at - e, at }; };
  for (const e of edges) {
    tryAt(Math.round((t + e) / step) * step, e, 1); tryAt(engine.now(), e, 1.4);
    for (const c of S.song.clips) if (!(skip?.has ? skip.has(c.id) : c.id === skip)) { tryAt(c.start, e, 1.4); tryAt(c.start + c.dur, e, 1.4); }
  }
  if (best && best.t >= -1e-6) { snapLine = best.at; return Math.max(0, best.t); }
  return Math.max(0, t);
}

function hit(x, y, add) {
  vx = view.x;
  if (y < RULER) { const l = engine.loop; if (l) { const a = Math.abs(x - X(l.a)), b = Math.abs(x - X(l.b)); if (Math.min(a, b) < 13 * U) return { kind: a < b ? 'loopA' : 'loopB' }; } return { kind: 'ruler' }; }
  const lane = Math.floor((y - RULER + view.y) / LANE), tr = S.song.tracks[lane]; if (!tr) return { kind: 'void' };
  const sel = clipById(S.selected);
  if (!add && sel && sel.track === tr.id) {
    const a = X(sel.start), b = X(sel.start + sel.dur), inside = Math.min(18, (b - a) / 4);
    if (x > a - 22 && x < a + inside) return { kind: 'left', clip: sel }; if (x > b - inside && x < b + 22) return { kind: 'right', clip: sel };
  }
  const t = T(x), all = S.song.clips.filter(c => c.track === tr.id && t >= c.start && t <= c.start + c.dur);
  const c = all.find(c => S.sel.has(c.id)) || all.at(-1);
  return c ? { kind: 'clip', clip: c } : { kind: 'void' };
}
const laneAt = y => Math.floor((y - RULER + view.y) / LANE);
function grabClip(d) { // picks up the clip, and with it every other selected one
  const c = d.clip; if (!S.sel.has(c.id)) { if (!d.add) S.sel = new Set(); S.sel.add(c.id); }
  d.mode = 'move'; d.before = snapshot(); d.start0 = c.start; d.t0 = T(d.x0); d.lifted = performance.now(); d.ids = new Set(S.sel);
  d.group = S.song.clips.filter(x => d.ids.has(x.id)).map(x => ({ c: x, start: x.start, lane: S.song.tracks.findIndex(t => t.id === x.track) })); d.lane0 = d.group.find(o => o.c === c || o.c.id === c.id).lane; d.lanes = new Map(d.group.map(o => [o.c.id, o.lane]));
  navigator.vibrate?.(12); emit('select'); redraw();
}
function startBox(d) { d.mode = 'box'; d.base = new Set(d.add ? S.sel : []); d.t0 = T(d.x0); d.top = d.y0 + view.y; redraw(); }
function boxPick(d) { // everything the box touches
  const t = T(d.x), a = Math.min(d.t0, t), b = Math.max(d.t0, t), y = d.y + view.y, l0 = Math.floor((Math.min(d.top, y) - RULER) / LANE), l1 = Math.floor((Math.max(d.top, y) - RULER) / LANE), next = new Set(d.base);
  for (const c of S.song.clips) { const l = S.song.tracks.findIndex(t => t.id === c.track); if (l >= l0 && l <= l1 && c.start < b && c.start + c.dur > a) next.add(c.id); }
  if (next.size !== S.sel.size || [...next].some(id => !S.sel.has(id))) { S.sel = next; emit('select'); } redraw();
}
function down(e) {
  if (engine.rec) return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  try { cv.setPointerCapture(e.pointerId); } catch {} pointers.set(e.pointerId, { x, y }); vel = 0;
  if (pointers.size === 2) {
    if (drag) { clearTimeout(drag.hold); if (drag.before) finish(); }
    const [a, b] = [...pointers.values()]; drag = { mode: 'pinch', d0: Math.max(30, Math.abs(a.x - b.x)), pps0: view.pps, t0: T((a.x + b.x) / 2) }; return;
  }
  if (pointers.size > 1 || e.button > 1) return;
  const mouse = e.pointerType === 'mouse', add = view.many || e.shiftKey || e.ctrlKey || e.metaKey, h = hit(x, y, add), d = drag = { ...h, add, mouse, x0: x, y0: y, x, y, vx: view.x, vy: view.y, mode: 'wait' };
  if (e.button === 1) { d.mode = 'pan'; e.preventDefault(); return; } // the middle button scrolls
  if (h.kind === 'loopA' || h.kind === 'loopB') { d.mode = 'loop'; d.l0 = { ...engine.loop }; }
  else if (h.kind === 'ruler') { d.mode = 'scrub'; scrub(x); }
  else if (h.kind === 'left' || h.kind === 'right') { d.mode = h.kind; d.before = snapshot(); d.c0 = { ...h.clip }; }
  else if (h.kind === 'clip') { if (mouse || S.sel.has(h.clip.id)) d.eager = true; else d.hold = setTimeout(() => d.mode === 'wait' && grabClip(d), 240); }
  else if (!mouse) d.hold = setTimeout(() => { if (d.mode === 'wait') { navigator.vibrate?.(12); startBox(d); } }, 300);
}
function scrub(x) { view.follow = true; const t = Math.max(0, T(clamp(x, HEAD, W))); engine.seek(view.snap ? snapTime(t) : t); snapLine = null; redraw(); }
function move(e) {
  const p = pointers.get(e.pointerId); if (!p || !drag) return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = drag; const dx = x - p.x; p.x = x; p.y = y;
  if (d.mode === 'pinch') { const [a, b] = [...pointers.values()]; if (!b) return; const mid = (a.x + b.x) / 2; view.pps = clamp(d.pps0 * Math.abs(a.x - b.x) / d.d0, 2, 600); view.x = d.t0 - (mid - HEAD) / view.pps; bound(); return redraw(); }
  d.x = x; d.y = y;
  if (d.mode === 'wait' && Math.hypot(x - d.x0, y - d.y0) > 7) { clearTimeout(d.hold); if (d.eager) grabClip(d); else if (d.mouse) startBox(d); else d.mode = 'pan'; }
  if (d.mode === 'pan') { view.x = d.vx - (x - d.x0) / view.pps; view.y = d.vy - (y - d.y0); vel = vel * 0.6 + dx * 0.4; d.at = performance.now(); if (engine.playing) view.follow = false; bound(); redraw(); }
  if (d.mode === 'scrub') scrub(x);
  if (d.mode === 'loop') { const least = 30 / S.song.bpm, t = snapTime(Math.max(0, T(x))), l = d.kind === 'loopA' ? { a: Math.min(t, d.l0.b - least), b: d.l0.b } : { a: d.l0.a, b: Math.max(t, d.l0.a + least) }; engine.loop = l; redraw(); }
  apply();
}
function apply() {
  const d = drag; if (!d) return; if (d.mode === 'box') return boxPick(d); const c = d.clip && clipById(d.clip.id); if (!c) return;
  if (d.mode === 'move') {
    const n = S.song.tracks.length, first = Math.min(...d.group.map(o => o.start)), last = Math.max(...d.group.map(o => o.start + o.c.dur)), rows = d.group.map(o => o.lane);
    const by = Math.max(-first, snapTime(d.start0 + T(d.x) - d.t0, d.ids, [0, c.dur, first - d.start0, last - d.start0]) - d.start0), down = clamp(laneAt(d.y) - d.lane0, -Math.min(...rows), n - Math.max(...rows));
    d.fresh = false; for (const o of d.group) { const l = o.lane + down; o.c.start = Math.max(0, o.start + by); d.lanes.set(o.c.id, l); if (l < n) o.c.track = S.song.tracks[l].id; else d.fresh = true; } redraw();
  } else if (d.mode === 'left') {
    const o = d.c0, end = o.start + o.dur, t = snapTime(T(d.x) - (T(d.x0) - o.start), c.id);
    const s = clamp(t, Math.max(0, o.start - o.off / o.rate), end - 0.05); c.start = s; c.off = Math.max(0, o.off + (s - o.start) * o.rate); c.dur = end - s; fades(c); redraw();
  } else if (d.mode === 'right') {
    const o = d.c0, t = snapTime(T(d.x) - (T(d.x0) - o.start - o.dur), c.id); c.dur = clamp(t - o.start, 0.05, (buffers.get(o.buf).duration - o.off) / o.rate); fades(c); redraw();
  }
}
export function fades(c) { c.fadeIn = Math.min(c.fadeIn, c.dur / 2); c.fadeOut = Math.min(c.fadeOut, c.dur / 2); }
function finish() {
  const d = drag; if (d.mode === 'move' && d.fresh) { const t = makeTrack(d.clip.name); S.song.tracks.push(t); for (const o of d.group) if (d.lanes.get(o.c.id) === S.song.tracks.length - 1) o.c.track = t.id; }
  snapLine = null; pushUndo(d.before); d.before = null; emit('select');
}
function up(e) {
  if (!pointers.delete(e.pointerId) || !drag) return; const d = drag; clearTimeout(d.hold);
  if (d.mode === 'pinch') { drag = null; pointers.clear(); return; }
  if (d.mode === 'loop') { snapLine = null; engine.setLoop(engine.loop); } else if (d.before) finish();
  else if (d.mode === 'wait' && e.type !== 'pointercancel') {
    const id = d.clip?.id;
    if (d.kind === 'clip' || (d.add && id)) { if (d.add) S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); else S.selected = S.selected === id ? null : id; navigator.vibrate?.(6); emit('select'); }
    else if (S.sel.size) { if (!d.add || view.many) { S.selected = null; emit('select'); } } else if (!d.add) scrub(d.x);
  }
  if (d.mode !== 'pan' || performance.now() - d.at > 60) vel = 0; // a finger that stopped first doesn't fling
  drag = null; redraw();
}

// Waveforms are drawn once into small pictures and then just moved, which keeps scrolling smooth on phones.
const TILE = 256, tiles = new Map(), spare = []; let frameNo = 0;
function tile(sig, k, c, pk, width, height, color, perPx) {
  const key = sig + k; let t = tiles.get(key); if (t) { t.used = frameNo; return t.cv; }
  const cv = spare.pop() || document.createElement('canvas'), q = cv.getContext('2d'), pw = Math.round(TILE * dpr), ph = Math.max(1, Math.round(height * dpr)); cv.width = pw; cv.height = ph; q.setTransform(pw / TILE, 0, 0, ph / height, 0, 0); q.fillStyle = color;
  const mid = height / 2, amp = mid - 2, end = Math.min(TILE, width - k * TILE); if (c.part) { noteTile(q, k, c, height); tiles.set(key, { cv, used: frameNo }); return cv; } q.fillRect(0, mid - 0.5, end, 1); q.beginPath();
  for (let x = 0; x < end; x++) {
    const px = k * TILE + x, i = c.off * PEAK_RATE + px * perPx, e = Math.max(i + 1, i + perPx), st = Math.max(1, (e - i) / 10); let m = 0;
    for (let j = i; j < e; j += st) m = Math.max(m, pk[j | 0] || 0);
    const v = Math.min(1, (m * envelope(c, px / view.pps) * c.gain) ** 0.7 * 1.04) * amp; if (v > 0.5) q.rect(x, mid - v, 1, v * 2);
  }
  q.fill(); tiles.set(key, { cv, used: frameNo }); return cv;
}
// Clips made from notes show the notes themselves, high ones at the top.
function noteTile(q, k, c, height) {
  const ns = c.part.notes; if (!ns.length) return; const drums = !!instOf(c.part.inst).drums, used = drums ? [...new Set(ns.map(x => x.n))].sort((a, b) => a - b) : null, spb = 60 / c.part.bpm, pad = 3 * U;
  let lo = Infinity, hi = -Infinity; for (const x of ns) { lo = Math.min(lo, x.n); hi = Math.max(hi, x.n); } const rows = drums ? Math.max(3, used.length) : Math.max(12, hi - lo + 1), mid = (lo + hi) / 2, gap = (height - pad * 2) / rows, tall = clamp(gap * (drums ? 0.7 : 0.9), 1.5, 5 * U);
  for (const x of ns) {
    const a = (x.t * spb - c.off) / c.rate, w = Math.max(2, (drums ? 0.12 : x.d * spb / c.rate) * view.pps - 1), px = a * view.pps - k * TILE; if (px > TILE || px + w < 0) continue;
    const row = drums ? rows - 1 - used.indexOf(x.n) - (rows - used.length) / 2 : rows / 2 - 0.5 - (x.n - mid); q.globalAlpha = 0.45 + 0.55 * x.v; q.fillRect(px, pad + (row + 0.5) * gap - tall / 2, drums ? Math.min(w, 5 * U) : w, tall);
  } q.globalAlpha = 1;
}
function dropTiles() { if (tiles.size > 48) for (const [k, t] of tiles) if (t.used !== frameNo) { tiles.delete(k); if (spare.length < 24) spare.push(t.cv); } }
function drawClip(c, tr, y, now, playT) {
  const sel = S.sel.has(c.id), lifted = sel && drag?.mode === 'move', one = sel && S.sel.size === 1;
  const x0 = Math.round(X(c.start) * dpr) / dpr, x1 = x0 + c.dur * view.pps; if (x1 < HEAD - 5 || x0 > W + 5) return;
  const age = calm.matches ? 1 : clamp((now - (born.get(c.id) ?? -1e9)) / 320, 0, 1); if (age < 1) dirty = true; else born.delete(c.id);
  const ease = 1 - (1 - age) ** 3, w = Math.max(3, x1 - x0 - 1), h = LANE - 4, top = y + 2, solid = set.clips === 'solid', color = colorOf(tr), k = tone(color), bar = Math.round((LANE < 50 * U ? 13 : 16) * U), rad = Math.min(4 * U, w / 2);
  const anySolo = S.song.tracks.some(t => t.solo), quiet = c.muted || tr.mute || (anySolo && !tr.solo);
  g.save(); g.globalAlpha = (quiet ? 0.32 : c.ghost ? 0.5 : 1) * ease;
  if (lifted) { const q = calm.matches ? 1 : Math.min(1, (now - drag.lifted) / 110); if (q < 1) dirty = true; g.shadowColor = '#000a'; g.shadowBlur = 16 * q; g.shadowOffsetY = 6 * q; g.translate(0, -2 * q); }
  g.fillStyle = solid ? color : k.body; g.beginPath(); g.roundRect(x0, top, w, h, rad); g.fill(); g.shadowColor = 'transparent'; g.clip();
  const pk = peaksOf(c.buf);
  if (pk) {
    const room = h - bar, color = solid ? C.on : k.wave, perPx = c.rate * PEAK_RATE / view.pps, sig = [c.buf, c.off, c.dur, c.rate, c.gain, c.fadeIn, c.fadeOut, view.pps, room, dpr, color, ''].join();
    for (let n = Math.max(0, Math.floor((HEAD - 4 - x0) / TILE)); x0 + n * TILE < Math.min(x0 + w, W + 4); n++) g.drawImage(tile(sig, n, c, pk, w, room, color, perPx), x0 + n * TILE, top + bar + room * (1 - ease) / 2, TILE, room * ease);
  }
  if (c.fadeIn || c.fadeOut) { g.fillStyle = C.low + '99'; g.strokeStyle = solid ? C.on : k.wave; g.lineWidth = 1; for (const [f, a, b] of [[c.fadeIn, x0, 1], [c.fadeOut, x0 + w, -1]]) if (f) { const e = a + b * f * view.pps; g.beginPath(); g.moveTo(a, top + h); g.lineTo(a, top + bar); g.lineTo(e, top + bar); g.closePath(); g.fill(); g.beginPath(); g.moveTo(a, top + h); g.lineTo(e, top + bar); g.stroke(); } }
  if (!solid) { g.fillStyle = color; g.fillRect(x0, top, w, bar); }
  if (c.ghost && w > 20) { g.strokeStyle = C.on; g.lineWidth = 1.5 * U; const y0 = top + bar / 2, q = 3.2 * U, lx = Math.max(x0 + 9 * U, HEAD + 9 * U); g.beginPath(); g.arc(lx, y0, q, 0.6, 5.6); g.stroke(); }
  else if (w > 26) { g.fillStyle = C.on; g.font = `650 ${11 * U}px Figtree,sans-serif`; g.textBaseline = 'middle'; const lx = Math.max(x0 + (one ? 14 : 6) * U, HEAD + 4); g.save(); g.beginPath(); g.rect(x0, top, w - (one ? 13 : 4) * U, bar); g.clip(); g.fillText(c.name + (c.muted ? ' (off)' : ''), lx, top + bar / 2 + 0.5); g.restore(); }
  g.restore();
  if (sel) {
    const ty = top - (lifted ? 2 : 0); g.lineWidth = 2; g.strokeStyle = C.ink; g.beginPath(); g.roundRect(x0, ty, w, h, rad); g.stroke();
    if (one && !lifted) for (const [hx, r] of [[x0 - 3 * U, [4, 0, 0, 4]], [x0 + w - 6 * U, [0, 4, 4, 0]]]) { g.fillStyle = C.ink; g.beginPath(); g.roundRect(hx, ty, 9 * U, h, r); g.fill(); g.fillStyle = C.bg; g.fillRect(hx + 4 * U, ty + h / 2 - 7 * U, 1.5, 14 * U); }
  } else if (!solid) { g.globalAlpha = quiet ? 0.3 : 0.8 * ease; g.lineWidth = 1; g.strokeStyle = k.edge; g.beginPath(); g.roundRect(x0 + 0.5, top + 0.5, w - 1, h - 1, rad); g.stroke(); g.globalAlpha = 1; }
}
function draw(now) {
  vx = Math.round(view.x * view.pps * dpr) / dpr / view.pps; frameNo++; const t = engine.playing ? head : engine.now(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.low; g.fillRect(0, 0, W, H);
  const n = S.song.tracks.length;
  for (let i = 0; i < n; i++) { const y = RULER + i * LANE - view.y; g.fillStyle = i % 2 ? C.low : C.bg; g.fillRect(HEAD, y, W, LANE); g.fillStyle = C.ink + '12'; g.fillRect(HEAD, y + LANE - 1, W, 1); }
  const own = snapStep(), step = own * view.pps >= 7 ? own : gridStep(), bar = 240 / S.song.bpm;
  for (let k = Math.max(0, Math.floor(view.x / step)); ; k++) { const x = X(k * step); if (x > W) break; const strong = Math.abs(k * step / bar - Math.round(k * step / bar)) < 1e-6; g.fillStyle = strong ? C.ink + '1f' : C.ink + '0d'; g.fillRect(Math.round(x), RULER, 1, H); }
  S.song.tracks.forEach((tr, i) => { const y = RULER + i * LANE - view.y; if (y > H || y + LANE < RULER) return; for (const c of tr.loop ? laid(S.song, tr.id) : S.song.clips) if (c.track === tr.id && !S.sel.has(c.id)) drawClip(c, tr, y, now, t); });
  if (engine.rec) drawRec(t);
  if (S.sel.size) { const row = new Map(S.song.tracks.map((t, i) => [t.id, i])); for (const c of S.song.clips) if (S.sel.has(c.id)) { const i = row.get(c.track), y = RULER + (drag?.mode === 'move' ? drag.lanes.get(c.id) ?? i : i) * LANE - view.y; if (y < H && y + LANE > RULER) drawClip(c, S.song.tracks[i], y, now, t); } }
  if (drag?.mode === 'box') { const x0 = X(drag.t0), y0 = drag.top - view.y, a = Math.max(HEAD, Math.min(x0, drag.x)), w = Math.max(x0, drag.x) - a, b = Math.min(y0, drag.y), h = Math.abs(y0 - drag.y); g.fillStyle = C.hi + '26'; g.fillRect(a, b, w, h); g.strokeStyle = C.hi; g.lineWidth = 1; g.strokeRect(a + 0.5, b + 0.5, w, h); }
  if (drag?.mode === 'move') { const y = RULER + n * LANE - view.y; g.strokeStyle = drag.fresh ? C.hi : C.ink + '40'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.beginPath(); g.roundRect(HEAD + 4, y + 4, W - HEAD - 8, 36 * U, 4); g.stroke(); g.setLineDash([]); if (!drag.fresh) { g.fillStyle = C.dim; g.font = `600 ${12 * U}px Figtree,sans-serif`; g.textBaseline = 'middle'; g.fillText('Drop here for a new track', HEAD + 14 * U, y + 4 + 18 * U); } }
  if (snapLine !== null) { g.fillStyle = C.hi; g.fillRect(X(snapLine) - 1, RULER, 2, H); }
  // Ruler
  g.fillStyle = C.up; g.fillRect(0, 0, W, RULER); g.font = `600 ${11 * U}px Figtree,sans-serif`; g.textBaseline = 'middle';
  const bars = set.ruler === 'bars', room = (bars ? 34 : 50) * U; let lab = 1; for (const q of bars ? [1, 2, 4, 8, 16, 32, 64, 128] : [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) { lab = bars ? q * bar : q; if (lab * view.pps > room) break; }
  const tick = lab / (bars ? 4 : 5); if (tick * view.pps > 5) { g.fillStyle = C.ink + '30'; for (let k = Math.max(0, Math.floor(view.x / tick)); ; k++) { const x = X(k * tick); if (x > W) break; g.fillRect(Math.round(x), RULER - 4 * U, 1, 4 * U); } }
  for (let k = Math.max(0, Math.floor(view.x / lab)); ; k++) { const x = X(k * lab); if (x > W) break; g.fillStyle = C.ink + '55'; g.fillRect(Math.round(x), RULER * 0.4, 1, RULER); g.fillStyle = C.dim; const v = k * lab; g.fillText(bars ? Math.round(v / bar) + 1 : `${v / 60 | 0}:${String(v % 60 | 0).padStart(2, '0')}${lab < 1 && v % 1 ? '.5' : ''}`, x + 4 * U, RULER * 0.46); }
  // The part that repeats
  if (engine.loop) { const l = engine.loop, a = X(l.a), b = X(l.b), h = RULER * 0.3; g.fillStyle = C.hi + '1c'; g.fillRect(a, RULER, b - a, H); g.fillStyle = C.hi; g.beginPath(); g.roundRect(a, 0, b - a, h, 2 * U); g.fill(); for (const [q, d] of [[a, 1], [b, -1]]) { g.beginPath(); g.moveTo(q, 0); g.lineTo(q + d * 9 * U, 0); g.lineTo(q, RULER * 0.8); g.fill(); g.fillRect(q - 0.5, 0, 1, H); } }
  // Playhead
  const x = HEAD + (t - view.x) * view.pps; if (x >= HEAD - 1) { g.fillStyle = C.ink; if (engine.playing && !calm.matches) { const q = g.createLinearGradient(x - 46, 0, x, 0); q.addColorStop(0, C.ink + '00'); q.addColorStop(1, C.ink + Math.round((0.05 + Math.min(1, level) * 0.18) * 255).toString(16).padStart(2, '0')); g.fillStyle = q; g.fillRect(x - 46, RULER, 46, H); g.fillStyle = C.ink; } g.fillRect(x - 0.75, RULER * 0.5, 1.5, H); g.beginPath(); g.moveTo(x - 6 * U, RULER * 0.38); g.lineTo(x + 6 * U, RULER * 0.38); g.lineTo(x + 6 * U, RULER * 0.7); g.lineTo(x, RULER); g.lineTo(x - 6 * U, RULER * 0.7); g.fill(); }
  g.fillStyle = C.up; g.fillRect(0, 0, HEAD, RULER); g.fillStyle = C.low; g.fillRect(0, RULER, HEAD, H); dropTiles();
}
function drawRec(t) {
  const r = engine.rec, i = S.song.tracks.findIndex(x => x.id === r.track); if (i < 0) return; const y = RULER + i * LANE - view.y + 2, x0 = X(r.at), w = Math.max(4, X(t) - x0), h = LANE - 4;
  g.save(); g.fillStyle = C.accent; g.beginPath(); g.roundRect(x0, y, w, h, Math.min(4, w / 2)); g.fill(); g.clip(); g.fillStyle = C.onA;
  for (let x = Math.max(0, Math.floor((HEAD - x0) / 2) * 2); x < w; x += 2) { const v = Math.max(1, Math.min(1, (r.peaks[x / view.pps / r.chunkSecs | 0] || 0) * 1.3) * h * 0.42); g.fillRect(x0 + x, y + h / 2 - v, 1, v * 2); } g.restore();
}
let headMove = () => {};
export function frame(now) {
  level += ((engine.playing ? engine.level() : 0) - level) * 0.35;
  const dt = Math.min(0.1, Math.max(0, now - lastFrame) / 1000); lastFrame = now;
  if (engine.playing) {
    // The sound clock moves in uneven steps on phones, so the drawn playhead runs on screen time and is only nudged towards it.
    const real = engine.now(), waiting = engine.ctx.currentTime < engine.base; head += dt; const off = real - head; head = waiting || Math.abs(off) > 0.12 ? real : head + off * Math.min(1, dt * 3);
    const room = W - HEAD, at = (head - view.x) * view.pps;
    if (!view.follow && !pointers.size && Math.abs(vel) <= 0.3 && at >= 0 && at <= room * 0.62) view.follow = true; // scrolled away earlier, and the playhead is back in view
    if (view.follow && (set.follow || engine.rec) && !pointers.size) { // never while a finger is on the timeline
      const want = head - room * 0.62 / view.pps, gap = (want - view.x) * view.pps;
      if (gap > 0) { vel = 0; if (gap < view.pps * dt + 1.5 || calm.matches) view.x = want; else view.x += dt + (want - view.x) * (1 - Math.exp(-dt / 0.12)); bound(); } else if (at < 0 && Math.abs(vel) <= 0.3) { view.x = head - 30 / view.pps; bound(); }
    }
    dirty = true;
  } else head = engine.now();
  if (drag?.mode === 'move' || drag?.mode === 'box') { const e = drag.y > H - 24 ? 1 : drag.y < RULER + 14 ? -1 : 0, was = view.y; if (e) { view.y += e * 5; bound(); if (view.y !== was) { apply(); dirty = true; } } } // near an edge, keep going
  if (['move', 'left', 'right', 'box'].includes(drag?.mode)) { const e = drag.x > W - 34 ? 1 : drag.x < HEAD + 20 && view.x > 0 ? -1 : 0; if (e) { view.x = Math.max(minX(), view.x + e * 5 / view.pps); apply(); dirty = true; } }
  else if (!drag && Math.abs(vel) > 0.3) { const k = dt * 60; view.x -= vel * k / view.pps; vel *= 0.94 ** k; bound(); dirty = true; }
  if (dirty) { dirty = false; draw(now); headMove(view.y); }
}
export function initTimeline(canvas, onHeadMove, onMenu) {
  cv = canvas; g = cv.getContext('2d'); headMove = onHeadMove;
  const size = () => { const first = !W; W = cv.clientWidth; H = cv.clientHeight; measure(); dpr = Math.min(3, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; if (first) fit(); bound(); dirty = true; draw(performance.now()); };
  const sizer = new ResizeObserver(size); sizer.observe(cv); size();
  cv.addEventListener('pointerdown', down); cv.addEventListener('mousedown', e => e.button === 1 && e.preventDefault()); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  // Take touches fully, so the browser never starts its own fling, magnifier or text menu here.
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType && e.pointerType !== 'mouse' || drag || engine.rec) return; const r = cv.getBoundingClientRect(), h = hit(e.clientX - r.left, e.clientY - r.top, true); if (h.clip && !S.sel.has(h.clip.id)) S.selected = h.clip.id; if (h.kind === 'clip' || h.kind === 'void' || h.kind === 'left' || h.kind === 'right') { emit('select'); onMenu(h.kind, e.clientX, e.clientY); } });
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !drag) { const r = cv.getBoundingClientRect(), k = hit(e.clientX - r.left, e.clientY - r.top).kind; cv.style.cursor = { left: 'ew-resize', right: 'ew-resize', clip: 'grab', ruler: 'pointer', loopA: 'ew-resize', loopB: 'ew-resize' }[k] || 'default'; } });
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomTo(view.pps * Math.exp(-e.deltaY * 0.01), e.clientX - r.left); else { if (e.shiftKey) view.x += e.deltaY / view.pps; else { view.x += e.deltaX / view.pps; view.y += e.deltaY; } view.follow = false; bound(); redraw(); } }, { passive: false });
  for (const n of ['change', 'seek', 'transport', 'select']) on(n, () => { if (n === 'change') { if (!drag) measure(); bound(); } redraw(); });
  on('loop', redraw); on('turn', () => { head = engine.now(); if (engine.playing && !pointers.size) view.follow = true; });
  on('seek', () => { head = engine.now(); if (engine.playing) view.follow = true; }); on('ended', () => { if (view.follow && set.follow) reveal(0); });
  watch(() => { measure(); bound(); redraw(); }); // a setting changed
  document.fonts?.ready.then(redraw);
}
