// The Space page: a map of the room around your head, seen from above. Drag a track to where it should sit.
import { S, engine, edit, snapshot, pushUndo, clamp, colorOf, trackById, on } from './core.js';
import { MOVES, NEAR, whereAt } from './space.js';
import { C } from './theme.js';
import { I } from './icons.js';
import { ui as scale, calm } from './settings.js';
const fit = (x, z) => { const r = Math.hypot(x, z) || 1e-6, q = clamp(r, NEAR, 1) / r; return { x: +(x * q).toFixed(3), z: +(z * q).toFixed(3) }; };
const put = (t, x, z) => { t.space = { h: 0, move: 'still', bars: 4, ...t.space, ...fit(x, z) }; };
const polar = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];
export function stage(tracks) { // like a band in front of you: bass, drums and voices near the middle
  const mid = tracks.filter(t => /bass|808|kick|drum|kit|beat|vocal|voice|lead/i.test(t.name + (t.inst || ''))), side = tracks.filter(t => !mid.includes(t));
  mid.forEach((t, i) => { delete t.space; put(t, ...polar(mid.length > 1 ? (i / (mid.length - 1) - 0.5) * 44 : 0, i % 2 ? 0.72 : 0.5)); }); side.forEach((t, i) => { delete t.space; const k = Math.floor(i / 2); put(t, ...polar((i % 2 ? 1 : -1) * Math.min(100, 48 + k * 24), 0.62 + (k % 2) * 0.2)); });
}
export function openSpace(ui, first) {
  if (!S.song.tracks.length) return ui.toast('Add a sound first, then place it here.');
  let raf = 0, sel = trackById(first) ? first : S.song.tracks[0].id, W = 0, H = 0, R = 0, cx = 0, cy = 0, tray = 0, drag = null; const lv = new Map();
  const s = ui.sheet(`<div class="row"><h2>Space</h2><button class="soft" id="sgo"></button></div><div class="chips"><button data-p="stage">Band in front</button><button data-p="round">All around you</button><button data-p="none">Everything normal</button></div>
    <div class="spbox"><canvas id="map" tabindex="0" role="application" aria-label="The room around your head, from above. Arrow keys move the chosen track."></canvas><div class="spctl"></div></div>`, { cls: 'page space', onClose: () => { cancelAnimationFrame(raf); ro.disconnect(); clearInterval(iv); } });
  const q = x => s.querySelector(x), cv = q('#map'), g = cv.getContext('2d'), u = () => scale.u, cur = () => trackById(sel);
  const size = () => { const r = devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); tray = 62 * u(); R = Math.max(40, Math.min(W / 2 - 40 * u(), (H - tray) / 2 - 22 * u())); cx = W / 2; cy = (H - tray) / 2; }; const ro = new ResizeObserver(size); ro.observe(cv);
  const spot = (t, now) => { if (t.space) { const w = drag?.t === t || !now ? { x: t.space.x, z: t.space.z, y: Math.sin(t.space.h * 1.25) } : whereAt(t.space, engine.now(), S.song.bpm); return { x: cx + w.x * R, y: cy - w.z * R, h: w.y }; } if (drag?.t === t && drag.moved) return { x: drag.x, y: drag.y, h: 0 }; const idle = S.song.tracks.filter(k => !k.space || k === t), i = idle.indexOf(t), gap = Math.min(64 * u(), (W - 20 * u()) / idle.length); return { x: W / 2 + (i - (idle.length - 1) / 2) * gap, y: H - tray * 0.52, h: 0 }; };
  const panel = () => {
    const t = cur(), sp = t.space; q('.spctl').innerHTML = `<label class="field">Track<select class="sel1" id="strack">${S.song.tracks.map(k => `<option value="${k.id}"></option>`).join('')}</select></label>${sp ? '<button class="soft" id="sback">Back to normal</button>' : '<button class="soft" id="splace">Place in front</button>'}${sp ? `${ui.slider('h', 'Height', -1, 1, 0.02, sp.h, '')}<div class="grid2"><label>Movement<select class="sel1" id="smove">${MOVES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label><label>One round takes<select class="sel1" id="sbars" ${sp.move === 'still' ? 'disabled' : ''}>${[1, 2, 4, 8, 16].map(n => `<option value="${n}">${n} bar${n > 1 ? 's' : ''}</option>`).join('')}</select></label></div>` : ''}<p>${sp ? 'Further away is quieter and roomier.' : 'Drag it onto the map to place it.'} Use headphones.</p>`;
    [...q('#strack').options].forEach((o, i) => { o.textContent = S.song.tracks[i].name; }); q('#strack').value = sel; if (sp) { q('#smove').value = sp.move; q('#sbars').value = [1, 2, 4, 8, 16].includes(sp.bars) ? sp.bars : 4; const r = q('#f-h'); ui.fill(r); say(r); }
  };
  const say = r => { const v = +r.value; r.nextElementSibling.textContent = Math.abs(v) < 0.05 ? 'Level' : (v > 0 ? 'Up ' : 'Down ') + Math.round(Math.abs(v) * 100); };
  const go = () => { q('#sgo').innerHTML = engine.playing ? I.pause + 'Pause' : I.play + 'Play'; };
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  cv.onpointerdown = e => { if (drag) return; const [x, y] = pos(e); let best = null, bd = 30 * u(); for (const t of S.song.tracks) { const p = spot(t, true), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = t; } } if (!best) return; cv.setPointerCapture(e.pointerId); sel = best.id; drag = { t: best, id: e.pointerId, x0: x, y0: y, x, y, before: snapshot() }; panel(); };
  cv.onpointermove = e => { const d = drag, [x, y] = pos(e); if (!d) { cv.style.cursor = S.song.tracks.some(t => { const p = spot(t, true); return Math.hypot(p.x - x, p.y - y) < 24 * u(); }) ? 'grab' : 'default'; return; } if (e.pointerId !== d.id || (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 5)) return; d.moved = true; d.x = x; d.y = y;
    if (y > H - tray) delete d.t.space; else put(d.t, (x - cx) / R, (cy - y) / R); engine.applyMix(); };
  cv.onpointerup = cv.onpointercancel = e => { const d = drag; if (!d || e.pointerId !== d.id) return; drag = null; if (d.moved) pushUndo(d.before); panel(); };
  cv.onkeydown = e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!v) return; e.preventDefault(); const had = !!cur().space; edit(() => { const t = cur(), p = t.space || { x: 0, z: 0.6 }; put(t, p.x + v[0] * 0.08, p.z + v[1] * 0.08); }); if (!had) panel(); };
  let before = null; s.oninput = e => { if (e.target.id !== 'f-h') return; before ??= snapshot(); cur().space.h = +e.target.value; ui.fill(e.target); say(e.target); engine.applyMix(); };
  s.onchange = e => { const v = e.target.value; if (e.target.id === 'f-h' && before) { pushUndo(before); before = null; } if (e.target.id === 'strack') { sel = v; panel(); } if (e.target.id === 'smove') { edit(() => { cur().space.move = v; }); panel(); } if (e.target.id === 'sbars') edit(() => { cur().space.bars = +v; }); };
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'sgo') { ui.toggle(); go(); } else if (b.id === 'sback') { edit(() => { delete cur().space; }); panel(); } else if (b.id === 'splace') { edit(() => put(cur(), 0, 0.6)); panel(); }
    else if (b.dataset.p) { edit(x => { if (b.dataset.p === 'stage') stage(x.tracks); else x.tracks.forEach((t, i) => { delete t.space; if (b.dataset.p === 'round') put(t, ...polar(i * 360 / x.tracks.length, 0.7)); }); }); panel(); } };
  const text = (t, x, y, a = 1, w) => { g.globalAlpha = a; g.fillText(t, x, y, w); g.globalAlpha = 1; };
  function draw() {
    raf = requestAnimationFrame(draw); if (!W) return; g.clearRect(0, 0, W, H); g.fillStyle = C.low; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R); glow.addColorStop(0, C.ink + '1a'); glow.addColorStop(1, C.ink + '05'); g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.lineWidth = 1; for (const k of [1, 0.7, 0.42]) { g.strokeStyle = C.ink + (k === 1 ? '40' : '1c'); g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); }
    g.fillStyle = C.dim; g.font = `600 ${11 * u()}px Figtree,sans-serif`; text('Front', cx, cy - R - 11 * u()); text('Behind', cx, cy + R + 11 * u()); { text('Left', cx - R - 18 * u(), cy); text('Right', cx + R + 20 * u(), cy); }
    const k = 13 * u(); g.fillStyle = C.dim; g.beginPath(); g.moveTo(cx - 4 * u(), cy - k + 1); g.lineTo(cx, cy - k - 5 * u()); g.lineTo(cx + 4 * u(), cy - k + 1); g.fill(); g.beginPath(); g.arc(cx, cy, k, 0, 7); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2.5 * u(); g.beginPath(); g.arc(cx, cy, k + 2 * u(), Math.PI, 0); g.stroke(); g.fillStyle = C.ink; for (const d of [-1, 1]) { g.beginPath(); g.roundRect(cx + d * (k + 2 * u()) - 3 * u(), cy - 6 * u(), 6 * u(), 13 * u(), 3 * u()); g.fill(); }
    g.fillStyle = C.up; g.fillRect(0, H - tray, W, tray); const c = cur(); if (!c) return ui.close();
    if (c.space && c.space.move !== 'still') { g.strokeStyle = colorOf(c); g.globalAlpha = 0.6; g.setLineDash([3, 5]); g.lineWidth = 1.5; g.beginPath(); const T = c.space.bars * 240 / S.song.bpm, n = c.space.move === 'drift' ? 300 : 90; for (let i = 0; i <= n; i++) { const w = whereAt(c.space, i * T / 90, S.song.bpm); g[i ? 'lineTo' : 'moveTo'](cx + w.x * R, cy - w.z * R); } g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    if (S.song.tracks.every(t => t.space)) { g.fillStyle = C.dim; text('Drag a track here for normal left and right', cx, H - tray / 2, 1, W - 16); }
    for (const t of [...S.song.tracks].sort((a, b) => (a.id === sel) - (b.id === sel))) {
      const p = spot(t, true), l = engine.playing ? engine.level(t.id) : 0, v = Math.max(l, (lv.get(t.id) || 0) * 0.88), rad = (13 + p.h * 3) * u(); lv.set(t.id, v); if (v > 0.02 && !calm.matches) { g.fillStyle = colorOf(t); g.globalAlpha = 0.25; g.beginPath(); g.arc(p.x, p.y, rad + Math.min(1, v * 1.4) * 16 * u(), 0, 7); g.fill(); g.globalAlpha = 1; }
      g.fillStyle = colorOf(t); g.beginPath(); g.arc(p.x, p.y, rad, 0, 7); g.fill(); if (t.id === sel) { g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, rad + 3 * u(), 0, 7); g.stroke(); }
      if (Math.abs(p.h) > 0.12) { const d = p.h > 0 ? -1 : 1, m = 4.5 * u(); g.strokeStyle = C.on; g.lineWidth = 2 * u(); g.beginPath(); g.moveTo(p.x - m, p.y - d * m / 2); g.lineTo(p.x, p.y + d * m / 2); g.lineTo(p.x + m, p.y - d * m / 2); g.stroke(); }
      g.fillStyle = C.ink; g.font = `650 ${10.5 * u()}px Figtree,sans-serif`; text(t.name.length > 11 ? t.name.slice(0, 10) + '…' : t.name, clamp(p.x, 24 * u(), W - 24 * u()), p.y + rad + 9 * u());
    }
  }
  const iv = setInterval(() => q('#sgo') && go(), 150); go(); panel(); draw();
}
