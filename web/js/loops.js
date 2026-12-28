// Ready-made loops and a drummer. Both write real notes, so everything they make can be opened and changed in Notes.
import { S, engine, clamp, edit, colorOf, COLORS } from './core.js';
import { INST, instOf, load, sound, NAMES } from './instruments.js';
import { I } from './icons.js';
export const CHORDS = [['bright', 'Bright', [[0, ''], [7, ''], [9, 'm'], [5, '']]], ['longing', 'Longing', [[9, 'm'], [5, ''], [0, ''], [7, '']]], ['smooth', 'Smooth', [[2, 'm'], [7, ''], [0, ''], [9, 'm']]], ['dark', 'Dark', [[9, 'm'], [2, 'm'], [5, ''], [4, '']]], ['hopeful', 'Hopeful', [[5, ''], [7, ''], [9, 'm'], [0, '']]], ['sunny', 'Sunny', [[5, ''], [2, 'm'], [9, 'm'], [7, '']]], ['still', 'One chord', [[9, 'm'], [9, 'm'], [9, 'm'], [9, 'm']]]];
const V = { X: 0.95, x: 0.75, o: 0.45 };
const beat = (rows, turn = {}) => () => { const out = []; for (let b = 0; b < 4; b++) for (const [n, p] of Object.entries(b === 3 ? { ...rows, ...turn } : rows)) [...p].forEach((ch, i) => V[ch] && out.push({ n: +n, t: b * 4 + i / 4, d: 0.25, v: V[ch] })); return out; };
// Chord loops: each step is [16th it starts on, length in 16ths, which note, loudness]. Notes count up through the chord; 'c' is the whole chord.
const up = (root, low) => low + ((root - low) % 12 + 12) % 12;
const line = (low, bar, bar2 = bar) => (key, chords) => chords.flatMap(([deg, q], b) => {
  const tones = [0, q === 'm' ? 3 : 4, 7].map(x => up(key + deg + x, low)).sort((a, z) => a - z), root = up(key + deg, low), at = k => tones[(k % 3 + 3) % 3] + 12 * Math.floor(k / 3);
  return (b % 2 ? bar2 : bar).flatMap(([s, len, k, v = 0.75]) => (k === 'c' ? tones : k === 'r' ? [root] : k === 'R' ? [root + 12] : k === '5' ? [root + 7] : k === 'c7' ? [...tones, tones[0] + 12] : [at(k)]).map((n, i) => ({ n, t: b * 4 + s / 4 + (k === 'c' ? 0 : 0), d: len / 4, v: clamp(v - i * 0.02, 0, 1) })));
});
const run = (ks, len, v = 0.7, step = 16 / ks.length) => ks.flatMap((k, i) => k === null ? [] : [[i * step, len ?? step, k, i % 4 ? v - 0.12 : v]]);
export const LOOPS = [
  ['Beats', [
    ['Straight rock', 'kit', beat({ 0: 'X.......X.x.....', 1: '....X.......X...', 2: 'x.o.x.o.x.o.x.o.' }, { 1: '....X.......X.xx', 7: '..............x.' })],
    ['Laid back', 'kit', beat({ 0: 'X......o..X.....', 1: '....X..o.o..X...', 2: 'x.o.x.o.x.o.x...', 3: '..............x.' })],
    ['Boom bap', 'beat', beat({ 0: 'X..x......X.....', 1: '....X.......X..o', 2: 'x.x.x.x.x.x.x.xo' })],
    ['House', 'beat', beat({ 0: 'X...X...X...X...', 4: '....x.......x...', 3: '..x...x...x...x.', 11: 'oooooooooooooooo' })],
    ['Trap', 'trap', beat({ 5: 'X......x..X.....', 4: '........X.......', 2: 'x.x.x.xxx.x.xoxo' }, { 2: 'x.xxx.x.xoxoxxxx', 7: '............x...' })],
    ['Reggaeton', 'beat', beat({ 0: 'X...X...X...X...', 1: '...x..x....x..x.', 2: 'o.o.o.o.o.o.o.o.' })],
    ['Hand drums', 'perc', beat({ 0: '..x...xx..x...x.', 1: 'X......X..x.....', 2: '....x.......x...', 5: 'xooxxooxxooxxoox' })],
    ['Shaker and clave', 'perc', beat({ 5: 'xooxxooxxooxxoox', 8: 'x..x..x...x.x...', 6: '....x.......x...' })]]],
  ['Bass', [
    ['Steady eighths', 'bass', line(28, run(['r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'], 1.7, 0.85))],
    ['Pocket', 'bass', line(28, [[0, 3, 'r', 0.9], [6, 1.5, 'r', 0.7], [8, 2, 'R', 0.75], [11, 1, '5', 0.6], [14, 1.7, 'r', 0.8]])],
    ['Walking', 'upright', line(28, [[0, 3.6, 'r', 0.85], [4, 3.6, 1, 0.7], [8, 3.6, 2, 0.78], [12, 3.6, 'R', 0.7]], [[0, 3.6, 'r', 0.85], [4, 3.6, '5', 0.7], [8, 3.6, 'R', 0.78], [12, 3.6, '5', 0.7]])],
    ['Slap pop', 'slap', line(28, [[0, 1.5, 'r', 0.95], [3, 1, 'R', 0.85], [6, 1, 'r', 0.75], [7, 1, 'R', 0.9], [10, 1.5, '5', 0.75], [12, 1, 'r', 0.9], [14, 1, 'R', 0.85]])],
    ['Deep 808', 'sub', line(28, [[0, 6, 'r', 0.9], [7, 2, 'r', 0.7], [10, 5, 'r', 0.85]])],
    ['Pulsing synth', 'synbass', line(28, run(['r', 'r', 'R', 'r', 'r', 'r', 'R', 'r', 'r', 'r', 'R', 'r', 'r', '5', 'R', '5'], 0.8, 0.8))]]],
  ['Keys', [
    ['Ballad piano', 'piano', line(55, [[0, 15, 'r', 0.5], ...run([0, 1, 2, 3, 2, 1, 2, 1], 3, 0.66)])],
    ['Big chords', 'piano', line(55, [[0, 6, 'c7', 0.82], [6, 6, 'c', 0.66], [12, 4, 'c', 0.72]])],
    ['Soul stabs', 'epiano', line(57, [[0, 5, 'c', 0.7], [7, 1.5, 'c', 0.6], [10, 5, 'c', 0.68]])],
    ['Offbeat organ', 'organ', line(57, [2, 6, 10, 14].map(s => [s, 1.4, 'c', 0.7]))],
    ['Clav groove', 'clav', line(48, run([0, null, 1, 0, null, 3, null, 1, 0, null, 2, 1, null, 3, 2, null], 0.9, 0.85))],
    ['Cathedral', 'church', line(52, [[0, 15.8, 'c7', 0.7]])]]],
  ['Guitar', [
    ['Campfire strum', 'guitar', line(52, [[0, 3.5, 'c7', 0.8], [4, 1.8, 'c7', 0.62], [6, 1.8, 'c', 0.55], [10, 1.8, 'c', 0.6], [12, 1.8, 'c7', 0.7], [14, 1.8, 'c', 0.55]])],
    ['Fingerpicked', 'nylon', line(48, run([0, 2, 3, 4, 5, 4, 3, 2], 5, 0.7))],
    ['Funk scratch', 'muted', line(55, run(['c', null, null, 'c', null, null, 'c', null, null, 'c', null, null, 'c', null, 'c', null], 0.8, 0.8))],
    ['Power chords', 'rock', line(40, [[0, 7, 'r', 0.85], [0, 7, '5', 0.8], [8, 3, 'r', 0.75], [8, 3, '5', 0.7], [12, 3.6, 'r', 0.8], [12, 3.6, '5', 0.75]])],
    ['Banjo roll', 'banjo', line(55, run([0, 2, 3, 0, 2, 3, 1, 3, 0, 2, 3, 0, 2, 3, 4, 3], 2, 0.75))]]],
  ['Melodies', [
    ['Music box', 'musicbox', line(72, run([3, null, 2, 4, null, 3, 1, null], 4, 0.7), run([2, null, 4, 3, 5, null, 4, null], 4, 0.7))],
    ['Marimba bounce', 'marimba', line(60, run([0, null, 2, 3, null, 2, 0, null, 1, null, 3, 4, null, 3, 2, null], 1.5, 0.82))],
    ['Vibes', 'vibes', line(62, [[0, 8, 'c', 0.55], [6, 4, 4, 0.7], [10, 6, 3, 0.66]])],
    ['Flute call', 'flute', line(67, [[0, 5, 2, 0.7], [6, 2, 3, 0.6], [8, 7, 4, 0.72]], [[0, 3, 4, 0.68], [4, 3, 3, 0.62], [8, 7, 2, 0.7]])],
    ['Brass hits', 'brass', line(55, [[0, 1.6, 'c7', 0.9], [6, 1.2, 'c', 0.75], [10, 3, 'c7', 0.85]])],
    ['Kalimba', 'kalimba', line(60, run([0, 3, 2, 4, 3, 5, 4, 2], 4, 0.75))]]],
  ['Synths', [
    ['Trance pluck', 'pluck', line(60, run([0, 2, 3, 1, 3, 4, 2, 3, 0, 2, 3, 1, 3, 4, 5, 3], 0.9, 0.75))],
    ['Lead hook', 'lead', line(69, [[0, 3, 2, 0.7], [3, 3, 1, 0.65], [6, 5, 0, 0.72], [12, 3.6, 1, 0.62]], [[0, 3, 1, 0.7], [3, 3, 2, 0.65], [6, 9, 3, 0.72]])],
    ['Warm pad', 'pad', line(52, [[0, 16, 'c7', 0.6]])],
    ['Pumping chords', 'synth', line(57, [2, 6, 10, 14].map(s => [s, 1.8, 'c', 0.68]))],
    ['String swell', 'strings', line(55, [[0, 15.8, 'c7', 0.62]])],
    ['Choir', 'choir', line(55, [[0, 15.8, 'c', 0.66]])]]],
];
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
let mem = { tab: 0, bars: 4 };
export function openLoops(ui) {
  const play = looper(); let on = null;
  const s = ui.sheet(`<div class="row"><h2 class="grow">Loops</h2></div><div class="parts" id="ltabs" role="group" aria-label="Kinds of loop">${LOOPS.map(([n], i) => `<button data-tab="${i}">${n}</button>`).join('')}</div>
    <div class="scroll" id="llist"></div><div class="grid3"><label>Key<select class="sel1" id="lkey">${NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label><label>Chords<select class="sel1" id="lch">${CHORDS.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select></label><label>Length<select class="sel1" id="lbars">${[4, 8, 16].map(n => `<option value="${n}">${n} bars</option>`).join('')}</select></label></div><p>Loops share the song’s key, chords and tempo, so any of them fit together.</p>`, { cls: 'page loops', onClose: () => play.stop() });
  const q = x => s.querySelector(x), chords = () => (CHORDS.find(c => c[0] === S.song.chords) || CHORDS[0])[2], notes = l => l[2](S.song.key || 0, chords());
  q('#lkey').value = S.song.key || 0; q('#lch').value = (CHORDS.find(c => c[0] === S.song.chords) || CHORDS[0])[0]; q('#lbars').value = mem.bars;
  const list = () => { s.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('on', +b.dataset.tab === mem.tab); b.setAttribute('aria-pressed', +b.dataset.tab === mem.tab); });
    q('#llist').innerHTML = LOOPS[mem.tab][1].map((l, i) => `<div class="loop ${on === l ? 'on' : ''}" style="--k:var(--k${[0, 1, 3, 4][i % 4]})"><button class="hear" data-hear="${i}" aria-pressed="${on === l}">${on === l ? I.stop : I.play}<span><b>${l[0]}</b>${instOf(l[1]).name}</span></button><button class="soft" data-put="${i}">Add</button></div>`).join(''); };
  s.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { mem.tab = +b.dataset.tab; list(); q('#llist').scrollTop = 0; }
    else if (b.dataset.hear) { const l = LOOPS[mem.tab][1][b.dataset.hear]; if (on === l) { on = null; play.stop(); } else { on = l; play.start(() => ({ inst: l[1], beats: 16, notes: notes(l) })).catch(() => { on = null; list(); ui.toast('Couldn’t load that sound. Check your connection.'); }); } list(); }
    else if (b.dataset.put) { const l = LOOPS[mem.tab][1][b.dataset.put]; play.stop(); on = null; list(); b.disabled = true; const at = barAt(); await ui.keep({ inst: l[1], bpm: S.song.bpm, beats: mem.bars * 4, notes: repeat(notes(l), 16, mem.bars * 4) }, at, null, l[0]); engine.pos = at; if (s.isConnected) { list(); ui.toast(`${l[0]} added. Pick another, or close to hear them together.`); } } };
  s.onchange = e => { if (e.target.id === 'lkey') edit(x => { x.key = +e.target.value; }); if (e.target.id === 'lch') edit(x => { x.chords = e.target.value; }); if (e.target.id === 'lbars') mem.bars = +e.target.value; };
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
    <div class="grid2"><label>Kit<select class="sel1" id="dkit">${INST.filter(i => i.drums && i.id !== 'perc').map(i => `<option value="${i.id}">${i.name}</option>`).join('')}</select></label><label>Length<select class="sel1" id="dbars">${[4, 8, 16].map(n => `<option value="${n}">${n} bars</option>`).join('')}</select></label></div>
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
