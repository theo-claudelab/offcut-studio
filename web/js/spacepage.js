// The Space page: a map of the room around your head, seen from above. Drag a track to where it should sit.
import { S, engine, edit, snapshot, pushUndo, clamp, colorOf, trackById, songEnd } from './core.js';
import { MOVES, NEAR, whereAt, pose } from './space.js';
import { C } from './theme.js';
import { I } from './icons.js';
import { ui as scale, calm } from './settings.js';
const fit = (x, z) => { const r = Math.hypot(x, z) || 1e-6, q = clamp(r, NEAR, 1) / r; return { x: +(x * q).toFixed(3), z: +(z * q).toFixed(3) }; };
const put = (t, x, z) => { t.space = { h: 0, move: 'still', bars: 4, ...t.space, ...fit(x, z) }; };
const TAU = Math.PI * 2, STEPS = [1, 2, 4, 8, 16, 32, 64], still = p => ({ x: +(Math.sin(p.a) * p.r).toFixed(3), z: +(Math.cos(p.a) * p.r).toFixed(3), h: +p.h.toFixed(2) }), round = k => ({ t: +k.t.toFixed(3), a: +k.a.toFixed(3), r: +k.r.toFixed(3), h: +k.h.toFixed(3) });
const nearest = (a, to) => a + TAU * Math.round((to - a) / TAU); // the same direction, reached the short way
// Timed moves. Each starts where the track is at time t and ends `secs` later; anything planned in between is replaced.
export const GO = [['round', 'Around me'], ['back', 'Other way round'], ['left', 'To the left'], ['right', 'To the right'], ['front', 'To the front'], ['behind', 'Behind me'], ['near', 'Closer'], ['far', 'Further'], ['up', 'Up'], ['down', 'Down'], ['hold', 'Wait here']];
export function plan(sp, points, from, to) { // puts points into a path in place of whatever was between from and to
  const before = (sp.keys || []).filter(k => k.t < from - 0.01), after = (sp.keys || []).filter(k => k.t > to + 0.01), end = points.at(-1); let turns = 0;
  if (after.length) { const old = sp.keys?.length ? pose({ move: 'path', keys: sp.keys }, to).a : after[0].a; turns = TAU * Math.round((end.a - old) / TAU); }
  sp.keys = [...before, ...points, ...after.map(k => ({ ...k, a: k.a + turns }))].map(round); sp.move = 'path';
}
export function move(sp, kind, t, secs) {
  const p = pose(sp, t), q = { ...p, t: t + secs }, turn = { left: -TAU / 4, right: TAU / 4, front: 0, behind: TAU / 2 }[kind];
  if (kind === 'round') q.a += TAU; if (kind === 'back') q.a -= TAU; if (turn !== undefined) q.a = nearest(turn, p.a); if (kind === 'near') q.r = Math.max(NEAR, p.r - 0.3); if (kind === 'far') q.r = Math.min(1, p.r + 0.3); if (kind === 'up') q.h = Math.min(1, p.h + 0.5); if (kind === 'down') q.h = Math.max(-1, p.h - 0.5);
  plan(sp, [{ ...p, t }, q], t, t + secs);
}
export function thin(ks, tol = 0.035) { // fewer points for the same path
  if (ks.length < 3) return ks; const a = ks[0], b = ks.at(-1); let m = 0, at = 0; for (let i = 1; i < ks.length - 1; i++) { const f = (ks[i].t - a.t) / (b.t - a.t || 1), d = Math.hypot((ks[i].a - a.a - (b.a - a.a) * f) * 0.6, ks[i].r - a.r - (b.r - a.r) * f, ks[i].h - a.h - (b.h - a.h) * f); if (d > m) { m = d; at = i; } }
  return m <= tol ? [a, b] : [...thin(ks.slice(0, at + 1), tol).slice(0, -1), ...thin(ks.slice(at), tol)];
}
let over = 8; // bars a timed move takes
const polar = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];
export function stage(tracks) { // like a band in front of you: bass, drums and voices near the middle
  const mid = tracks.filter(t => /bass|808|kick|drum|kit|beat|vocal|voice|lead/i.test(t.name + (t.inst || ''))), side = tracks.filter(t => !mid.includes(t));
  mid.forEach((t, i) => { delete t.space; put(t, ...polar(mid.length > 1 ? (i / (mid.length - 1) - 0.5) * 44 : 0, i % 2 ? 0.72 : 0.5)); }); side.forEach((t, i) => { delete t.space; const k = Math.floor(i / 2); put(t, ...polar((i % 2 ? 1 : -1) * Math.min(100, 48 + k * 24), 0.62 + (k % 2) * 0.2)); });
}
export function openSpace(ui, first) {
  if (!S.song.tracks.length) return ui.toast('Add a sound first, then place it here.');
  let raf = 0, pin = -1, grab = null, sel = trackById(first) ? first : S.song.tracks[0].id, W = 0, H = 0, R = 0, cx = 0, cy = 0, tray = 0, drag = null; const lv = new Map();
  const s = ui.sheet(`<div class="row"><h2>Space</h2><button class="soft" id="sgo"></button></div><div class="chips"><button data-p="stage">Band in front</button><button data-p="round">All around you</button><button data-p="orbit">Slow orbit</button><button data-p="none">Everything normal</button></div>
    <div class="spbox"><canvas id="map" tabindex="0" role="application" aria-label="The room around your head, from above. Arrow keys move the chosen track."></canvas><canvas id="ptime" hidden></canvas><div class="spctl"></div></div>`, { cls: 'page space', onClose: () => { cancelAnimationFrame(raf); ro.disconnect(); clearInterval(iv); } });
  const q = x => s.querySelector(x), pt = q('#ptime'), pg = pt.getContext('2d'), cv = q('#map'), g = cv.getContext('2d'), u = () => scale.u, cur = () => trackById(sel);
  const size = () => { const r = devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); if (!pt.hidden) { pt.width = pt.clientWidth * r; pt.height = pt.clientHeight * r; pg.setTransform(r, 0, 0, r, 0, 0); } tray = 62 * u(); R = Math.max(40, Math.min(W / 2 - 40 * u(), (H - tray) / 2 - 22 * u())); cx = W / 2; cy = (H - tray) / 2; }; const ro = new ResizeObserver(size); ro.observe(cv);
  const spot = (t, now) => { if (t.space) { const w = (drag?.t === t && drag.moved) || !now ? { x: t.space.x, z: t.space.z, y: Math.sin(t.space.h * 1.25) } : whereAt(t.space, engine.now(), S.song.bpm); return { x: cx + w.x * R, y: cy - w.z * R, h: w.y }; } if (drag?.t === t && drag.moved) return { x: drag.x, y: drag.y, h: 0 }; const idle = S.song.tracks.filter(k => !k.space || k === t), i = idle.indexOf(t), gap = Math.min(64 * u(), (W - 20 * u()) / idle.length); return { x: W / 2 + (i - (idle.length - 1) / 2) * gap, y: H - tray * 0.52, h: 0 }; };
  const mode = sp => !sp ? '' : sp.move === 'still' || !sp.move ? 'still' : sp.move === 'path' ? 'path' : 'loop';
  const panel = () => {
    const t = cur(), sp = t.space, m = mode(sp); s.querySelector('.spbox').dataset.m = m; pt.hidden = m !== 'path'; if (!sp?.keys || !sp.keys[pin]) pin = -1;
    q('.spctl').innerHTML = `<label class="field">Track<select class="sel1" id="strack">${S.song.tracks.map(k => `<option value="${k.id}"></option>`).join('')}</select></label>${sp ? '<button class="soft" id="sback">Back to normal</button>' : '<button class="soft" id="splace">Place in front</button>'}
      ${sp ? `<div class="seg" role="group" aria-label="Movement">${[['still', 'Still'], ['loop', 'Repeat'], ['path', 'Timed']].map(([k, n]) => `<button data-mode="${k}" class="${m === k ? 'on' : ''}" aria-pressed="${m === k}">${n}</button>`).join('')}</div>${ui.slider('h', 'Height', -1, 1, 0.02, pose(sp, engine.now()).h, '')}` : ''}
      ${m === 'loop' ? `<div class="grid2"><label>Movement<select class="sel1" id="smove">${MOVES.filter(([v]) => v !== 'still' && v !== 'path').map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label><label>One round takes<select class="sel1" id="sbars">${STEPS.map(n => `<option value="${n}">${n} bar${n > 1 ? 's' : ''}</option>`).join('')}</select></label></div>` : ''}
      ${m === 'path' ? `<div class="chips gos" role="group" aria-label="Add a move">${GO.map(([k, n]) => `<button data-go="${k}">${n}</button>`).join('')}</div><label class="field">Each move takes<select class="sel1" id="sover">${STEPS.map(n => `<option value="${n}">${n} bar${n > 1 ? 's' : ''}</option>`).join('')}</select></label><button class="soft" id="sdel"></button>` : ''}
      <p>${!sp ? 'Drag it onto the map to place it. Use headphones.' : m === 'path' ? 'Tap a move to add it at the playhead. Or press Play and drag the track to record its path.' : 'Further away is quieter and roomier. Use headphones.'}</p>`;
    [...q('#strack').options].forEach((o, i) => { o.textContent = S.song.tracks[i].name; }); q('#strack').value = sel; if (sp) { const r = q('#f-h'); ui.fill(r); say(r); }
    if (m === 'loop') { q('#smove').value = sp.move; q('#sbars').value = STEPS.includes(sp.bars) ? sp.bars : 4; } if (m === 'path') { q('#sover').value = over; pinned(); } size();
  };
  const pinned = () => { const b = q('#sdel'); if (!b) return; b.textContent = pin >= 0 ? 'Remove point' : 'Clear moves'; b.disabled = pin < 0 && cur().space.keys.length < 2; };
  const setPose = (sp, p) => { const t = engine.now(), was = pose(sp, t), k = { t, a: nearest(p.a ?? was.a, was.a), r: clamp(p.r ?? was.r, NEAR, 1), h: p.h ?? was.h }; plan(sp, [k], t, t); };
  const say = r => { const v = +r.value; r.nextElementSibling.textContent = Math.abs(v) < 0.05 ? 'Level' : (v > 0 ? 'Up ' : 'Down ') + Math.round(Math.abs(v) * 100); };
  const go = () => { q('#sgo').innerHTML = engine.playing ? I.pause + 'Pause' : I.play + 'Play'; };
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  cv.onpointerdown = e => { if (drag) return; const [x, y] = pos(e); let best = null, bd = 30 * u(); for (const t of S.song.tracks) { const p = spot(t, true), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = t; } } if (!best) return; cv.setPointerCapture(e.pointerId); sel = best.id; drag = { t: best, id: e.pointerId, x0: x, y0: y, x, y, before: snapshot(), was: best.space?.move === 'path' ? structuredClone(best.space) : null, log: [] }; pin = -1; panel(); };
  cv.onpointermove = e => { const d = drag, [x, y] = pos(e); if (!d) { cv.style.cursor = S.song.tracks.some(t => { const p = spot(t, true); return Math.hypot(p.x - x, p.y - y) < 24 * u(); }) ? 'grab' : 'default'; return; } if (e.pointerId !== d.id || (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 5)) return; d.moved = true; d.x = x; d.y = y;
    if (y > H - tray) delete d.t.space; else { if (d.was && (!d.t.space || d.t.space.move === 'path')) d.t.space = { ...d.was, ...still(pose(d.was, engine.now())), move: 'still' }; put(d.t, (x - cx) / R, (cy - y) / R); note(d); } engine.applyMix(); };
  const note = d => { if (!d.was || !d.t.space || !d.moved) return; const t = engine.now(), last = d.log.at(-1); if (last && t < last.t) return; const p = pose(d.t.space, 0), k = { t, a: nearest(p.a, last ? last.a : pose(d.was, t).a), r: p.r, h: p.h }; if (last && t - last.t < 0.03) d.log[d.log.length - 1] = k; else d.log.push(k); };
  cv.onpointerup = cv.onpointercancel = e => { const d = drag; if (!d || e.pointerId !== d.id) return; note(d); drag = null; if (d.moved) { if (d.was && d.t.space) { const l = d.log, sp = { ...d.was }; if (l.length) { if (l.at(-1).t - l[0].t < 0.15) plan(sp, [l.at(-1)], l.at(-1).t, l.at(-1).t); else plan(sp, thin(l), l[0].t, l.at(-1).t); } d.t.space = sp; } pushUndo(d.before); engine.applyMix(); } panel(); };
  cv.onkeydown = e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!v) return; e.preventDefault(); const had = !!cur().space; edit(() => { const t = cur(), sp = t.space; if (sp?.move === 'path') { const w = still(pose(sp, engine.now())), f = fit(w.x + v[0] * 0.08, w.z + v[1] * 0.08); return setPose(sp, { a: Math.atan2(f.x, f.z), r: Math.hypot(f.x, f.z) }); } const p = sp || { x: 0, z: 0.6 }; put(t, p.x + v[0] * 0.08, p.z + v[1] * 0.08); }); if (!had) panel(); };
  let before = null; s.oninput = e => { if (e.target.id !== 'f-h') return; before ??= snapshot(); { const sp = cur().space, v = +e.target.value; if (sp.move === 'path') setPose(sp, { h: v }); else sp.h = v; } ui.fill(e.target); say(e.target); engine.applyMix(); };
  s.onchange = e => { const v = e.target.value; if (e.target.id === 'f-h' && before) { pushUndo(before); before = null; } if (e.target.id === 'strack') { sel = v; pin = -1; panel(); } if (e.target.id === 'sover') over = +v; if (e.target.id === 'smove') { edit(() => { cur().space.move = v; }); panel(); } if (e.target.id === 'sbars') edit(() => { cur().space.bars = +v; }); };
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'sgo') { ui.toggle(); go(); } else if (b.id === 'sback') { edit(() => { delete cur().space; }); panel(); } else if (b.dataset.mode) { const k = b.dataset.mode; if (k === mode(cur().space)) return; edit(() => { const sp = cur().space, p = pose(sp, engine.now()); if (k === 'path') { if (!sp.keys?.length) sp.keys = [round({ ...p, t: 0 })]; sp.move = 'path'; } else { Object.assign(sp, still(p)); sp.move = k === 'still' ? 'still' : 'circle'; if (k === 'loop' && sp.bars < 8) sp.bars = 8; } }); panel(); }
    else if (b.dataset.go) { const t = engine.now(), secs = over * 240 / S.song.bpm; edit(() => move(cur().space, b.dataset.go, t, secs)); if (!engine.playing) engine.seek(t + secs); pin = -1; panel(); }
    else if (b.id === 'sdel') { edit(() => { const sp = cur().space; if (pin >= 0 && sp.keys.length > 1) sp.keys.splice(pin, 1); else sp.keys = [{ ...sp.keys[0], t: 0 }]; }); pin = -1; panel(); }
    else if (b.id === 'splace') { edit(() => put(cur(), 0, 0.6)); panel(); }
    else if (b.dataset.p) { edit(x => { if (b.dataset.p === 'stage') stage(x.tracks); else x.tracks.forEach((t, i) => { delete t.space; if (b.dataset.p !== 'none') put(t, ...polar(i * 360 / x.tracks.length, 0.7)); if (b.dataset.p === 'orbit') Object.assign(t.space, { move: 'circle', bars: 16 }); }); }); panel(); } };
  const text = (t, x, y, a = 1, w) => { g.globalAlpha = a; g.fillText(t, x, y, w); g.globalAlpha = 1; };
  function draw() {
    raf = requestAnimationFrame(draw); if (!W) return; g.clearRect(0, 0, W, H); g.fillStyle = C.low; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R); glow.addColorStop(0, C.ink + '1a'); glow.addColorStop(1, C.ink + '05'); g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.lineWidth = 1; for (const k of [1, 0.7, 0.42]) { g.strokeStyle = C.ink + (k === 1 ? '40' : '1c'); g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); }
    g.fillStyle = C.dim; g.font = `600 ${11 * u()}px Figtree,sans-serif`; text('Front', cx, cy - R - 11 * u()); text('Behind', cx, cy + R + 11 * u()); { text('Left', cx - R - 18 * u(), cy); text('Right', cx + R + 20 * u(), cy); }
    const k = 13 * u(); g.fillStyle = C.dim; g.beginPath(); g.moveTo(cx - 4 * u(), cy - k + 1); g.lineTo(cx, cy - k - 5 * u()); g.lineTo(cx + 4 * u(), cy - k + 1); g.fill(); g.beginPath(); g.arc(cx, cy, k, 0, 7); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2.5 * u(); g.beginPath(); g.arc(cx, cy, k + 2 * u(), Math.PI, 0); g.stroke(); g.fillStyle = C.ink; for (const d of [-1, 1]) { g.beginPath(); g.roundRect(cx + d * (k + 2 * u()) - 3 * u(), cy - 6 * u(), 6 * u(), 13 * u(), 3 * u()); g.fill(); }
    g.fillStyle = C.up; g.fillRect(0, H - tray, W, tray); const c = cur(); if (!c) return ui.close();
    if (c.space?.move === 'path' && c.space.keys?.length && !drag?.moved) { // the whole journey, with a dot at every stop
      const ks = c.space.keys, a = ks[0].t, b = ks.at(-1).t, n = Math.min(900, Math.ceil(ks.reduce((m, k, i) => m + (i ? Math.abs(k.a - ks[i - 1].a) * 14 + 6 : 0), 0))); g.strokeStyle = colorOf(c); g.globalAlpha = 0.6; g.lineWidth = 1.5; g.setLineDash([3, 5]); g.beginPath(); for (let i = 0; i <= n; i++) { const w = whereAt(c.space, a + (b - a) * i / (n || 1), S.song.bpm); g[i ? 'lineTo' : 'moveTo'](cx + w.x * R, cy - w.z * R); } g.stroke(); g.setLineDash([]); g.fillStyle = colorOf(c);
      ks.forEach((k, i) => { const w = whereAt(c.space, k.t, S.song.bpm); g.globalAlpha = i === pin ? 1 : 0.7; g.beginPath(); g.arc(cx + w.x * R, cy - w.z * R, (i === pin ? 5 : 3) * u(), 0, 7); g.fill(); }); g.globalAlpha = 1;
    } else if (c.space && c.space.move !== 'still' && c.space.move !== 'path') { g.strokeStyle = colorOf(c); g.globalAlpha = 0.6; g.setLineDash([3, 5]); g.lineWidth = 1.5; g.beginPath(); const T = c.space.bars * 240 / S.song.bpm, n = c.space.move === 'drift' ? 300 : 90;  for (let i = 0; i <= n; i++) { const w = whereAt(c.space, i * T / 90, S.song.bpm); g[i ? 'lineTo' : 'moveTo'](cx + w.x * R, cy - w.z * R); } g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    strip(); if (S.song.tracks.every(t => t.space)) { g.fillStyle = C.dim; text('Drag a track here for normal left and right', cx, H - tray / 2, 1, W - 16); }
    for (const t of [...S.song.tracks].sort((a, b) => (a.id === sel) - (b.id === sel))) {
      const p = spot(t, true), l = engine.playing ? engine.level(t.id) : 0, v = Math.max(l, (lv.get(t.id) || 0) * 0.88), rad = (13 + p.h * 3) * u(); lv.set(t.id, v); if (v > 0.02 && !calm.matches) { g.fillStyle = colorOf(t); g.globalAlpha = 0.25; g.beginPath(); g.arc(p.x, p.y, rad + Math.min(1, v * 1.4) * 16 * u(), 0, 7); g.fill(); g.globalAlpha = 1; }
      g.fillStyle = colorOf(t); g.beginPath(); g.arc(p.x, p.y, rad, 0, 7); g.fill(); if (t.id === sel) { g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, rad + 3 * u(), 0, 7); g.stroke(); }
      if (Math.abs(p.h) > 0.12) { const d = p.h > 0 ? -1 : 1, m = 4.5 * u(); g.strokeStyle = C.on; g.lineWidth = 2 * u(); g.beginPath(); g.moveTo(p.x - m, p.y - d * m / 2); g.lineTo(p.x, p.y + d * m / 2); g.lineTo(p.x + m, p.y - d * m / 2); g.stroke(); }
      g.fillStyle = C.ink; g.font = `650 ${10.5 * u()}px Figtree,sans-serif`; text(t.name.length > 11 ? t.name.slice(0, 10) + '…' : t.name, clamp(p.x, 24 * u(), W - 24 * u()), p.y + rad + 9 * u());
    }
  }
  // The strip under the map: the song from start to end, with the chosen track's stops.
  const long = () => Math.max(songEnd(), cur()?.space?.keys?.at(-1)?.t || 0, 240 / S.song.bpm) , PX = () => 12 * u(), tx = t => PX() + t / long() * (pt.clientWidth - 2 * PX()), xt = x => clamp((x - PX()) / (pt.clientWidth - 2 * PX()), 0, 1) * long(), px = e => (e.clientX - pt.getBoundingClientRect().left);
  function strip() {
    const w = pt.clientWidth, h = pt.clientHeight, c = cur(); if (!w || !c?.space?.keys) return; pg.clearRect(0, 0, w, h); pg.fillStyle = C.low; pg.fillRect(0, 0, w, h); const bar = 240 / S.song.bpm, every = [1, 2, 4, 8, 16, 32, 64].find(n => tx(n * bar) - tx(0) > 34 * u()) || 128; pg.font = `600 ${9.5 * u()}px Figtree,sans-serif`; pg.textBaseline = 'top';
    for (let b = 0; b * bar <= long(); b += every) { pg.fillStyle = C.ink + '26'; pg.fillRect(tx(b * bar), 0, 1, h); pg.fillStyle = C.dim; pg.fillText(b + 1, tx(b * bar) + 3 * u(), 3 * u()); }
    const y = h * 0.64, ks = c.space.keys; pg.strokeStyle = colorOf(c); pg.lineWidth = 2; pg.globalAlpha = 0.55; pg.beginPath(); pg.moveTo(tx(ks[0].t), y); pg.lineTo(tx(ks.at(-1).t), y); pg.stroke(); pg.globalAlpha = 1; pg.fillStyle = colorOf(c); ks.forEach((k, i) => { pg.beginPath(); pg.arc(tx(k.t), y, (i === pin ? 7 : ks.length > 40 ? 3 : 5) * u(), 0, 7); pg.fill(); if (i === pin) { pg.strokeStyle = C.ink; pg.stroke(); } });
    pg.fillStyle = C.ink; pg.fillRect(tx(Math.min(engine.now(), long())) - 1, 0, 2, h);
  }
  pt.onpointerdown = e => { const x = px(e), ks = cur().space.keys; let best = -1, d = 14 * u(); ks.forEach((k, i) => { const v = Math.abs(tx(k.t) - x); if (v < d) { d = v; best = i; } }); pt.setPointerCapture(e.pointerId); pin = best; pinned(); if (best < 0) engine.seek(xt(x)); else engine.playing || engine.seek(ks[best].t); grab = { i: best, x, before: snapshot(), id: e.pointerId }; };
  pt.onpointermove = e => { if (!grab || e.pointerId !== grab.id) return; const x = px(e); if (grab.i < 0) return engine.playing || engine.seek(xt(x)); if (!grab.moved && Math.abs(x - grab.x) < 5) return; grab.moved = true; const ks = cur().space.keys, i = grab.i; ks[i].t = +clamp(xt(x), i ? ks[i - 1].t + 0.05 : 0, ks[i + 1] ? ks[i + 1].t - 0.05 : long()).toFixed(3); };
  pt.onpointerup = pt.onpointercancel = e => { if (!grab || e.pointerId !== grab.id) return; const d = grab; grab = null; if (d.moved) { pushUndo(d.before); engine.applyMix(); } };
  const heights = () => { const r = q('#f-h'), sp = cur()?.space; if (r && sp?.move === 'path' && document.activeElement !== r && !drag) { const v = pose(sp, engine.now()).h.toFixed(2); if (r.value !== v) { r.value = v; ui.fill(r); say(r); } } };
  const iv = setInterval(() => { if (!q('#sgo')) return; go(); heights(); }, 150); go(); panel(); draw();
}
