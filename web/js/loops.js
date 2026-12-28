// Ready-made loops and a drummer. Both write real notes, so everything they make can be opened and changed in Notes.
import { S, engine, clamp, edit, colorOf, COLORS } from './core.js';
import { INST, instOf, load, sound, NAMES } from './instruments.js';
import { I } from './icons.js';
import { LOOPS, KINDS, GENRES } from './looplib.js';
import { set, put } from './settings.js';
export { LOOPS };
export const CHORDS = [['bright', 'Bright', [[0, ''], [7, ''], [9, 'm'], [5, '']]], ['longing', 'Longing', [[9, 'm'], [5, ''], [0, ''], [7, '']]], ['smooth', 'Smooth', [[2, 'm'], [7, ''], [0, ''], [9, 'm']]], ['dark', 'Dark', [[9, 'm'], [2, 'm'], [5, ''], [4, '']]], ['hopeful', 'Hopeful', [[5, ''], [7, ''], [9, 'm'], [0, '']]], ['sunny', 'Sunny', [[5, ''], [2, 'm'], [9, 'm'], [7, '']]], ['still', 'One chord', [[9, 'm'], [9, 'm'], [9, 'm'], [9, 'm']]]];
const V = { X: 0.95, x: 0.75, o: 0.45 };
// Plays notes over and over for listening. get() is asked every time, so changes are heard straight away.
export function looper() {
  let iv = 0, t0 = 0, cur = 0, voices = [], turn = 0;
  const stop = () => { turn++; clearInterval(iv); iv = 0; for (const v of voices) v?.kill(); voices = []; };
  return { stop, get on() { return !!iv; }, get beat() { return iv ? (engine.ctx.currentTime - t0) * S.song.bpm / 60 : 0; }, async start(get) {
    stop(); engine.pause(); engine.ready(); const mine = turn; await load(get().inst); if (mine !== turn) return; t0 = engine.ctx.currentTime + 0.08; cur = 0; let inst = get().inst;
    const step = () => { const p = get(), spb = 60 / S.song.bpm, to = (engine.ctx.currentTime - t0) / spb + 0.35; if (p.inst !== inst) { inst = p.inst; load(inst); }
      while (cur < to) { const lap = Math.floor(cur / p.beats + 1e-6) * p.beats, end = Math.min(to, lap + p.beats); for (const x of p.notes) if (lap + x.t >= cur - 1e-6 && lap + x.t < end - 1e-6) voices.push(sound(engine.ctx, engine.master.input, p.inst, x.n, Math.max(engine.ctx.currentTime, t0 + (lap + x.t) * spb), x.d * spb, x.v)); cur = end; } if (voices.length > 260) voices.splice(0, 130); };
    step(); iv = setInterval(step, 50);
  } };
}
const barAt = () => { const bar = 240 / S.song.bpm; return Math.floor(engine.pos / bar + 0.02) * bar; };
const repeat = (notes, from, to) => Array.from({ length: to / from }, (_, k) => notes.map(x => ({ ...x, t: x.t + k * from }))).flat();
const mem = { kind: '', genre: '', find: '', bars: 4 }; // kind: '' for all, 'fav' for favorites
const favs = () => new Set(set.favs.split(',').filter(Boolean));
export function openLoops(ui) {
  const play = looper(); let on = null, shown = [];
  const s = ui.sheet(`<div class="row lhead"><h2>Loops</h2><input type="search" id="lfind" placeholder="Search" aria-label="Search loops" autocomplete="off"><select class="sel1" id="lgenre" aria-label="Genre"><option value="">Any genre</option>${Object.entries(GENRES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${k}">${n.replace('&', '&amp;')}</option>`).join('')}</select></div>
    <div class="parts" id="ltabs" role="group" aria-label="Kinds of loop"><button data-kind="fav">${I.star}Favorites</button><button data-kind="">All</button>${KINDS.map(([k, n]) => `<button data-kind="${k}">${n}</button>`).join('')}</div>
    <div class="scroll" id="llist"></div><div class="grid3"><label>Key<select class="sel1" id="lkey">${NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label><label>Chords<select class="sel1" id="lch">${CHORDS.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select></label><label>Length<select class="sel1" id="lbars">${[4, 8, 16].map(n => `<option value="${n}">${n} bars</option>`).join('')}</select></label></div><p><span id="lcount" role="status"></span> All follow your song’s key, chords and tempo.</p>`, { cls: 'page loops', onClose: () => play.stop() });
  const q = x => s.querySelector(x), chords = () => (CHORDS.find(c => c[0] === S.song.chords) || CHORDS[0])[2], notes = l => l.notes(S.song.key || 0, chords()), hue = Object.fromEntries(KINDS.map(([k], i) => [k, i % 8]));
  q('#lkey').value = S.song.key || 0; q('#lch').value = (CHORDS.find(c => c[0] === S.song.chords) || CHORDS[0])[0]; q('#lbars').value = mem.bars; q('#lgenre').value = mem.genre; q('#lfind').value = mem.find;
  const list = top => {
    const f = favs(), words = mem.find.toLowerCase().split(/\s+/).filter(Boolean), box = q('#llist'), y = box.scrollTop; s.querySelectorAll('[data-kind]').forEach(b => { const x = b.dataset.kind === mem.kind; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); });
    shown = LOOPS.filter(l => (!mem.kind || (mem.kind === 'fav' ? f.has(l.id) : l.kind === mem.kind)) && (!mem.genre || l.genres.includes(mem.genre)) && words.every(w => (l.name + ' ' + instOf(l.inst).name + ' ' + KINDS.find(k => k[0] === l.kind)[1] + ' ' + l.genres.map(g => GENRES[g]).join(' ')).toLowerCase().includes(w)));
    if (mem.genre) shown.sort((a, b) => (b.genres[0] === mem.genre) - (a.genres[0] === mem.genre)); // loops made for that genre first
    q('#lcount').textContent = `${shown.length} loop${shown.length === 1 ? '' : 's'}.`;
    box.innerHTML = shown.map(l => `<div class="loop ${on === l ? 'on' : ''}" data-id="${l.id}" style="--k:var(--k${hue[l.kind]})"><button class="hear" aria-pressed="${on === l}">${on === l ? I.stop : I.play}<span><b>${l.name.replace('&', '&amp;')}</b>${instOf(l.inst).name}, ${GENRES[l.genres[0]].replace('&', '&amp;')}</span></button><button class="fav" aria-pressed="${f.has(l.id)}" aria-label="Favorite ${l.name.replace('&', '&amp;')}">${I.star}</button><button class="soft put">Add</button></div>`).join('') || `<p class="none">${mem.kind === 'fav' && !f.size ? 'Tap the star on any loop to keep it here.' : 'No loops match. Try another genre or search.'}</p>`; box.scrollTop = top ? 0 : y;
  };
  const mark = () => s.querySelectorAll('.loop').forEach(d => { const x = d.dataset.id === on?.id, h = d.firstElementChild; if (d.classList.contains('on') === x) return; d.classList.toggle('on', x); h.setAttribute('aria-pressed', x); h.querySelector('svg').outerHTML = x ? I.stop : I.play; });
  s.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.kind !== undefined) { mem.kind = b.dataset.kind; return list(true); } const l = LOOPS.find(x => x.id === b.closest('.loop')?.dataset.id); if (!l) return;
    if (b.classList.contains('fav')) { const f = favs(), yes = !f.delete(l.id); if (yes) f.add(l.id); put('favs', [...f].join()); b.setAttribute('aria-pressed', yes); }
    else if (b.classList.contains('hear')) { if (on === l) { on = null; play.stop(); } else { on = l; play.start(() => ({ inst: l.inst, beats: 16, notes: notes(l) })).catch(() => { if (on === l) { on = null; mark(); } ui.toast('Couldn’t load that sound. Check your connection.'); }); } mark(); }
    else { play.stop(); on = null; mark(); b.disabled = true; const at = barAt(); await ui.keep({ inst: l.inst, bpm: S.song.bpm, beats: mem.bars * 4, notes: repeat(notes(l), 16, mem.bars * 4) }, at, null, l.name); engine.pos = at; b.disabled = false; if (s.isConnected) ui.toast(`${l.name} added. Pick another, or close to hear them together.`); } };
  s.oninput = e => { if (e.target.id === 'lfind') { mem.find = e.target.value; list(true); } };
  s.onchange = e => { const v = e.target.value; if (e.target.id === 'lkey') edit(x => { x.key = +v; }); if (e.target.id === 'lch') edit(x => { x.chords = v; }); if (e.target.id === 'lbars') mem.bars = +v; if (e.target.id === 'lgenre') { mem.genre = v; list(true); } };
  list();
}

// ---------- Drummer ----------
const STYLES = { // kick, snare or clap, hat; each from calm to busy
  Pop: { k: ['X.......X.......', 'X.....x.X.......', 'X..x..x.X.x.....'], s: ['....X.......X...'], h: ['x...x...x...x...', 'x.o.x.o.x.o.x.o.', 'xoxoxoxoxoxoxoxo'] },
  Rock: { k: ['X.......X.......', 'X.......X.x.....', 'X.x...x.X.x...x.'], s: ['....X.......X...'], h: ['x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'X.x.X.x.X.x.X.x.'], ride: 1 },
  Funk: { k: ['X.......x.......', 'X..x......x.....', 'X.x...x...x..x..'], s: ['....X.......X...', '....X..o.o..X...', '....X..o.o.oX..o'], h: ['x.x.x.x.x.x.x.x.', 'xoxoxoxoxoxoxoxo', 'XoxoXoxoXoxoXoxo'], swing: 0.15 },
  'Hip-hop': { k: ['X.........X.....', 'X..x......X.....', 'X..x...x..X..x..'], s: ['....X.......X...'], h: ['x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'x.xox.x.xox.x.xo'], swing: 0.3 },
  Trap: { k: ['X.........x.....', 'X......x..x.....', 'X..x...x..x...x.'], s: ['........X.......'], h: ['x.x.x.x.x.x.x.x.', 'x.x.x.xxx.x.x.x.', 'xoxoxxxxxoxoxxxx'], kit: 'trap' },
  House: { k: ['X...X...X...X...'], s: ['....x.......x...'], h: ['..x...x...x...x.', 'o.x.o.x.o.x.o.x.', 'ooxoooxoooxoooxo'], kit: 'beat', clap: 1 },
  'Lo-fi': { k: ['X.........x.....', 'X......o..x.....', 'X..o...o..x..o..'], s: ['....x.......x...'], h: ['o...o...o...o...', 'x.o.x.o.x.o.x.o.', 'x.oox.o.x.oox.o.'], swing: 0.38 },
  Jazz: { k: ['X...............', 'o...o...o...o...', 'o..o....o...o.o.'], s: ['............o...', '......o.....o...', '..o...o..o..o..o'], h: ['....x.......x...'], swing: 0.55, ride: 2 },
};
const rnd = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export function drumPart({ style, kit, busy, loud, fills, swing, bars, seed }, bpm) {
  const st = STYLES[style], r = rnd(seed), out = [], real = kit === 'kit', lvl = a => a[Math.min(a.length - 1, busy * a.length | 0)], vol = 0.55 + loud * 0.45;
  const hit = (n, b, i, v) => { const late = i % 2 ? swing * 0.13 : 0; out.push({ n, t: b * 4 + i / 4 + late, d: 0.25, v: clamp(v * vol * (0.92 + r() * 0.14), 0.12, 1) }); };
  const snare = st.clap || kit === 'trap' ? 4 : 1, kick = kit === 'trap' && style === 'Trap' ? 5 : 0, open = 3;
  for (let b = 0; b < bars; b++) {
    const last = (b + 1) % 4 === 0, fill = fills > 0 && (last || (fills > 0.7 && b % 2 === 1)), from = fill ? 16 - (fills < 0.5 ? 4 : busy > 0.6 ? 8 : 6) : 16;
    [...lvl(st.k)].forEach((c, i) => V[c] && i < from && hit(kick, b, i, V[c])); [...lvl(st.s)].forEach((c, i) => V[c] && i < from && hit(snare, b, i, V[c]));
    const ride = st.ride && real && (st.ride === 2 || (loud > 0.72 && b % 8 > 3)); if (st.ride === 2 && real) { [0, 4, 7, 8, 12, 15].forEach(i => i < from && hit(9, b, i, i % 4 ? 0.5 : 0.72)); [4, 12].forEach(i => hit(5, b, i, 0.6)); } else [...lvl(st.h)].forEach((c, i) => V[c] && i < from && hit(ride ? 9 : 2, b, i, V[c]));
    for (let i = 0; i < from; i++) { if (i % 2 && r() < busy * busy * 0.13) hit(kick, b, i, 0.5); if (real && [3, 7, 9, 11, 15].includes(i) && r() < busy * 0.16) hit(1, b, i, 0.28); }
    if (busy > 0.35 && r() < busy * 0.6 && from > 14) hit(open, b, 14, 0.6);
    if (kit === 'beat' && busy > 0.55) for (let i = 0; i < from; i++) if (i % 4 !== 0) hit(11, b, i, i % 2 ? 0.3 : 0.45);
    if (fill) { const toms = [1, 1, 6, 6, 7, 7]; for (let i = from; i < 16; i++) { const p = (i - from) / (16 - from); if (i % 2 === 0 || r() < 0.25 + busy * 0.7) hit(kit === 'trap' ? (p < 0.5 ? 1 : 2) : r() < 0.2 ? 1 : toms[Math.min(5, p * 6 | 0)], b, i, 0.6 + p * 0.35); } hit(kick, b, from, 0.8); }
    if (b % 4 === 0 && loud > 0.3 && (b === 0 || fills > 0) && style !== 'Lo-fi') hit(8, b, 0, 0.55 + loud * 0.2);
  }
  const seen = new Set(); return { inst: kit, bpm, beats: bars * 4, notes: out.filter(x => { const k = x.n + '@' + Math.round(x.t * 8); if (seen.has(k)) return false; seen.add(k); return true; }) };
}
const dr = { style: 'Pop', kit: 'kit', busy: 0.45, loud: 0.65, fills: 0.4, swing: 0, bars: 8, seed: 7 };
export function openDrummer(ui) {
  const play = looper(); let part = null, raf = 0;
  const make = () => { part = drumPart(dr, S.song.bpm); };
  const s = ui.sheet(`<h2>Drummer</h2><div class="parts" id="dstyles" role="group" aria-label="Style">${Object.keys(STYLES).map(n => `<button data-style="${n}">${n}</button>`).join('')}</div>
    <div id="xy" tabindex="0" role="application" aria-label="How the drummer plays. Left and right arrows: simple to busy. Up and down arrows: loud to soft."><i class="x0">Simple</i><i class="x1">Busy</i><i class="y0">Loud</i><i class="y1">Soft</i><u></u></div>
    ${ui.slider('fills', 'Fills', 0, 1, 0.01, dr.fills, '')}${ui.slider('swing', 'Swing', 0, 1, 0.01, dr.swing, '')}
    <div class="grid2"><label>Kit<select class="sel1" id="dkit">${INST.filter(i => i.drums && i.fam === 7 && i.id !== 'perc').map(i => `<option value="${i.id}">${i.name}</option>`).join('')}</select></label><label>Length<select class="sel1" id="dbars">${[4, 8, 16].map(n => `<option value="${n}">${n} bars</option>`).join('')}</select></label></div>
    <div class="row"><button class="soft" id="dhear"></button><button class="soft" id="dnew">Another take</button></div><button class="go">Put it in the song</button>`, { cls: 'drummer', onClose: () => { play.stop(); cancelAnimationFrame(raf); } });
  const q = x => s.querySelector(x), pad = q('#xy'), dot = pad.querySelector('u'), word = (v, w) => w[Math.min(w.length - 1, v * w.length | 0)];
  const show = () => { make(); dot.style.left = dr.busy * 100 + '%'; dot.style.top = (1 - dr.loud) * 100 + '%'; s.querySelectorAll('[data-style]').forEach(b => { b.classList.toggle('on', b.dataset.style === dr.style); b.setAttribute('aria-pressed', b.dataset.style === dr.style); }); q('#dkit').value = dr.kit; q('#dbars').value = dr.bars; q('#f-fills').nextElementSibling.textContent = dr.fills ? word(dr.fills, ['Short', 'Longer', 'Lots']) : 'None'; q('#f-swing').nextElementSibling.textContent = dr.swing ? Math.round(dr.swing * 100) + '%' : 'None'; q('#dhear').innerHTML = (play.on ? I.stop : I.play) + (play.on ? 'Stop' : 'Hear it'); };
  const hear = async () => { try { await play.start(() => part); } catch { ui.toast('Couldn’t load that kit. Check your connection.'); } if (s.isConnected) show(); };
  const at = e => { const r = pad.getBoundingClientRect(); dr.busy = clamp((e.clientX - r.left) / r.width, 0, 1); dr.loud = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); show(); };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); at(e); }; pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) at(e); };
  pad.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); dr.busy = clamp(dr.busy + d[0] * 0.1, 0, 1); dr.loud = clamp(dr.loud + d[1] * 0.1, 0, 1); show(); };
  s.oninput = e => { const k = e.target.dataset.k; if (k) { dr[k] = +e.target.value; ui.fill(e.target); show(); } };
  s.onchange = e => { if (e.target.id === 'dkit') { dr.kit = e.target.value; show(); load(dr.kit).catch(() => {}); } if (e.target.id === 'dbars') { dr.bars = +e.target.value; show(); } };
  s.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.style) { dr.style = b.dataset.style; const st = STYLES[dr.style]; dr.kit = st.kit || (dr.style === 'Hip-hop' ? 'beat' : 'kit'); dr.swing = st.swing || 0; const r = q('#f-swing'); r.value = dr.swing; ui.fill(r); show(); if (!play.on) hear(); }
    else if (b.id === 'dhear') { if (play.on) { play.stop(); show(); } else hear(); } else if (b.id === 'dnew') { dr.seed = Math.random() * 1e9 | 0; show(); if (!play.on) hear(); } else if (b.className === 'go') { play.stop(); b.disabled = true; await ui.keep(part, barAt(), null, dr.style + ' beat'); ui.close(); } };
  const pulse = () => { raf = requestAnimationFrame(pulse); const b = play.beat % 1; dot.style.setProperty('--b', play.on ? (1 - b) ** 3 : 0); }; pulse(); show(); load(dr.kit).catch(() => {});
}
