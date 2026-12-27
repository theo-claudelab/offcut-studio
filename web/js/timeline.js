// The timeline: one canvas for speed, with touch, mouse, pen and keyboard control.
import { S, engine, peaksOf, PEAK_RATE, clipById, trackById, songEnd, clamp, snapshot, pushUndo, makeTrack, emit, on, buffers, envelope, colorOf } from './core.js';
import { C } from './theme.js';
export const RULER = 30, LANE = 80, HEAD = 84;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const born = new Map(); // clip id -> time it appeared, for the grow-in
export const view = { pps: 40, x: 0, y: 0, snap: true, follow: true };
let cv, g, W = 0, H = 0, dpr = 1, drag = null, dirty = true, snapLine = null, vel = 0, level = 0;
const pointers = new Map();
export const redraw = () => { dirty = true; };
const X = t => HEAD + (t - view.x) * view.pps, T = x => (x - HEAD) / view.pps + view.x;
const minX = () => -10 / view.pps;
const bound = () => {
  view.x = clamp(view.x, minX(), Math.max(minX(), Math.max(songEnd(), engine.rec ? engine.now() : 0) + 8 - (W - HEAD) / view.pps * 0.5));
  view.y = clamp(view.y, 0, Math.max(0, S.song.tracks.length * LANE + 60 - (H - RULER)));
};
export function fit() {
  const end = Math.max(songEnd(), 4); view.pps = clamp((W - HEAD - 28) / end, 2, 400); view.x = minX(); view.y = 0; redraw();
}
export function zoomTo(pps, cx = W / 2) { const t = T(cx); view.pps = clamp(pps, 2, 600); view.x = t - (cx - HEAD) / view.pps; bound(); redraw(); }
export function reveal(t) { if (X(t) < HEAD || X(t) > W - 20) { view.x = t - 30 / view.pps; bound(); } redraw(); }
export function pop(ids) { ids.forEach((id, i) => born.set(id, performance.now() + i * 70)); redraw(); }
export function showTrack(id) { const i = S.song.tracks.findIndex(t => t.id === id); if (i < 0) return; const y = i * LANE; if (y < view.y) view.y = y; if (y + LANE > view.y + H - RULER) view.y = y + LANE - (H - RULER); bound(); redraw(); }

function gridStep() { const spb = 60 / S.song.bpm; for (const m of [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128]) if (spb * m * view.pps >= 13) return spb * m; return spb * 256; }
export function snapTime(t, skip, edges = [0]) { // edges: offsets of the moving clip that may stick
  snapLine = null; if (!view.snap) return Math.max(0, t);
  const step = gridStep(), reach = 11 / view.pps; let best = null;
  const tryAt = (at, e, pull) => { const d = Math.abs(t + e - at) / pull; if (d < reach && (!best || d < best.d)) best = { d, t: at - e, at }; };
  for (const e of edges) {
    tryAt(Math.round((t + e) / step) * step, e, 1); tryAt(engine.now(), e, 1.4);
    for (const c of S.song.clips) if (c.id !== skip) { tryAt(c.start, e, 1.4); tryAt(c.start + c.dur, e, 1.4); }
  }
  if (best && best.t >= -1e-6) { snapLine = best.at; return Math.max(0, best.t); }
  return Math.max(0, t);
}

function hit(x, y) {
  if (y < RULER) return { kind: 'ruler' };
  const lane = Math.floor((y - RULER + view.y) / LANE), tr = S.song.tracks[lane]; if (!tr) return { kind: 'void' };
  const sel = clipById(S.selected);
  if (sel && sel.track === tr.id) {
    const a = X(sel.start), b = X(sel.start + sel.dur), inside = Math.min(18, (b - a) / 4);
    if (x > a - 22 && x < a + inside) return { kind: 'left', clip: sel }; if (x > b - inside && x < b + 22) return { kind: 'right', clip: sel };
  }
  const t = T(x), all = S.song.clips.filter(c => c.track === tr.id && t >= c.start && t <= c.start + c.dur);
  const c = all.find(c => c.id === S.selected) || all.at(-1);
  return c ? { kind: 'clip', clip: c } : { kind: 'void' };
}
function grabClip(d) {
  d.mode = 'move'; d.before = snapshot(); const c = d.clip; S.selected = c.id; d.start0 = c.start; d.t0 = T(d.x0); d.lifted = performance.now();
  navigator.vibrate?.(12); emit('select'); redraw();
}
function down(e) {
  if (engine.rec) return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  try { cv.setPointerCapture(e.pointerId); } catch {} pointers.set(e.pointerId, { x, y }); vel = 0;
  if (pointers.size === 2) {
    if (drag) { clearTimeout(drag.hold); if (drag.before) finish(); }
    const [a, b] = [...pointers.values()]; drag = { mode: 'pinch', d0: Math.max(30, Math.abs(a.x - b.x)), pps0: view.pps, t0: T((a.x + b.x) / 2) }; return;
  }
  if (pointers.size > 1 || e.button > 0) return;
  const h = hit(x, y), d = drag = { ...h, x0: x, y0: y, x, y, vx: view.x, vy: view.y, mode: 'wait' };
  if (h.kind === 'ruler') { d.mode = 'scrub'; scrub(x); }
  else if (h.kind === 'left' || h.kind === 'right') { d.mode = h.kind; d.before = snapshot(); d.c0 = { ...h.clip }; }
  else if (h.kind === 'clip') { if (e.pointerType === 'mouse' || h.clip.id === S.selected) d.eager = true; else d.hold = setTimeout(() => d.mode === 'wait' && grabClip(d), 240); }
}
function scrub(x) { const t = Math.max(0, T(clamp(x, HEAD, W))); engine.seek(view.snap ? snapTime(t) : t); snapLine = null; redraw(); }
function move(e) {
  const p = pointers.get(e.pointerId); if (!p || !drag) return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = drag; const dx = x - p.x; p.x = x; p.y = y;
  if (d.mode === 'pinch') { const [a, b] = [...pointers.values()]; if (!b) return; const mid = (a.x + b.x) / 2; view.pps = clamp(d.pps0 * Math.abs(a.x - b.x) / d.d0, 2, 600); view.x = d.t0 - (mid - HEAD) / view.pps; bound(); return redraw(); }
  d.x = x; d.y = y;
  if (d.mode === 'wait' && Math.hypot(x - d.x0, y - d.y0) > 7) { clearTimeout(d.hold); if (d.eager) grabClip(d); else d.mode = 'pan'; }
  if (d.mode === 'pan') { view.x = d.vx - (x - d.x0) / view.pps; view.y = d.vy - (y - d.y0); vel = vel * 0.6 + dx * 0.4; if (engine.playing) view.follow = false; bound(); redraw(); }
  if (d.mode === 'scrub') scrub(x);
  apply();
}
function apply() {
  const d = drag; if (!d) return; const c = d.clip && clipById(d.clip.id); if (!c) return;
  if (d.mode === 'move') {
    c.start = snapTime(d.start0 + T(d.x) - d.t0, c.id, [0, c.dur]);
    const lane = Math.max(0, Math.floor((d.y - RULER + view.y) / LANE)), t = S.song.tracks[lane];
    d.fresh = !t; if (t) c.track = t.id; redraw();
  } else if (d.mode === 'left') {
    const o = d.c0, end = o.start + o.dur, t = snapTime(T(d.x) - (T(d.x0) - o.start), c.id);
    const s = clamp(t, Math.max(0, o.start - o.off / o.rate), end - 0.05); c.start = s; c.off = Math.max(0, o.off + (s - o.start) * o.rate); c.dur = end - s; fades(c); redraw();
  } else if (d.mode === 'right') {
    const o = d.c0, t = snapTime(T(d.x) - (T(d.x0) - o.start - o.dur), c.id); c.dur = clamp(t - o.start, 0.05, (buffers.get(o.buf).duration - o.off) / o.rate); fades(c); redraw();
  }
}
export function fades(c) { c.fadeIn = Math.min(c.fadeIn, c.dur / 2); c.fadeOut = Math.min(c.fadeOut, c.dur / 2); }
function finish() {
  const d = drag; if (d.mode === 'move' && d.fresh) { const t = makeTrack(d.clip.name); S.song.tracks.push(t); clipById(d.clip.id).track = t.id; }
  snapLine = null; pushUndo(d.before); d.before = null; emit('select');
}
function up(e) {
  if (!pointers.delete(e.pointerId) || !drag) return; const d = drag; clearTimeout(d.hold);
  if (d.mode === 'pinch') { drag = null; pointers.clear(); return; }
  if (d.before) finish();
  else if (d.mode === 'wait' && e.type !== 'pointercancel') {
    if (d.kind === 'clip') { S.selected = S.selected === d.clip.id ? null : d.clip.id; navigator.vibrate?.(6); if (!d.eager || !S.selected) {} emit('select'); }
    else { if (S.selected) { S.selected = null; emit('select'); } else scrub(d.x); }
  }
  if (d.mode !== 'pan') vel = 0;
  drag = null; redraw();
}

function drawClip(c, tr, y, now, playT) {
  const lifted = drag?.mode === 'move' && drag.clip.id === c.id, sel = S.selected === c.id;
  const x0 = X(c.start), x1 = X(c.start + c.dur); if (x1 < HEAD - 5 || x0 > W + 5) return;
  const age = calm.matches ? 1 : clamp((now - (born.get(c.id) ?? -1e9)) / 520, 0, 1); if (age < 1) dirty = true; else born.delete(c.id);
  const ease = 1 - (1 - age) ** 3 * Math.cos(age * 7), w = Math.max(3, x1 - x0 - 1), h = LANE - 8, top = y + 4;
  const anySolo = S.song.tracks.some(t => t.solo), quiet = c.muted || tr.mute || (anySolo && !tr.solo);
  g.save(); g.globalAlpha = (quiet ? 0.32 : 1) * Math.min(1, age * 3);
  if (lifted) { const k = calm.matches ? 1 : Math.min(1, (now - drag.lifted) / 130); if (k < 1) dirty = true; g.shadowColor = '#000a'; g.shadowBlur = 22 * k; g.shadowOffsetY = 9 * k; g.translate(0, -4 * k); }
  g.fillStyle = colorOf(tr); g.beginPath(); g.roundRect(x0, top, w, h, Math.min(13, w / 2)); g.fill(); g.shadowColor = 'transparent'; g.clip();
  const pk = peaksOf(c.buf);
  if (pk) {
    const mid = top + 20 + (h - 22) / 2, amp = (h - 26) / 2, bar = 3, from = Math.max(x0, HEAD - 4), to = Math.min(x0 + w, W + 4);
    const perPx = c.rate * PEAK_RATE / view.pps, px = X(playT);
    g.fillStyle = C.on; g.beginPath();
    for (let x = x0 + Math.floor((from - x0) / bar) * bar; x < to; x += bar) {
      const i = c.off * PEAK_RATE + (x - x0) * perPx; let m = 0; const e = Math.max(i + 1, i + bar * perPx), st = Math.max(1, (e - i) / 12);
      for (let j = i; j < e; j += st) m = Math.max(m, pk[j | 0] || 0);
      m *= envelope(c, (x - x0) / view.pps) * c.gain * ease;
      if (engine.playing && !quiet && !calm.matches) { const d = (x - px) / 26; m *= 1 + 0.7 * level * Math.exp(-d * d); }
      const v = Math.max(1, Math.min(1, m ** 0.62 * 1.08) * amp); g.rect(x, mid - v, 2, v * 2);
    }
    g.fill();
  }
  if (c.fadeIn || c.fadeOut) { g.fillStyle = C.on + '40'; g.beginPath(); if (c.fadeIn) { const f = c.fadeIn * view.pps; g.moveTo(x0, top); g.lineTo(x0 + f, top); g.lineTo(x0, top + h); } if (c.fadeOut) { const f = c.fadeOut * view.pps; g.moveTo(x0 + w, top); g.lineTo(x0 + w - f, top); g.lineTo(x0 + w, top + h); } g.fill(); }
  if (w > 34) { g.fillStyle = C.on; g.font = '700 13px Figtree,sans-serif'; g.textBaseline = 'alphabetic'; const lx = Math.max(x0 + (sel ? 21 : 9), HEAD + 6); g.save(); g.beginPath(); g.rect(x0, top, w - (sel ? 18 : 6), 24); g.clip(); g.fillText(c.name + (c.muted ? ' (off)' : ''), lx, top + 16); g.restore(); }
  g.restore();
  if (sel) {
    const ty = top - (lifted ? 4 : 0); g.lineWidth = 3; g.strokeStyle = C.ink; g.beginPath(); g.roundRect(x0, ty, w, h, Math.min(13, w / 2)); g.stroke();
    if (!lifted) for (const [hx, r] of [[x0 - 5, [10, 3, 3, 10]], [x0 + w - 9, [3, 10, 10, 3]]]) { g.fillStyle = C.ink; g.beginPath(); g.roundRect(hx, ty + 14, 14, h - 28, r); g.fill(); g.fillStyle = C.bg; g.fillRect(hx + 6, ty + h / 2 - 8, 2, 16); }
  }
}
function draw(now) {
  const t = engine.now(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.low; g.fillRect(0, 0, W, H);
  const n = S.song.tracks.length;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? C.low : C.bg; g.fillRect(HEAD, RULER + i * LANE - view.y, W, LANE); }
  const step = gridStep(), bar = 240 / S.song.bpm;
  for (let k = Math.max(0, Math.floor(view.x / step)); ; k++) { const x = X(k * step); if (x > W) break; const strong = Math.abs(k * step / bar - Math.round(k * step / bar)) < 1e-6; g.fillStyle = strong ? C.ink + '1f' : C.ink + '0d'; g.fillRect(Math.round(x), RULER, 1, H); }
  S.song.tracks.forEach((tr, i) => { const y = RULER + i * LANE - view.y; if (y > H || y + LANE < RULER) return; for (const c of S.song.clips) if (c.track === tr.id && c.id !== S.selected) drawClip(c, tr, y, now, t); });
  if (engine.rec) drawRec(t);
  const s = clipById(S.selected); if (s) { const tr = trackById(s.track); drawClip(s, tr, RULER + (drag?.mode === 'move' && drag.fresh ? n : S.song.tracks.indexOf(tr)) * LANE - view.y, now, t); }
  if (drag?.mode === 'move') { const y = RULER + n * LANE - view.y; g.strokeStyle = drag.fresh ? C.hi : C.ink + '40'; g.setLineDash([6, 6]); g.lineWidth = 2; g.beginPath(); g.roundRect(HEAD + 6, y + 6, W - HEAD - 12, 44, 12); g.stroke(); g.setLineDash([]); if (!drag.fresh) { g.fillStyle = C.dim; g.font = '600 14px Figtree,sans-serif'; g.fillText('Drop here for a new track', HEAD + 22, y + 33); } }
  if (snapLine !== null) { g.fillStyle = C.hi; g.fillRect(X(snapLine) - 1, RULER, 2, H); }
  // Ruler
  g.fillStyle = C.up; g.fillRect(0, 0, W, RULER); g.font = '600 13px Figtree,sans-serif'; g.textBaseline = 'middle';
  let lab = 1; for (const s of [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) { lab = s; if (s * view.pps > 58) break; }
  for (let k = Math.max(0, Math.floor(view.x / lab)); ; k++) { const x = X(k * lab); if (x > W) break; g.fillStyle = C.ink + '40'; g.fillRect(x, 20, 1, 10); g.fillStyle = C.dim; const v = k * lab; g.fillText(`${v / 60 | 0}:${String(v % 60 | 0).padStart(2, '0')}${lab < 1 && v % 1 ? '.5' : ''}`, x + 5, 14); }
  // Playhead
  const x = X(t); if (x >= HEAD - 1) { g.fillStyle = C.ink; if (engine.playing && !calm.matches) { const q = g.createLinearGradient(x - 46, 0, x, 0); q.addColorStop(0, C.ink + '00'); q.addColorStop(1, C.ink + Math.round((0.05 + Math.min(1, level) * 0.18) * 255).toString(16).padStart(2, '0')); g.fillStyle = q; g.fillRect(x - 46, RULER, 46, H); g.fillStyle = C.ink; } g.fillRect(x - 1, 14, 2, H); g.beginPath(); g.roundRect(x - 8, 5, 16, 16, [5, 5, 8, 8]); g.fill(); }
  g.fillStyle = C.up; g.fillRect(0, 0, HEAD - 6, RULER); g.fillStyle = C.low; g.fillRect(0, RULER, HEAD - 6, H);
}
function drawRec(t) {
  const r = engine.rec, i = S.song.tracks.findIndex(x => x.id === r.track); if (i < 0) return; const y = RULER + i * LANE - view.y + 4, x0 = X(r.at), w = Math.max(4, X(t) - x0), h = LANE - 8;
  g.save(); g.fillStyle = C.accent; g.beginPath(); g.roundRect(x0, y, w, h, Math.min(13, w / 2)); g.fill(); g.clip(); g.fillStyle = C.on;
  for (let x = Math.max(0, Math.floor((HEAD - x0) / 3) * 3); x < w; x += 3) { const v = Math.max(1, Math.min(1, (r.peaks[x / view.pps / r.chunkSecs | 0] || 0) * 1.3) * h * 0.42); g.fillRect(x0 + x, y + h / 2 - v, 2, v * 2); } g.restore();
}
let headMove = () => {};
export function frame(now) {
  level += ((engine.playing ? engine.level() : 0) - level) * 0.35;
  if (engine.playing) {
    const x = X(engine.now()), wide = W - HEAD; if (view.follow && drag?.mode !== 'move' && x > HEAD + wide * 0.62) { view.x += (x - HEAD - wide * 0.62) / view.pps * (calm.matches ? 1 : 0.18); bound(); } dirty = true;
  }
  if (drag?.mode === 'move' || drag?.mode === 'left' || drag?.mode === 'right') { const e = drag.x > W - 34 ? 1 : drag.x < HEAD + 20 && view.x > 0 ? -1 : 0; if (e) { view.x = Math.max(minX(), view.x + e * 5 / view.pps); apply(); dirty = true; } }
  else if (!drag && Math.abs(vel) > 0.3) { view.x -= vel / view.pps; vel *= 0.94; bound(); dirty = true; }
  if (dirty) { dirty = false; draw(now); headMove(view.y); }
}
export function initTimeline(canvas, onHeadMove) {
  cv = canvas; g = cv.getContext('2d'); headMove = onHeadMove;
  const size = () => { const first = !W; W = cv.clientWidth; H = cv.clientHeight; dpr = Math.min(3, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; if (first) fit(); bound(); dirty = true; draw(performance.now()); };
  const sizer = new ResizeObserver(size); sizer.observe(cv); size();
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  // Take touches fully, so the browser never starts its own fling, magnifier or text menu here.
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !drag) { const r = cv.getBoundingClientRect(), k = hit(e.clientX - r.left, e.clientY - r.top).kind; cv.style.cursor = { left: 'ew-resize', right: 'ew-resize', clip: 'grab', ruler: 'pointer' }[k] || 'default'; } });
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomTo(view.pps * Math.exp(-e.deltaY * 0.01), e.clientX - r.left); else { if (e.shiftKey) view.x += e.deltaY / view.pps; else { view.x += e.deltaX / view.pps; view.y += e.deltaY; } view.follow = false; bound(); redraw(); } }, { passive: false });
  for (const n of ['change', 'seek', 'transport', 'select']) on(n, () => { if (n === 'change') bound(); redraw(); });
  document.fonts?.ready.then(redraw);
}
