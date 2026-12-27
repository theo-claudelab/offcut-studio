import { S, bus, on, emit, engine, store, edit, undo, redo, pushUndo, snapshot, changed, use, blankSong, makeTrack, makeClip, addBuffer, buffers, clipById, trackById, songEnd, clamp, uid, computePeaks, colorOf, PEAK_RATE, decode, sliceBuffer, renderSong, toWav, COLORS } from './core.js';
import { I } from './icons.js';
import { initTimeline, frame, view, fit, pop, reveal, showTrack, redraw, zoomTo, fades, LANE } from './timeline.js';
import { openTrimmer, clock } from './trimmer.js';
import { server, checkServer, importLink, importUpload, cutRemote, aiStems, quickStems, UserError } from './api.js';
import { loadDemo } from './demo.js';
import { THEMES, pick, applyTheme, palette, chosen } from './theme.js';
import { openPlayer, openEditor } from './player.js';
import { renderPart, instOf, files } from './instruments.js';
import { home, linkServer, unlinkServer } from './api.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const icons = root => root.querySelectorAll('[data-i]').forEach(i => { i.innerHTML = I[i.dataset.i]; });
icons(document);
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const inClaude = !!window.claude?.use;
let countIn = true;
const touch = matchMedia('(pointer:coarse)').matches;

// ---------- Toast and bottom sheet ----------
let toastT; function toast(msg) { const t = $('#toast'); try { t.hidePopover(); } catch {} t.textContent = msg; try { t.showPopover(); } catch {} clearTimeout(toastT); toastT = setTimeout(() => { try { t.hidePopover(); } catch {} }, 2600 + msg.length * 35); }
const dlg = $('#sheet'); let sheetClosed = null;
function settle() { const f = sheetClosed; sheetClosed = null; f?.(); }
function sheet(html, { onClose, cls = '' } = {}) {
  settle(); const old = $('#body'), body = el('<div id="body"></div>'); body.innerHTML = html; old.replaceWith(body); icons(body); fills(body); sheetClosed = onClose;
  dlg.className = cls; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; dlg.style.transform = ''; if (!body.querySelector('[autofocus]')) dlg.focus(); return body;
}
function closeSheet() { if (!dlg.open || dlg.classList.contains('bye')) return; settle(); dlg.classList.add('bye'); setTimeout(() => { if (dlg.classList.contains('bye')) { dlg.className = ''; dlg.close(); $('#body').innerHTML = ''; } }, calm.matches ? 0 : 190); }
dlg.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); }); dlg.tabIndex = -1;
let downOut = false; dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg && e.clientY < dlg.getBoundingClientRect().top; }); dlg.addEventListener('click', e => { if (downOut && e.target === dlg) closeSheet(); });
{ const gr = $('.grab'); let y0 = null; gr.onpointerdown = e => { y0 = e.clientY; gr.setPointerCapture(e.pointerId); }; gr.onpointermove = e => { if (y0 !== null) dlg.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; }; gr.onpointerup = gr.onpointercancel = e => { if (y0 !== null && e.clientY - y0 > 70) closeSheet(); dlg.style.transform = ''; y0 = null; }; }
const fill = r => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%');
const fills = root => root.querySelectorAll('input[type=range]').forEach(fill);
const slider = (key, label, min, max, step, val, text) => `<label class="sl"><span>${label}</span><input type="range" id="f-${key}" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${text}</output></label>`;
const pct = v => Math.round(v * 100) + '%', secs = v => v < 0.05 ? 'None' : v.toFixed(1) + ' s', db = v => +v === 0 ? 'Flat' : (v > 0 ? '+' : '') + v + ' dB', side = v => Math.abs(v) < 0.04 ? 'Centre' : (v < 0 ? 'Left ' : 'Right ') + Math.round(Math.abs(v) * 100);
// Sliders change things live and become one undo step when let go.
function bindSliders(root, apply, text) {
  let before = null;
  root.addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; before ??= snapshot(); fill(e.target); apply(k, +e.target.value, e.target); e.target.nextElementSibling.textContent = text(k, +e.target.value); redraw(); });
  root.addEventListener('change', e => { if (e.target.dataset.k && before) { pushUndo(before); before = null; } });
}
function working(title, note, onStop) {
  const ctl = new AbortController(), s = sheet(`<div class="work"><canvas aria-hidden="true"></canvas><h2></h2><b>0%</b><p id="stage-note" role="status"></p><button class="soft">Stop</button></div>`, { onClose: () => { ctl.abort(); cancelAnimationFrame(raf); } });
  s.querySelector('h2').textContent = title; s.querySelector('p').textContent = note; s.querySelector('button').onclick = () => { closeSheet(); onStop?.(); };
  let raf = 0, p = 0, shown = 0; const cv = s.querySelector('canvas'), g = cv.getContext('2d'), r = devicePixelRatio || 1;
  // One tangled wave slowly combs out into six coloured ones as the work gets done.
  const loop = t => { raf = calm.matches ? 0 : requestAnimationFrame(loop); if (!cv.isConnected) return cancelAnimationFrame(raf); const W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * r) { cv.width = W * r; cv.height = H * r; } shown += (p - shown) * 0.05; if (calm.matches) shown = p; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) { g.strokeStyle = COLORS[i]; g.beginPath(); for (let x = 6; x <= W - 6; x += 5) { const u = x / W, open = clamp((shown * 1.25 - u) * 5, 0, 1), e = open * open * (3 - 2 * open), y = H / 2 + (i - 2.5) * H * 0.155 * e + Math.sin(u * (9 + i * 2.3) + t / (260 + i * 45) + i * 1.7) * (H * 0.26 * (1 - e) + 5) * Math.sin(Math.PI * u); x === 6 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); } };
  raf = requestAnimationFrame(loop);
  return { signal: ctl.signal, set(v, msg) { p = v; const b = s.querySelector('b'); if (b) b.textContent = Math.round(v * 100) + '%'; if (msg) s.querySelector('p').textContent = msg; if (calm.matches) loop(0); } };
}
const oops = e => { if (e?.name === 'AbortError') return; console.error(e); return e instanceof UserError ? e.message : 'Something went wrong. Please try again.'; };

// ---------- Adding sounds ----------
const SERVER_NOTE = inClaude ? 'Links need the Offcut studio server, which this preview doesn’t have. Until you run it, save the video to your phone and open it here as a file.' : 'Links need a studio server. Link yours, or open a video saved on your phone.';
function addSheet() {
  const s = sheet(`<h2>Add a sound</h2>
    <button class="pick" style="--k:var(--k0)" data-add="link"><i data-i="link"></i><span><b>Paste a link</b>YouTube, TikTok, Instagram, SoundCloud</span></button>
    <button class="pick" style="--k:var(--k1)" data-add="play"><i data-i="piano"></i><span><b>Play an instrument</b>Piano, guitar, drums and more</span></button>
    <button class="pick" style="--k:var(--k3)" data-add="file"><i data-i="film"></i><span><b>Open a file</b>Video or audio from your phone</span></button>
    <button class="pick" style="--k:var(--k4)" data-add="mic"><i data-i="mic"></i><span><b>Record your voice</b>Lands on its own track</span></button>`);
  s.onclick = e => { const b = e.target.closest('[data-add]'); if (b) add(b.dataset.add); };
}
function add(kind) { if (kind === 'play') openPlayer(playUI); if (kind === 'link') linkSheet(); if (kind === 'file') $('#file').click(); if (kind === 'mic') { closeSheet(); setTimeout(record, 200); } }
async function linkSheet(url = '', error = '') {
  const s = sheet(`<h2>Paste a link</h2><input id="url" type="url" inputmode="url" autocomplete="off" placeholder="https://…" aria-label="Link to a video or song" autofocus><p class="err" role="alert"></p><button class="go">Get the sound</button><p>You’ll choose which pieces to keep next. Use sounds you have the right to use.</p>`);
  const i = s.querySelector('input'), go = s.querySelector('.go'), err = s.querySelector('.err'); i.value = url; err.textContent = error; err.hidden = !error; i.focus();
  const run = async () => {
    const m = i.value.match(/https?:\/\/\S+/) || (/^[\w-]+(\.[\w-]+)+\/\S+/.test(i.value.trim()) && ['https://' + i.value.trim()]);
    if (!m) { err.hidden = false; err.textContent = 'That doesn’t look like a link. Copy it from the video’s Share button.'; return; }
    getLink(m[0]);
  };
  go.onclick = run; i.onkeydown = e => { if (e.key === 'Enter') run(); }; i.oninput = () => { err.hidden = true; };
  if (!server.on) await checkServer(); if (!server.links && s.isConnected) { err.hidden = false; err.textContent = server.locked ? 'Your server has restarted or needs its code. Link it again with the code it shows now.' : SERVER_NOTE; i.oninput = null; go.textContent = 'Open a file instead'; go.onclick = () => $('#file').click(); i.onkeydown = null; if (!inClaude) { const l = el('<button class="go">Link a server</button>'); l.onclick = () => serverSheet('', () => linkSheet(i.value)); go.className = 'soft'; go.before(l); } }
}
async function getLink(url) {
  const w = working('Getting the sound', 'Finding the video');
  try { const src = await importLink(url, w.set, w.signal); if (!w.signal.aborted) trim(src); } catch (e) { const m = oops(e); if (m && !w.signal.aborted) linkSheet(url, m); }
}
const nice = n => n.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Sound';
const mediaInfo = url => new Promise(ok => { const v = document.createElement('video'); v.preload = 'metadata'; const t = setTimeout(() => ok({}), 5000); v.onloadedmetadata = () => { clearTimeout(t); ok({ duration: isFinite(v.duration) ? v.duration : 0, video: v.videoWidth > 0 }); }; v.onerror = () => { clearTimeout(t); ok({}); }; v.src = url; });
async function readFile(file, w) {
  const title = nice(file.name), url = URL.createObjectURL(file), info = await mediaInfo(url);
  if ((info.duration || 0) > 15 * 60) { if (!server.checked || !server.on) await checkServer(); if (server.on) { URL.revokeObjectURL(url); return importUpload(file, title, w.set, w.signal); } }
  w.set(0.3, 'Reading the sound');
  try {
    const b = await decode(await file.arrayBuffer()); if (!b.length) throw 0; w.set(0.9, 'Drawing the wave');
    return { kind: 'local', title, duration: b.duration, video: !!info.video, url, buffer: b, peaks: computePeaks(b), peakRate: PEAK_RATE };
  } catch {
    URL.revokeObjectURL(url); if (!server.on) await checkServer(); if (server.on) return importUpload(file, title, w.set, w.signal);
    throw new UserError(`This browser couldn’t read the sound in “${file.name}”. Try an MP3, M4A, WAV or MP4.`);
  }
}
async function openFiles(files) {
  files = [...files]; if (!files.length) return; const w = working(files.length > 1 ? 'Opening your files' : 'Opening your file', 'Reading the sound'); const got = [], bad = [];
  for (const f of files) { try { got.push(await readFile(f, w)); } catch (e) { if (w.signal.aborted) return; bad.push(oops(e)); } if (w.signal.aborted) return; }
  if (bad.length) toast(bad[0]); if (!got.length) return closeSheet();
  if (got.length === 1) return trim(got[0]);
  try { // several at once: one track each, trim them on the timeline
    const items = []; for (const s of got) items.push({ name: s.title, buffer: s.buffer || await cutRemote(s.id, 0, s.duration) });
    got.forEach(s => s.kind === 'local' && URL.revokeObjectURL(s.url)); place(items, true); closeSheet();
  } catch (e) { closeSheet(); toast(oops(e)); }
}
function trim(src) {
  openTrimmer(src, { sheet, toast, onAdd: async (parts, apart) => {
    const items = []; for (const [i, p] of parts.entries()) items.push({ name: src.title.slice(0, 40) + (parts.length > 1 ? ` ${i + 1}` : ''), buffer: src.kind === 'local' ? sliceBuffer(src.buffer, p.a, p.b - p.a) : await cutRemote(src.id, p.a, p.b) });
    place(items, apart); closeSheet();
  } });
}
function place(items, apart) {
  const wasEmpty = !S.song.clips.length, at0 = wasEmpty ? 0 : engine.now(), ids = []; let at = at0, t = null;
  edit(song => { for (const it of items) { if (!t || apart) { t = makeTrack(it.name); song.tracks.push(t); at = at0; } const c = makeClip(t.id, addBuffer(it.buffer), { name: it.name, start: at }); song.clips.push(c); ids.push(c.id); at += c.dur; } });
  S.selected = ids[0]; emit('select'); if (wasEmpty) fit(); else { if (songEnd() * view.pps > innerWidth * 6) fit(); reveal(at0); showTrack(t.id); } pop(ids);
}

// ---------- Recording ----------
async function record() {
  if (engine.rec) return stopRec(); if (recording) return; recording = true;
  let stream; try { engine.pause(); stream = await engine.openMic(); } catch (e) {
    recording = false; console.warn(e);
    return toast(e.name === 'Insecure' ? 'Recording needs a secure (https) address. The README shows how to get one.' : e.name === 'NotFoundError' ? 'No microphone was found.' : inClaude ? 'The microphone isn’t available here. In the Claude mobile app, open this page in your phone’s browser instead.' : 'The microphone is blocked. Allow it for this site in your browser settings, then tap Record again.');
  }
  const at = engine.pos; let t = S.song.tracks.find(t => t.voice && !S.song.clips.some(c => c.track === t.id && c.start + c.dur > at)); recBefore = snapshot();
  if (!t) { const n = S.song.tracks.filter(t => t.voice).length; t = makeTrack(n ? `Voice ${n + 1}` : 'Voice', { voice: true }); S.song.tracks.push(t); emit('change'); }
  S.selected = null; emit('select'); showTrack(t.id); reveal(at); view.follow = true;
  const rec = engine.startRecording(stream, countIn); rec.track = t.id; stream.getAudioTracks()[0].onended = () => engine.rec === rec && stopRec();
  if (countIn) { const spb = 60 / S.song.bpm; for (let i = 0; i < 4; i++) setTimeout(() => { if (engine.rec === rec) $('#count').innerHTML = `<b>${4 - i}</b>`; }, i * spb * 1000 + 100); setTimeout(() => { if (engine.rec === rec || !engine.rec) $('#count').innerHTML = ''; }, spb * 4000 + 100); }
}
let recording = false, recBefore = null;
function stopRec() {
  const track = engine.rec.track, take = engine.stopRecording(); recording = false; $('#count').innerHTML = '';
  if (!take) { S.song = JSON.parse(recBefore); changed(); return toast('That was too short to keep. Tap Record and try again.'); }
  const n = S.song.clips.filter(c => trackById(c.track)?.voice).length + 1, c = makeClip(track, addBuffer(take.buffer), { name: `Take ${n}`, start: take.at });
  S.song.clips.push(c); pushUndo(recBefore); S.selected = c.id; emit('select'); pop([c.id]); navigator.vibrate?.(20);
  let top = 0; const d = take.buffer.getChannelData(0); for (let i = 0; i < d.length; i += 7) top = Math.max(top, Math.abs(d[i])); if (top < 0.01) toast('That take is nearly silent. Check your microphone.');
}

// ---------- Clip tools ----------
const sel = () => clipById(S.selected);
const TOOLS = [['grid', 'Notes', 'notes'], ['split', 'Split', 'split'], ['stems', 'Stems', 'stems'], ['tune', 'Adjust', 'adjust'], ['copy', 'Copy', 'copy'], ['trash', 'Delete', 'del']];
$('#clipbar').innerHTML = TOOLS.map(([i, n, a]) => `<button data-a="${a}">${I[i]}${n}</button>`).join('');
const act = {
  notes() { openEditor(playUI, S.selected); },
  split() { const c = sel(), t = engine.now(), at = t - c.start; if (at < 0.05 || at > c.dur - 0.05) return toast('Move the white line over this clip, to where you want the cut.');
    let id; edit(s => { const b = { ...c, id: uid(), start: t, off: c.off + at * c.rate, dur: c.dur - at, fadeIn: 0 }; c.dur = at; c.fadeOut = 0; fades(c); fades(b); s.clips.push(b); id = b.id; }); S.selected = id; emit('select'); pop([id]); navigator.vibrate?.(15); },
  copy() { const c = sel(); let id; edit(s => { let at = c.start + c.dur; const same = s.clips.filter(x => x.track === c.track && x !== c).sort((a, b) => a.start - b.start); for (const o of same) if (at < o.start + o.dur - 0.01 && at + c.dur > o.start + 0.01) at = o.start + o.dur; const n = { ...c, id: uid(), start: at }; s.clips.push(n); id = n.id; }); S.selected = id; emit('select'); reveal(clipById(id).start); pop([id]); },
  del() { const id = S.selected; edit(s => { s.clips = s.clips.filter(c => c.id !== id); }); S.selected = null; emit('select'); },
  adjust() {
    const c = sel(), s = sheet(`<h2>Adjust clip</h2><input type="text" id="cname" maxlength="60" aria-label="Clip name">
      ${slider('gain', 'Volume', 0, 2, 0.01, c.gain, pct(c.gain))}${slider('fadeIn', 'Fade in', 0, Math.min(10, c.dur / 2).toFixed(2), 0.05, c.fadeIn, secs(c.fadeIn))}${slider('fadeOut', 'Fade out', 0, Math.min(10, c.dur / 2).toFixed(2), 0.05, c.fadeOut, secs(c.fadeOut))}${slider('rate', 'Speed', 0.5, 2, 0.01, c.rate, c.rate.toFixed(2) + '×')}
      <p>Speed also shifts the pitch, like a record player.</p><div class="row"><button class="soft grow" id="rev">Play backwards</button><button class="soft grow ${c.muted ? 'on' : ''}" id="off">${c.muted ? 'Turn clip on' : 'Turn clip off'}</button></div>`);
    const live = () => clipById(c.id); s.querySelector('#cname').value = c.name; s.querySelector('#cname').onchange = e => edit(() => { live().name = e.target.value.trim() || 'Clip'; });
    bindSliders(s, (k, v) => { const c = live(); if (!c) return; if (k === 'rate') { c.dur = c.dur * c.rate / v; c.rate = v; fades(c); } else c[k] = v; }, (k, v) => k === 'gain' ? pct(v) : k === 'rate' ? v.toFixed(2) + '×' : secs(v));
    s.querySelector('#rev').onclick = () => { const c = live(), b = buffers.get(c.buf), r = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate }); for (let i = 0; i < b.numberOfChannels; i++) r.copyToChannel(b.getChannelData(i).slice().reverse(), i); const id = addBuffer(r); edit(() => { c.off = Math.max(0, b.duration - c.off - c.dur * c.rate); c.buf = id; delete c.part; [c.fadeIn, c.fadeOut] = [c.fadeOut, c.fadeIn]; }); pop([c.id]); closeSheet(); };
    s.querySelector('#off').onclick = () => { edit(() => { live().muted = !live().muted; }); closeSheet(); };
  },
  stems: () => stemSheet(),
};
$('#clipbar').onclick = e => { const b = e.target.closest('button'); if (b && sel()) act[b.dataset.a](); };

// ---------- Stem splitter ----------
const playUI = { sheet, close: closeSheet, toast, countIn: () => countIn, keep: keepPart };
// Turns played or drawn notes into a clip. The notes stay with it, so it can be edited later.
async function keepPart(part, at, clipId) {
  try {
    const b = await renderPart(part), secs = part.beats * 60 / part.bpm, old = clipId && clipById(clipId); let id = clipId;
    if (old) edit(() => { const grew = Math.abs(old.dur * old.rate - old.part.beats * 60 / old.part.bpm) < 0.05; old.buf = addBuffer(b); if (old.part.inst !== part.inst) old.name = instOf(part.inst).name; old.part = part; old.dur = grew ? secs / old.rate : Math.min(old.dur, Math.max(0.05, (b.duration - old.off) / old.rate)); if (old.off >= b.duration) { old.off = 0; old.dur = secs / old.rate; } fades(old); });
    else edit(song => { const name = instOf(part.inst).name; let t = song.tracks.find(t => t.inst === part.inst && !song.clips.some(c => c.track === t.id && c.start < at + secs - 0.01 && c.start + c.dur > at + 0.01)); if (!t) { t = makeTrack(name, { inst: part.inst }); song.tracks.push(t); } const c = makeClip(t.id, addBuffer(b), { name, start: at, dur: secs, part }); song.clips.push(c); id = c.id; });
    engine.pos = clipById(id).start; emit('seek'); S.selected = id; emit('select'); showTrack(clipById(id).track); if (songEnd() * view.pps > innerWidth * 6) fit(); reveal(clipById(id).start); pop([id]);
  } catch (e) { console.error(e); toast('Couldn’t turn those notes into sound. Check your connection and try again.'); }
}
const PARTS = [['vocals', 'Vocals'], ['drums', 'Drums'], ['bass', 'Bass'], ['guitar', 'Guitar'], ['piano', 'Piano'], ['other', 'The rest']];
async function stemSheet() {
  const c = sel(); let ai = server.stems, keep = new Set(), join = false;
  const s = sheet(`<h2>Pull the song apart</h2><div class="seg" id="how" aria-label="Splitter"><button data-m="ai">AI, 6 parts</button><button data-m="quick">Quick, 4 parts</button></div><p id="why"></p>
    <div class="row wrap"><button class="soft" data-pre="all">Every part</button><button class="soft" data-pre="novox">Remove vocals</button><button class="soft" data-pre="vox">Only vocals</button></div>
    <p>Tap the parts you want to keep.</p><div class="stems">${PARTS.map(([k, n], i) => `<button data-s="${k}" style="--k:${COLORS[i]}">${I[k]}${n}</button>`).join('')}</div>
    <div class="seg" id="join"><button>A track for each</button><button>Mixed into one</button></div><button class="go"></button>`);
  const names = () => ai ? PARTS.map(p => p[0]) : ['vocals', 'drums', 'bass', 'other'];
  const preset = p => { keep = new Set(names().filter(n => p === 'all' || (p === 'vox') === (n === 'vocals'))); join = p === 'novox'; };
  preset('all');
  const ui = () => {
    s.querySelectorAll('#how button').forEach(b => b.classList.toggle('on', (b.dataset.m === 'ai') === ai)); s.querySelectorAll('#join button').forEach((b, i) => b.classList.toggle('on', !!i === join)); s.querySelector('#join').hidden = keep.size < 2;
    s.querySelector('#why').textContent = ai ? 'Cleanest result. Runs on your studio server and can take a few minutes.' : 'Runs on this device in seconds, but it’s rough: expect some bleed between parts. Works best on stereo songs. Guitar and piano need AI.';
    s.querySelectorAll('.stems button').forEach(b => { const k = b.dataset.s; b.classList.toggle('on', keep.has(k)); b.setAttribute('aria-pressed', keep.has(k)); b.disabled = !names().includes(k); });
    const go = s.querySelector('.go'), gone = names().filter(n => !keep.has(n)); go.disabled = !keep.size; const label = Object.fromEntries(PARTS);
    go.textContent = !keep.size ? 'Pick at least one part' : !gone.length ? (join ? 'Mix all parts' : `Split into ${keep.size} tracks`) : keep.size === 1 ? `Keep only ${label[[...keep][0]].toLowerCase()}` : gone.length === 1 ? `Remove ${label[gone[0]].toLowerCase()}` : `Keep ${keep.size} parts`;
  };
  s.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { if (b.dataset.m === 'ai' && !server.stems) { await checkServer(); if (!server.stems) return inClaude ? toast('AI splitting needs the Offcut studio server, which this preview doesn’t have.') : serverSheet('', () => stemSheet()); } ai = b.dataset.m === 'ai'; preset('all'); }
    else if (b.dataset.pre) preset(b.dataset.pre); else if (b.dataset.s) keep.has(b.dataset.s) ? keep.delete(b.dataset.s) : keep.add(b.dataset.s);
    else if (b.parentElement.id === 'join') join = b === b.parentElement.children[1]; else if (b.classList.contains('go')) return splitStems(c.id, ai, PARTS.map(p => p[0]).filter(k => keep.has(k)), join && keep.size > 1);
    ui();
  };
  ui(); if (!server.on) { await checkServer(); if (server.stems && s.isConnected && !ai) { ai = true; preset('all'); ui(); } }
}
async function splitStems(id, ai, keep, join) {
  const c = clipById(id), piece = sliceBuffer(buffers.get(c.buf), c.off, c.dur * c.rate);
  if (piece.duration > (ai ? 12 : 8) * 60) return toast(`That clip is too long to split. Trim it to under ${ai ? 12 : 8} minutes first.`);
  engine.pause(); const w = working('Pulling the song apart', 'Getting ready');
  try {
    const got = ai ? await aiStems(piece, keep, w.set, w.signal) : await quickStems(piece, w.set, w.signal); if (w.signal.aborted) return;
    const label = Object.fromEntries(PARTS); let items = keep.map(k => ({ name: label[k], buffer: got[k], ci: PARTS.findIndex(p => p[0] === k) }));
    if (join) { const f = items[0].buffer, m = new AudioBuffer({ length: f.length, numberOfChannels: 2, sampleRate: f.sampleRate }); for (let ch = 0; ch < 2; ch++) { const d = m.getChannelData(ch); for (const it of items) { const x = it.buffer.getChannelData(Math.min(ch, it.buffer.numberOfChannels - 1)); for (let i = 0; i < d.length && i < x.length; i++) d[i] += x[i]; } } items = [{ name: keep.includes('vocals') ? c.name + ' remix' : c.name + ' instrumental', buffer: m }]; }
    const ids = []; edit(song => {
      const src = clipById(id), i = song.tracks.findIndex(t => t.id === src.track), base = song.tracks[i]; src.muted = true;
      items.forEach((it, k) => { const t = makeTrack(it.name, { vol: base.vol, pan: base.pan, fx: { ...base.fx }, ...(it.ci !== undefined && { ci: it.ci }) }); song.tracks.splice(i + 1 + k, 0, t); const n = { ...src, id: uid(), track: t.id, name: it.name, muted: false, buf: addBuffer(it.buffer), off: 0 }; delete n.part; n.dur = Math.min(src.dur, it.buffer.duration / src.rate); song.clips.push(n); ids.push(n.id); });
    });
    closeSheet(); S.selected = ids[0]; emit('select'); showTrack(clipById(ids.at(-1)).track); pop(ids); toast('Done. The original is turned off, not deleted.');
  } catch (e) { const m = oops(e); if (m && !w.signal.aborted) { closeSheet(); toast(m); } }
}

// ---------- Mixer ----------
function mixer(openId) {
  if (!S.song.tracks.length) return toast('Add a sound first, then mix it here.');
  const s = sheet(''); let open = openId;
  const ui = () => { s.innerHTML = '<h2>Mixer</h2>' + S.song.tracks.map(t => `<section class="tr" data-t="${t.id}" style="--c:${colorOf(t)}"><div class="row"><span class="dot"></span><b class="grow"></b><div class="ms row" style="gap:6px"><button class="m ${t.mute ? 'on' : ''}" aria-pressed="${t.mute}" aria-label="Mute">M</button><button class="s ${t.solo ? 'on' : ''}" aria-pressed="${t.solo}" aria-label="Solo">S</button></div><button class="soft fx ${open === t.id ? 'on' : ''}" aria-expanded="${open === t.id}">Effects</button></div>
      ${slider('vol', 'Volume', 0, 1.2, 0.01, t.vol, pct(t.vol))}${open === t.id ? slider('pan', 'Left/right', -1, 1, 0.02, t.pan, side(t.pan)) + slider('reverb', 'Reverb', 0, 1, 0.01, t.fx.reverb, pct(t.fx.reverb)) + slider('echo', 'Echo', 0, 1, 0.01, t.fx.echo, pct(t.fx.echo)) + slider('low', 'Bass', -15, 15, 1, t.fx.low, db(t.fx.low)) + slider('mid', 'Middle', -15, 15, 1, t.fx.mid, db(t.fx.mid)) + slider('high', 'Treble', -15, 15, 1, t.fx.high, db(t.fx.high)) + `<div class="dots" role="group" aria-label="Track color">${COLORS.map((c, i) => `<button data-ci="${i}" style="--k:${c}" class="${i === t.ci % 8 ? 'on' : ''}" aria-label="Color ${i + 1}"></button>`).join('')}</div><div class="row"><input type="text" class="tn" maxlength="40" aria-label="Track name"><button class="soft del">Delete track</button></div>` : ''}</section>`).join('');
    s.querySelectorAll('.tr').forEach(r => { const t = trackById(r.dataset.t); r.querySelector('b').textContent = t.name; r.querySelectorAll('input').forEach(i => { i.id = ''; i.style.setProperty('--c', colorOf(t)); }); const n = r.querySelector('.tn'); if (n) n.value = t.name; }); fills(s); };
  ui(); if (openId) s.querySelector(`[data-t="${openId}"]`)?.scrollIntoView({ block: 'nearest' });
  bindSliders(s, (k, v, i) => { const t = trackById(i.closest('.tr').dataset.t); if (k in t.fx) t.fx[k] = v; else t[k] = v; engine.applyMix(); }, (k, v) => k === 'pan' ? side(v) : ['low', 'mid', 'high'].includes(k) ? db(v) : pct(v));
  s.addEventListener('change', e => { if (e.target.classList.contains('tn')) { const t = trackById(e.target.closest('.tr').dataset.t); edit(() => { t.name = e.target.value.trim() || 'Track'; }); ui(); } });
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; const id = b.closest('.tr').dataset.t, t = trackById(id);
    if (b.dataset.ci) edit(() => { t.ci = +b.dataset.ci; }); else if (b.classList.contains('m')) edit(() => { t.mute = !t.mute; }); else if (b.classList.contains('s')) edit(() => { t.solo = !t.solo; }); else if (b.classList.contains('fx')) open = open === id ? null : id;
    else if (b.classList.contains('del')) { edit(x => { x.tracks = x.tracks.filter(y => y.id !== id); x.clips = x.clips.filter(c => c.track !== id); }); emit('select'); if (!S.song.tracks.length) return closeSheet(); toast('Track deleted. Undo brings it back.'); } ui(); };
}

// ---------- Tempo, songs, export ----------
function tempo() {
  const s = sheet(`<h2>Tempo</h2>${slider('bpm', 'Speed', 50, 200, 1, S.song.bpm, S.song.bpm + ' bpm')}<button class="soft" id="tap">Tap along to find it</button><div class="row"><button class="soft grow ${engine.metro ? 'on' : ''}" id="metro" aria-pressed="${engine.metro}">Click track</button><button class="soft grow ${countIn ? 'on' : ''}" id="ci" aria-pressed="${countIn}">Count in before recording</button></div><p>Tempo sets the grid that clips snap to. It doesn’t change how they sound.</p>`);
  const r = s.querySelector('input'); bindSliders(s, (k, v) => { S.song.bpm = v; $('#bpm').textContent = v; }, (k, v) => v + ' bpm'); let taps = [];
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'metro') { engine.metro = !engine.metro; b.classList.toggle('on', engine.metro); b.setAttribute('aria-pressed', engine.metro); } if (b.id === 'ci') { countIn = !countIn; b.classList.toggle('on', countIn); b.setAttribute('aria-pressed', countIn); }
    if (b.id === 'tap') { const n = performance.now(); if (taps.length && n - taps.at(-1) > 2000) taps = []; taps.push(n); taps = taps.slice(-9); if (taps.length > 2) { r.value = Math.round(60000 / ((n - taps[0]) / (taps.length - 1))); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); } b.textContent = taps.length < 3 ? 'Keep tapping…' : `${S.song.bpm} bpm. Keep going to fine-tune`; } };
}
async function songs() {
  await store.save(); const list = await store.list(), s = sheet(`<h2>Your songs</h2><input type="text" id="sname" maxlength="60" aria-label="Name of this song"><button class="go">New song</button><div id="slist" style="display:grid;gap:10px"></div><p>Songs are saved in this browser, on this device only.</p>`);
  const n = s.querySelector('#sname'); n.value = S.song.name; n.onchange = () => edit(x => { x.name = n.value.trim() || 'Untitled song'; delete x.demo; });
  s.querySelector('.go').onclick = () => { try { localStorage.setItem('offcut-seen', 1); } catch {} use(blankSong()); fit(); closeSheet(); };
  for (const x of list) { if (x.id === S.song.id) continue; const f = el(`<div class="file"><button class="grow"><b></b><small></small></button><button class="ic" aria-label="Delete song">${I.trash}</button></div>`); f.querySelector('b').textContent = x.name; f.querySelector('small').textContent = `${x.tracks.length} track${x.tracks.length === 1 ? '' : 's'}, ${new Date(x.touched).toLocaleDateString()}`;
    f.children[0].onclick = async () => { await store.open(x.id); fit(); closeSheet(); }; let sure = false; f.children[1].onclick = async e => { if (!sure) { sure = true; f.querySelector('small').textContent = 'Tap the bin again to delete for good'; return; } await store.remove(x.id); f.remove(); }; s.querySelector('#slist').append(f); }
}
function exportSheet() {
  if (!S.song.clips.some(c => !c.muted)) return toast('Add a sound first, then export it.'); let mp3 = true;
  const s = sheet(`<h2>Export your song</h2><div class="seg"><button class="on">MP3, small</button><button>WAV, full quality</button></div><button class="go">Make the file</button>`);
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.className === 'go') return makeFile(mp3); mp3 = b === b.parentElement.children[0]; [...b.parentElement.children].forEach(x => x.classList.toggle('on', x === b)); };
}
async function makeFile(mp3) {
  engine.pause(); const w = working('Making your song', 'Mixing everything together');
  try {
    const b = await renderSong(S.song, p => w.set(p * 0.5)); if (w.signal.aborted) return; let blob;
    if (mp3) blob = await new Promise((ok, no) => { const k = new Worker('js/mp3-worker.js'); w.signal.addEventListener('abort', () => { k.terminate(); no(new DOMException('', 'AbortError')); }); k.onerror = no; k.onmessage = ({ data }) => { if (data.blob) { k.terminate(); ok(data.blob); } else w.set(0.5 + data.progress / 2, 'Squeezing it into an MP3'); }; const l = b.getChannelData(0).slice(), r = b.getChannelData(1).slice(); k.postMessage({ left: l, right: r, rate: b.sampleRate, kbps: 256 }, [l.buffer, r.buffer]); });
    else blob = toWav(b);
    done(blob, (S.song.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'song') + (mp3 ? '.mp3' : '.wav'));
  } catch (e) { const m = oops(e); if (m) { closeSheet(); toast(m); } }
}
function done(blob, name) {
  const url = URL.createObjectURL(blob), file = new File([blob], name, { type: blob.type }), canShare = !inClaude && navigator.canShare?.({ files: [file] });
  const s = sheet(`<h2>It’s ready</h2><audio controls></audio><button class="go">Save ${name.endsWith('mp3') ? 'MP3' : 'WAV'} (${(blob.size / 1e6).toFixed(1)} MB)</button>${canShare ? '<button class="soft" id="share">Share</button>' : ''}`, { onClose: () => setTimeout(() => URL.revokeObjectURL(url), 60000) }); s.querySelector('audio').src = url;
  s.querySelector('.go').onclick = async () => { if (inClaude) { try { const d = await claude.use('downloads'); if (!d) return toast('Saving files isn’t available in this view.'); await d.save({ filename: name, data: blob }); } catch { toast('The file wasn’t saved.'); } } else { const a = el('<a></a>'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); } };
  if (canShare) s.querySelector('#share').onclick = () => navigator.share({ files: [file], title: S.song.name }).catch(() => {});
}

// ---------- Look, install, server ----------
const standalone = matchMedia('(display-mode:standalone)').matches || navigator.standalone, iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installer = null; const canInstall = () => !standalone && !inClaude && isSecureContext;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; strip(); }); addEventListener('appinstalled', () => { installer = null; $('#install').hidden = true; toast('Offcut is on your home screen.'); });
function strip() { let no = false; try { no = localStorage.getItem('offcut-noinstall'); } catch {} $('#install').hidden = no || !canInstall() || !(installer || (iOS && touch)); }
async function install() {
  if (installer) { const i = installer; installer = null; i.prompt(); await i.userChoice; return strip(); }
  sheet(iOS ? `<h2>Put Offcut on your home screen</h2><ol class="steps"><li><i data-i="share"></i><span>Tap <b>Share</b> in your browser. It may be behind the ••• button.</span></li><li><i data-i="plus"></i><span>Scroll down and tap <b>Add to Home Screen</b>.</span></li><li><i data-i="phone"></i><span>Tap <b>Add</b>, then open Offcut from your home screen.</span></li></ol><p>Songs you’ve started here stay in the browser. The home screen app keeps its own.</p>` : `<h2>Install Offcut</h2><p>Open your browser’s menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>`);
}
$('#install').onclick = e => { if (e.target.closest('.no')) { try { localStorage.setItem('offcut-noinstall', 1); } catch {} $('#install').hidden = true; } else if (e.target.closest('button')) install(); };
const where = () => (home() || location.origin).replace(/^https?:\/\//, '');
function serverSheet(address = '', then) {
  const s = sheet(`<h2>Link your server</h2><p>Type the address and code from the window where the server is running.</p>
    <label class="field">Address<input type="text" id="srv" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="something.trycloudflare.com"></label>
    <label class="field">Code<input type="text" id="srvcode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="ABCD-2345"></label>
    <p class="err" role="alert" hidden></p><button class="go">Link</button>
    <a class="soft guide" href="server.html" target="_blank" rel="noopener">Set up your own server</a>${server.on ? '<button class="soft" id="unlink">Unlink</button>' : ''}`);
  const f = s.querySelector('#srv'), c = s.querySelector('#srvcode'), err = s.querySelector('.err'), go = s.querySelector('.go'), no = m => { err.textContent = m; err.hidden = false; };
  f.value = address || home() || (server.on || server.locked ? location.origin : ''); (f.value ? c : f).focus();
  c.oninput = () => { err.hidden = true; const v = c.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), end = c.selectionStart === c.value.length; if (end) c.value = v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v; }; f.oninput = () => { err.hidden = true; };
  const run = async () => {
    let u = f.value.trim(); if (!u) return f.focus(), no('Type the address first.'); if (!/^https?:\/\//.test(u)) u = (/^(localhost|127\.)/.test(u) ? 'http://' : 'https://') + u;
    try { u = new URL(u).origin; } catch { return no('That doesn’t look like an address.'); }
    if (u.startsWith('http:') && location.protocol === 'https:' && !/\/\/(localhost|127\.0\.0\.1)(:|$)/.test(u)) return no('Use the address that starts with https.');
    if (!c.value.trim()) return c.focus(), no('Type the code too.');
    go.disabled = true; go.textContent = 'Linking…';
    try { await linkServer(u === location.origin ? '' : u, c.value); if (!s.isConnected) return; if (then) then(); else closeSheet(); toast('Linked. Links and AI splitting are on.'); }
    catch (e) { no(oops(e)); go.disabled = false; go.textContent = 'Link'; }
  };
  go.onclick = run; f.onkeydown = e => { if (e.key === 'Enter') c.focus(); }; c.onkeydown = e => { if (e.key === 'Enter') run(); };
  if (s.querySelector('#unlink')) s.querySelector('#unlink').onclick = () => { unlinkServer(); closeSheet(); toast('Unlinked.'); };
}
function recolor() { applyTheme(true); heads(); status(); redraw(); }
function look() {
  const demo = p => `--a:${p.bg};--b:${p.up};--t:${p.ink}`;
  const s = sheet(`<h2>Make it yours</h2><div class="themes">${THEMES.map(t => `<button data-t="${t.id}" style="${demo(palette(t))}"><span class="mini">${[[5, 60, 0], [22, 70, 1], [0, 46, 3]].map(([x, w, c]) => `<u style="margin-left:${x}%;width:${w}%;background:${t.clips[c]}"></u>`).join('')}<em style="background:${t.accent}"></em></span>${t.name}</button>`).join('')}<button data-t="own" class="own"></button></div>
    <div id="mine" class="row"><label class="soft grow">Background<input type="color" id="cbg"></label><label class="soft grow">Buttons<input type="color" id="cac"></label></div>
    ${canInstall() ? '<button class="go" id="inst">Put Offcut on your phone</button>' : ''}
    ${inClaude ? '' : `<h2>Studio server</h2><p id="srvst">${server.on ? `Linked to ${where()}. Links and AI splitting are on.` : 'A free helper you run on a computer. It brings in links and splits songs with AI.'}</p><button class="soft" id="srvgo">${server.on ? 'Change or unlink' : 'Link a server'}</button>`}
    <details><summary>Sound credits</summary><p>Piano, organ, guitars, bass, strings, trumpet and saxophone: <a href="https://github.com/gleitz/midi-js-soundfonts" target="_blank" rel="noopener">FluidR3 GM</a> by Frank Wen, via Benjamin Gleitzman, <a href="https://creativecommons.org/licenses/by/3.0/us/" target="_blank" rel="noopener">CC BY 3.0</a>, a selection with pitches shifted. Drum kit: <a href="https://github.com/sfzinstruments/virtuosity_drums" target="_blank" rel="noopener">Virtuosity Drums</a>, played by Austin McMahon, CC0.</p></details>`);
  const ui = () => { s.querySelectorAll('.themes button').forEach(b => { b.classList.toggle('on', b.dataset.t === pick.id); b.setAttribute('aria-pressed', b.dataset.t === pick.id); }); s.querySelector('#mine').hidden = pick.id !== 'own'; const o = s.querySelector('.own'); const was = pick.id; pick.id = 'own'; const t = chosen(), p = palette(t); pick.id = was; o.style.cssText = demo(p); o.innerHTML = `<span class="mini">${[[5, 60, 0], [22, 70, 1], [0, 46, 3]].map(([x, w, c]) => `<u style="margin-left:${x}%;width:${w}%;background:${t.clips[c]}"></u>`).join('')}<em style="background:${t.accent}"></em></span>Your own`; };
  s.querySelector('#cbg').value = pick.bg; s.querySelector('#cac').value = pick.accent; ui();
  s.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { pick.id = b.dataset.t; recolor(); ui(); } });
  s.querySelector('#cbg').oninput = e => { pick.bg = e.target.value; recolor(); ui(); }; s.querySelector('#cac').oninput = e => { pick.accent = e.target.value; recolor(); ui(); };
  if (s.querySelector('#inst')) s.querySelector('#inst').onclick = install;
  if (s.querySelector('#srvgo')) s.querySelector('#srvgo').onclick = () => serverSheet();
}

// ---------- Main screen ----------
function heads() {
  const h = $('#heads'), anySolo = S.song.tracks.some(t => t.solo);
  h.innerHTML = S.song.tracks.map(t => `<div class="head ${t.mute || (anySolo && !t.solo) ? 'quiet' : ''}" data-t="${t.id}" style="--c:${colorOf(t)}"><div><span class="lv"></span><button class="nm"></button><div class="ms"><button class="m ${t.mute ? 'on' : ''}" aria-pressed="${t.mute}">M</button><button class="s ${t.solo ? 'on' : ''}" aria-pressed="${t.solo}">S</button></div></div></div>`).join('');
  [...h.children].forEach((d, i) => { const t = S.song.tracks[i], n = d.querySelector('.nm'); n.textContent = t.name; n.setAttribute('aria-label', `${t.name}, open mixer`); d.querySelector('.m').setAttribute('aria-label', `Mute ${t.name}`); d.querySelector('.s').setAttribute('aria-label', `Solo ${t.name}`); });
  moveHeads(view.y);
}
const moveHeads = y => [...$('#heads').children].forEach((d, i) => { d.style.transform = `translateY(${i * LANE - y}px)`; });
$('#heads').onclick = e => { const b = e.target.closest('button'); if (!b || engine.rec) return; const t = trackById(b.closest('.head').dataset.t); if (b.classList.contains('m')) edit(() => { t.mute = !t.mute; }); else if (b.classList.contains('s')) edit(() => { t.solo = !t.solo; }); else mixer(t.id); };
$('#heads').addEventListener('wheel', e => { view.y += e.deltaY; zoomTo(view.pps); }, { passive: true });
function status() {
  const c = sel(); $('[data-a=notes]').hidden = !c?.part; $('#ctx').classList.toggle('sel', !!c && !engine.rec); $('#clipbar').inert = !c || !!engine.rec;
  $('#hint').textContent = engine.rec ? 'Recording. Headphones keep the song out of your mic.' : !S.song.clips.length ? 'Your sounds will show up here as coloured clips.' : touch ? 'Tap a clip to edit it. Hold and drag to move it. Pinch to zoom.' : 'Click a clip to edit it, or drag to move it. Pull its ends to trim.';
  $('#undo').disabled = !S.undo.length; $('#redo').disabled = !S.redo.length; $('#songname').textContent = S.song.name; $('#bpm').textContent = S.song.bpm; $('#empty').hidden = !!S.song.tracks.length;
}
function transport() {
  const p = engine.playing, r = !!engine.rec; $('#play').innerHTML = p && !r ? I.pause : r ? I.stop : I.play; $('#play').setAttribute('aria-label', r ? 'Stop recording' : p ? 'Pause' : 'Play');
  document.body.classList.toggle('recording', r); $('#rec i').innerHTML = r ? I.stop : I.dot; $('#rec span').textContent = r ? 'Stop' : 'Record'; status();
}
on('change', () => { heads(); status(); }); on('select', status); on('transport', transport); let warned = false; on('savefail', () => { if (!warned) { warned = true; toast('This browser isn’t saving songs. Export before you leave.'); } });
const toggle = () => { if (engine.rec) return stopRec(); if (engine.playing) return engine.pause(); if (!S.song.clips.length) return toast('Add a sound first.'); view.follow = true; if (engine.pos >= songEnd() - 0.02) engine.pos = 0; reveal(engine.pos); engine.play(); };
$('#play').onclick = toggle; $('#rec').onclick = record; $('#add').onclick = addSheet; $('#mix').onclick = () => mixer();
$('#start').onclick = () => { engine.seek(0); reveal(0); view.x = -10 / view.pps; redraw(); }; $('#undo').onclick = undo; $('#redo').onclick = redo; $('#export').onclick = exportSheet; $('#tempo').onclick = tempo; $('#songs').onclick = songs; $('#look').onclick = look; $('#fit').onclick = fit;
$('#snap').onclick = e => { view.snap = !view.snap; e.currentTarget.setAttribute('aria-pressed', view.snap); toast(view.snap ? 'Clips snap to the beat and to each other.' : 'Clips move freely.'); };
$('#empty').onclick = e => { const b = e.target.closest('[data-add]'); if (b) add(b.dataset.add); };
$('#file').onchange = e => { openFiles(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (engine.rec) return; if (e.dataTransfer.files.length) openFiles(e.dataTransfer.files); else { const u = e.dataTransfer.getData('text'); if (/https?:/.test(u)) linkSheet(u); } });
addEventListener('paste', e => { if (dlg.open || engine.rec) return; const u = e.clipboardData.getData('text'); if (/https?:\/\//.test(u)) linkSheet(u.trim()); else if (e.clipboardData.files.length) openFiles(e.clipboardData.files); });
addEventListener('keydown', e => {
  if (dlg.open || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase(), cmd = e.metaKey || e.ctrlKey; let hit = true;
  if (k === ' ') { if (e.target.tagName === 'BUTTON') return; toggle(); } else if (k === 'r' && !cmd) record(); else if (engine.rec) return; else if (cmd && k === 'z') e.shiftKey ? redo() : undo(); else if (cmd && k === 'd' && sel()) act.copy(); else if (k === 's' && !cmd && sel()) act.split(); else if ((k === 'delete' || k === 'backspace') && sel()) act.del();
  else if ((k === 'arrowleft' || k === 'arrowright') && e.target.tagName !== 'BUTTON') { const d = (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 0.02 : view.snap ? 60 / S.song.bpm : 0.1); if (sel()) edit(() => { sel().start = Math.max(0, sel().start + d); }); else engine.seek(engine.now() + d); }
  else if (k === 'escape' && S.selected) { S.selected = null; emit('select'); } else hit = false; if (hit) e.preventDefault();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (engine.rec) stopRec(); store.save(); } });

// Moving picture behind the clock: the sound itself, one bar per band, resting as a soft row of dots.
const viz = $('#viz'), vg = viz.getContext('2d'), N = 40, bars = new Float32Array(N); let bins, vw = 0, vh = 0;
new ResizeObserver(() => { const r = devicePixelRatio || 1; vw = viz.clientWidth; vh = viz.clientHeight; viz.width = vw * r; viz.height = vh * r; vg.setTransform(r, 0, 0, r, 0, 0); }).observe(viz);
function drawViz(t) {
  vg.clearRect(0, 0, vw, vh); if (engine.out && engine.playing) { bins ||= new Uint8Array(engine.out.frequencyBinCount); engine.out.getByteFrequencyData(bins); }
  const step = Math.min(11, (vw - Math.min(190, vw * 0.5) - 12) / N), from = vw - 12 - step * N;
  for (let i = 0; i < N; i++) { let v = 0; if (engine.rec) v = engine.rec.level * (0.5 + 0.5 * Math.sin(i * 1.7 + t / 90)); else if (engine.playing && bins) { const a = 2 * 1.155 ** i | 0, b = Math.max(a + 1, 2 * 1.155 ** (i + 1) | 0); for (let j = a; j < b && j < bins.length; j++) v = Math.max(v, bins[j] / 255); v = v ** 1.8; }
    bars[i] += (v - bars[i]) * (v > bars[i] ? 0.5 : 0.14); const idle = engine.playing || calm.matches ? 0 : 0.03 * (1 + Math.sin(t / 700 + i * 0.35)), h = 4 + (bars[i] + idle) * (vh - 58); vg.fillStyle = COLORS[(i * 7 / N) | 0]; vg.beginPath(); vg.roundRect(from + i * step, vh * 0.31 + 2 - h / 2, Math.max(2, step - 3), h, 3); vg.fill(); }
}
let shownTime = '', beat = 1;
function loop(t) {
  requestAnimationFrame(loop); engine.tick(); frame(t); drawViz(t);
  const s = clock(engine.now()); if (s !== shownTime) $('#time').textContent = shownTime = s;
  if (engine.playing || beat > 1.002) { const l = engine.rec ? engine.rec.level : engine.level(); beat += ((engine.playing ? 1 + l * 0.28 : 1) - beat) * 0.3; $('#play').style.setProperty('--beat', calm.matches ? 1 : beat.toFixed(3)); for (const h of $('#heads').children) h.querySelector('.lv').style.transform = `scaleY(${(engine.playing ? 0.12 + Math.min(0.88, engine.level(h.dataset.t) * 1.3) : 0.12).toFixed(2)})`; }
}
initTimeline($('#tl'), moveHeads); strip(); status(); transport(); requestAnimationFrame(loop); checkServer();
if ('serviceWorker' in navigator && !inClaude) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { if (standalone) { navigator.storage?.persist?.(); setTimeout(async () => { for (const f of files()) await fetch(f).catch(() => {}); }, 4000); } }).catch(() => {}); // the installed app keeps every sound for offline use
(async () => {
  let last = null; try { last = localStorage.getItem('offcut-last'); } catch {}
  let ok = false; if (last) { try { ok = await store.open(last); } catch {} }
  let seen = false; try { seen = localStorage.getItem('offcut-seen'); } catch {}
  if (!ok && !seen) await loadDemo().catch(e => console.warn('No demo', e)); fit(); if (!ok) { S.undo = []; pop(S.song.clips.map(c => c.id)); } status(); document.body.dataset.ready = 1;
  const hash = () => { const to = new URLSearchParams(location.hash.slice(1)).get('server'); if (to && !inClaude) { history.replaceState(null, '', location.pathname + location.search); serverSheet(to); return true; } }; // from the server's QR code
  addEventListener('hashchange', hash); if (hash()) return;
  const q = new URLSearchParams(location.search), link = [q.get('url'), q.get('text'), q.get('title')].map(x => x?.match(/https?:\/\/\S+/)?.[0]).find(Boolean); // shared into the installed app
  if (link) { history.replaceState(null, '', location.pathname); await checkServer(); server.links ? getLink(link) : linkSheet(link); }
})();
// For tests and the curious: open the console and look around.
window.offcut = { S, engine, view, renderSong, buffers, store };
