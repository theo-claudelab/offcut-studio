// Pick one or more pieces out of a video or sound before it goes into the song.
import { clamp, COLORS, engine } from './core.js';
import { C } from './theme.js';
import { I } from './icons.js';
export const clock = (t, d = 1) => { const u = 10 ** d, n = Math.round(Math.max(0, t) * u), m = Math.floor(n / u / 60); return `${m}:${((n - m * 60 * u) / u).toFixed(d).padStart(d ? 3 + d : 2, '0')}`; };
export function openTrimmer(src, { sheet, el, toast, onAdd, back }) {
  engine.pause();
  const D = src.duration, first = Math.min(D, D > 90 ? 30 : D), parts = [{ a: 0, b: first }]; let on = 0, v0 = 0, v1 = D, raf = 0, apart = false, drag = null, handle = null;
  const s = sheet(`<h2></h2><div class="vid" ${src.video ? '' : 'hidden'}></div><canvas id="cut" tabindex="0" role="application" aria-label="Drag the handles to choose a piece"></canvas>
    <div class="row"><button class="soft grow" id="tplay"></button><button class="soft" id="tzoom">Zoom in</button></div>
    <div class="nudge">${['Start', 'End'].map((n, i) => `<div><button data-n="${i}" data-d="-0.1" aria-label="${n} a little earlier">−</button><span><small>${n}</small><b></b></span><button data-n="${i}" data-d="0.1" aria-label="${n} a little later">+</button><button class="here" data-h="${i}">${n} at the line</button></div>`).join('')}</div>
    <div class="parts"></div><div class="seg" id="tlay" hidden><button class="on">One after another</button><button>On separate tracks</button></div>
    <button class="go" id="tgo"></button>`, { middle: true, cls: 'trim', keep: () => 'Add it to your song first, or press × to close.', onClose: () => { cancelAnimationFrame(raf); m.pause(); m.removeAttribute('src'); m.load(); sizer.disconnect(); if (src.kind === 'local') URL.revokeObjectURL(src.url); } });
  const q = x => s.querySelector(x); q('h2').textContent = src.title;
  const m = document.createElement('video'); m.playsInline = true; m.preload = 'auto'; m.src = src.url; if (src.video)  q('.vid').append(m);
  let bad = false; m.onerror = () => { bad = true; q('.vid').hidden = true; };
  const cv = q('#cut'), g = cv.getContext('2d'), P = () => parts[on]; let W = 0, H = 0;
  const X = t => 14 + (t - v0) / (v1 - v0) * (W - 28), T = x => clamp(v0 + (x - 14) / (W - 28) * (v1 - v0), 0, D);
  const size = () => { W = cv.clientWidth; H = cv.clientHeight; const r = devicePixelRatio || 1; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); draw(); };
  const sizer = new ResizeObserver(size); sizer.observe(cv);
  function draw() {
    if (!W) return; g.clearRect(0, 0, W, H); const pk = src.peaks, pr = src.peakRate, per = (v1 - v0) / (W - 28) * pr;
    parts.forEach((p, i) => { g.globalAlpha = i === on ? 1 : 0.55; g.fillStyle = COLORS[i % COLORS.length]; g.beginPath(); g.roundRect(X(p.a), 6, Math.max(2, X(p.b) - X(p.a)), H - 12, 4); g.fill(); }); g.globalAlpha = 1;
    for (let x = 14; x < W - 14; x += 1) { const i = (v0 + (x - 14) / (W - 28) * (v1 - v0)) * pr, n = Math.max(1, per), st = Math.max(1, n / 16); let v = 0; for (let j = 0; j < n; j += st) v = Math.max(v, pk[i + j | 0] || 0); const t = i / pr, inside = parts.some(p => t >= p.a && t <= p.b), h = Math.max(1, v ** 0.62 * (H * 0.38)); g.fillStyle = inside ? C.on : C.dim; g.fillRect(x, H / 2 - h, 1, h * 2); }
    const p = P(); for (const [t, d] of [[p.a, -1], [p.b, 1]]) { const x = X(t); if (x < 0 || x > W) continue; g.fillStyle = C.ink; g.beginPath(); g.roundRect(d < 0 ? x - 12 : x, 6, 12, H - 12, d < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0]); g.fill(); g.fillStyle = C.bg; g.fillRect(x + d * 6 - 1, H / 2 - 9, 2, 18); }
    g.fillStyle = C.accent; const c = X(m.currentTime || 0); g.fillRect(c - 1, 0, 3, H);
  }
  function ui() {
    const p = P(), b = s.querySelectorAll('.nudge b'); b[0].textContent = clock(p.a); b[1].textContent = clock(p.b); draw();
    q('#tplay').innerHTML = m.paused ? `Hear it (${clock(p.b - p.a)})` : 'Stop';
    q('.parts').innerHTML = parts.map((_, i) => `<button data-p="${i}" class="${i === on ? 'on' : ''}">Piece ${i + 1}</button>`).join('') + `<button data-new>${I.plus}Another piece</button>` + (parts.length > 1 ? `<button data-del>${I.trash}Remove piece ${on + 1}</button>` : '');
    q('#tlay').hidden = parts.length < 2; const total = parts.reduce((n, p) => n + p.b - p.a, 0);
    q('#tgo').textContent = parts.length > 1 ? `Add ${parts.length} pieces (${clock(total)})` : `Add to song (${clock(total)})`;
  }
  const see = t => { m.currentTime = clamp(t, 0, D - 0.01); draw(); };
  const setEdge = (which, t) => { const p = P(); if (which) p.b = clamp(t, p.a + 0.1, D); else p.a = clamp(t, 0, p.b - 0.1); see(which ? Math.max(p.a, p.b - 0.02) : p.a); ui(); };
  const zoomed = () => v1 - v0 < D - 0.01;
  function zoom(inn) { const p = P(), pad = Math.max(0.5, (p.b - p.a) * 0.15); if (inn) { v0 = Math.max(0, p.a - pad); v1 = Math.min(D, p.b + pad); } else { v0 = 0; v1 = D; } q('#tzoom').textContent = zoomed() ? 'See it all' : 'Zoom in'; draw(); }
  cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const x = e.offsetX, p = P(), da = Math.abs(x - (X(p.a) - 6)), db = Math.abs(x - (X(p.b) + 6)); m.pause();
    handle = Math.min(da, db) < 24 ? (da < db ? 0 : 1) : null; drag = { x, a: p.a, b: p.b, moved: false, body: handle === null && x > X(p.a) && x < X(p.b) }; };
  cv.onpointermove = e => { if (!drag) return; const dt = (e.offsetX - drag.x) / (W - 28) * (v1 - v0); if (Math.abs(e.offsetX - drag.x) > 5) drag.moved = true; if (!drag.moved) return;
    if (handle !== null) setEdge(handle, (handle ? drag.b : drag.a) + dt); else if (drag.body) { const len = drag.b - drag.a, p = P(); p.a = clamp(drag.a + dt, 0, D - len); p.b = p.a + len; see(p.a); ui(); } else see(T(e.offsetX)); };
  cv.onpointerup = cv.onpointercancel = e => { if (drag && !drag.moved && e.type === 'pointerup') { const t = T(e.offsetX), i = parts.findIndex(p => t > p.a && t < p.b); if (i >= 0) on = i; see(t); ui(); } drag = null; };
  cv.onkeydown = e => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (d) { e.preventDefault(); setEdge(e.shiftKey ? 1 : 0, (e.shiftKey ? P().b : P().a) + d); } };
  const loop = () => { raf = requestAnimationFrame(loop); if (m.paused) return; if (m.currentTime >= P().b) { m.pause(); see(P().a); ui(); } else draw(); }; loop();
  m.onseeked = draw; m.onplay = m.onpause = ui;
  s.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'tplay') { if (!m.paused) return m.pause(); if (bad) return toast('This browser can’t preview this file, but you can still add it.'); const p = P(); if (m.currentTime < p.a || m.currentTime >= p.b - 0.1) m.currentTime = p.a; m.play().catch(() => toast('Couldn’t play the preview. Try tapping again.')); }
    else if (b.id === 'tzoom') zoom(!zoomed());
    else if (b.dataset.d) setEdge(+b.dataset.n, (+b.dataset.n ? P().b : P().a) + +b.dataset.d);
    else if (b.dataset.h) { const w = +b.dataset.h, t = m.currentTime, p = P(); if (w ? t <= p.a + 0.1 : t >= p.b - 0.1) { const len = p.b - p.a; if (w) { p.b = Math.max(0.1, t); p.a = Math.max(0, p.b - len); } else { p.a = Math.min(t, D - 0.1); p.b = Math.min(D, t + len); } } else if (w) p.b = t; else p.a = t; ui(); }
    else if (b.dataset.p) { on = +b.dataset.p; see(P().a); if (zoomed()) zoom(true); ui(); }
    else if ('new' in b.dataset) { const last = Math.max(...parts.map(p => p.b)), len = Math.min(10, D / 4), a = last + 0.1 < D - 0.2 ? last : 0; parts.push({ a, b: Math.min(D, a + len) }); on = parts.length - 1; zoom(false); see(a); ui(); q('.parts').scrollLeft = 9999; }
    else if ('del' in b.dataset) { parts.splice(on, 1); on = Math.max(0, on - 1); zoom(false); ui(); }
    else if (b.parentElement.id === 'tlay') { apart = b === b.parentElement.children[1]; [...b.parentElement.children].forEach(x => x.classList.toggle('on', x === b)); }
    else if (b.id === 'tgo') { m.pause(); b.disabled = true; b.textContent = 'Adding…'; try { await onAdd(parts, apart); } catch (err) { b.disabled = false; ui(); toast(err.message || 'That didn’t work. Try again.'); } }
  };
  ui();
}
