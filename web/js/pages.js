// The three bigger pages: projects, export and settings.
import { sync, startSync, joinSync, stopSync, deleteSync, syncNow, showCode, tidyCode, SyncError } from './sync.js';
import { S, engine, store, edit, use, blankSong, buffers, clipById, trackById, songEnd, loudEnd, renderSong, uid, clamp, COLORS, bus } from './core.js';
import { set, put, reset, calm } from './settings.js';
import { packProject, openProject, encode, ProjectError, isProject, TYPE } from './project.js';
import { id3, zip } from './encode.js';
import { THEMES, pick, palette, chosen } from './theme.js';
import { I } from './icons.js';
import { server } from './api.js';
import { clock } from './trimmer.js';
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const safe = n => n.replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/^\.+/, '').trim().slice(0, 80) || 'Offcut';
const choose = (id, list, val) => `<select class="sel1" id="${id}">${list.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
const mb = n => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
let A; export const setup = app => { A = app; }; // sheet, close, toast, working, oops, done, fit, recolor and friends

// ---------- Projects ----------
function map(song) { // a tiny picture of the arrangement
  const tr = song.tracks.slice(0, 10), end = Math.max(4, song.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0)), h = 30 / Math.max(3, tr.length);
  return `<svg class="map" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">${song.clips.slice(0, 400).map(c => { const i = tr.findIndex(t => t.id === c.track); return i < 0 ? '' : `<rect x="${(c.start / end * 98 + 1).toFixed(2)}" y="${(2 + i * h).toFixed(2)}" width="${Math.max(0.4, c.dur / end * 98 - 0.3).toFixed(2)}" height="${(h * 0.8).toFixed(2)}" fill="${COLORS[(tr[i].ci || 0) % 8]}" opacity="${c.muted || tr[i].mute ? 0.3 : 0.9}"/>`; }).join('')}</svg>`;
}
export async function saveProjectFile(song = S.song) {
  if (!song.clips.length) return A.toast('This project has no sounds yet.');
  engine.pause(); const w = A.working('Saving your project', 'Packing every sound');
  try { const sounds = song === S.song ? buffers : await store.sounds(song), blob = await packProject(song, sounds, { exact: set.projectAudio === 'wav', onProgress: w.set, signal: w.signal }); if (!w.signal.aborted) A.done(blob, safe(song.name) + '.offcut', 'Open this file in Offcut on any device to keep working on it.'); }
  catch (e) { fail(e); }
}
const fail = e => { const m = e instanceof ProjectError ? e.message : A.oops(e); if (m) { A.close(); A.toast(m); } };
export async function openProjectFile(file) {
  const w = A.working('Opening your project', 'Reading the sounds');
  try { const lost = await openProject(file, w.set); A.fit(); A.close(); A.toast(lost ? `${lost} sound${lost > 1 ? 's' : ''} couldn’t be read, so some clips are missing.` : `Opened “${S.song.name}”.`); } catch (e) { fail(e); }
}
export async function newProject() {
  await store.save(); const names = new Set((await store.list()).map(s => s.name)); let n = 1, name = 'Untitled'; while (names.has(name)) name = `Untitled ${++n}`;
  try { localStorage.setItem('offcut-seen', 1); } catch {} use(blankSong(name)); A.fit(); A.close();
}
export async function projectsPage() {
  await store.save(); let list = await store.list(), open = null, sure = null, rename = null, find = '';
  if (!list.some(x => x.id === S.song.id)) list.unshift(JSON.parse(JSON.stringify(S.song)));
  const s = A.sheet(`<div class="row"><h2 class="grow">Projects</h2>${choose('psort', [['recent', 'Newest first'], ['name', 'By name'], ['long', 'Longest first']], set.sort).replace('class="sel1"', 'class="sel1" style="width:9.5rem" aria-label="Sort"')}</div>
    <div class="row"><button class="go grow" id="pnew">New project</button><button class="soft" id="popen">Open file</button><button class="soft" id="psave">Save file</button></div>
    <input type="text" id="pfind" placeholder="Search projects" aria-label="Search projects" ${list.length > 6 ? '' : 'hidden'}><div class="scroll"><div class="proj"></div></div><div class="row"><p class="grow" style="font-size:.75rem">${sync.on ? 'Projects save by themselves and sync to your other devices.' : 'Projects save by themselves in this browser.'}</p>${A.inClaude || (sync.can === false && !sync.on) ? '' : `<button class="soft" id="psync">${sync.on ? 'Sync' : 'Sync devices'}</button>`}</div>`, { cls: 'page' });
  const box = s.querySelector('.proj'), by = { recent: (a, b) => b.touched - a.touched, name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }), long: (a, b) => len(b) - len(a) }, len = x => x.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
  const ui = () => {
    const shown = list.filter(x => x.name.toLowerCase().includes(find)).sort((a, b) => (b.id === S.song.id) - (a.id === S.song.id) || by[set.sort](a, b));
    box.innerHTML = shown.map(x => { const now = x.id === S.song.id, id = esc(x.id); return `<article class="card ${now ? 'now' : ''}" data-id="${id}"><button class="open" data-do="open" aria-label="Open ${esc(x.name)}">${map(x)}</button><div class="row">${rename === x.id ? `<input type="text" class="grow" id="pname" maxlength="60" aria-label="Project name" value="${esc(x.name)}"><button class="soft" data-do="named">Done</button>` : `<button class="grow name" data-do="open"><b>${esc(x.name)}</b><small>${now ? 'Open now. ' : ''}${clock(len(x), 0)}, ${x.tracks.length} track${x.tracks.length === 1 ? '' : 's'}, ${new Date(x.touched).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small></button><button class="ic" data-do="more" aria-expanded="${open === x.id}" aria-label="More for ${esc(x.name)}">${I.dots}</button>`}</div>${open === x.id && rename !== x.id ? `<div class="more"><button data-do="rename">Rename</button><button data-do="copy">Duplicate</button><button data-do="file">Save file</button><button data-do="del" class="${sure === x.id ? 'sure' : ''}">${sure === x.id ? 'Delete it?' : 'Delete'}</button></div>` : ''}</article>`; }).join('') || '<p>No project has that name.</p>';
    const n = s.querySelector('#pname'); if (n) { n.focus(); n.select(); n.onkeydown = e => { if (e.key === 'Enter') named(); if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); rename = null; ui(); } }; }
  };
  async function named() { const v = s.querySelector('#pname').value.trim(), x = list.find(x => x.id === rename); rename = null; if (v && x) { x.name = v; if (x.id === S.song.id) edit(g => { g.name = v; }); else { x.touched = Date.now(); await store.put(x); } } ui(); }
  ui(); s.querySelector('#pnew').onclick = newProject; s.querySelector('#popen').onclick = A.pickProject; s.querySelector('#psave').onclick = () => saveProjectFile(); const ps = s.querySelector('#psync'); if (ps) ps.onclick = () => settingsPage('sync');
  s.querySelector('#psort').onchange = e => { put('sort', e.target.value); ui(); }; s.querySelector('#pfind').oninput = e => { find = e.target.value.trim().toLowerCase(); ui(); };
  box.onclick = async e => { // a tap anywhere on a project opens it
    const b = e.target.closest('[data-do]') || (!e.target.closest('input,button,.more') && e.target.closest('.card')?.querySelector('.open')); if (!b) return;
    const id = b.closest('.card').dataset.id, x = list.find(x => x.id === id), go = b.dataset.do; if (go !== 'del') sure = null;
    if (go === 'open') {
      if (id === S.song.id) return A.close(); if (box.dataset.busy) return; box.dataset.busy = 1; const card = b.closest('.card'); card.classList.add('wait'); // big projects take a moment to read
      try { await store.save(); if (await store.open(id)) { A.fit(); return A.close(); } A.toast('That project couldn’t be opened.'); } catch (e) { console.warn('Open', e); A.toast('That project couldn’t be opened. Try again.'); } finally { delete box.dataset.busy; card.classList.remove('wait'); } return;
    }
    if (go === 'more') open = open === id ? null : id; if (go === 'rename') rename = id; if (go === 'named') return named();
    if (go === 'file') return saveProjectFile(id === S.song.id ? S.song : x);
    if (go === 'copy') { const c = JSON.parse(JSON.stringify(id === S.song.id ? S.song : x)); c.id = uid(); c.name = (c.name + ' copy').slice(0, 60); c.touched = Date.now(); delete c.demo; await store.put(c); list.push(c); open = null; }
    if (go === 'del') { if (sure !== id) { sure = id; } else { await store.remove(id); list = list.filter(y => y.id !== id); open = sure = null; if (id === S.song.id) { use(blankSong()); A.fit(); await store.tidy(); } } }
    ui();
  };
}

// ---------- Export ----------
const FORMATS = {
  mp3: { name: 'MP3', kbps: [320, 256, 192, 128, 96], rates: [44100, 48000] }, m4a: { name: 'M4A (AAC)', kbps: [256, 192, 128, 96], rates: [44100, 48000], codec: 'mp4a.40.2' }, opus: { name: 'Opus (Ogg)', kbps: [192, 160, 128, 96, 64], rates: [48000], codec: 'opus' },
  wav: { name: 'WAV', bits: [16, 24, 32], rates: [44100, 48000, 88200, 96000] }, flac: { name: 'FLAC', bits: [16, 24], rates: [44100, 48000, 88200, 96000] }, aiff: { name: 'AIFF', bits: [16, 24], rates: [44100, 48000, 88200, 96000] },
};
const EXT = { m4a: 'm4a', opus: 'ogg', aiff: 'aif' }, near = (v, list) => list.includes(+v) ? +v : list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
const PRESETS = [['Share', { format: 'mp3', kbps: 256, rate: 44100, channels: 2, level: 'peak' }], ['Streaming', { format: 'wav', bits: 24, rate: 44100, channels: 2, level: '-14' }], ['Video', { format: 'wav', bits: 24, rate: 48000, channels: 2, level: '-14' }], ['Podcast', { format: 'mp3', kbps: 128, rate: 44100, channels: 1, level: '-16' }], ['Archive', { format: 'flac', bits: 24, rate: 48000, channels: 2, level: 'as' }]];
const LEVELS = [['as', 'As mixed'], ['peak', 'Loudest, no clipping'], ['-14', '−14 LUFS, streaming'], ['-16', '−16 LUFS, podcast'], ['-23', '−23 LUFS, broadcast']];
let can = null; // which of the browser's own encoders work here
async function encoders() { if (can) return can; can = {}; for (const k of ['m4a', 'opus']) try { can[k] = typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported({ codec: FORMATS[k].codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported; } catch { can[k] = false; } return can; }
const readTime = t => { const p = String(t).trim().split(':').map(Number); return p.length > 3 || p.some(v => !isFinite(v) || v < 0) || !String(t).trim() ? null : p.reduce((a, v) => a * 60 + v, 0); };
export async function exportPage(what) {
  if (!S.song.clips.length) return A.toast('Add a sound first, then export it.');
  const ok = await encoders(), sel = clipById(S.selected), o = { ...Object.fromEntries(['what', 'format', 'kbps', 'bits', 'rate', 'channels', 'level', 'fade', 'artist', 'projectAudio'].map(k => [k, set[k]])), title: S.song.name, name: S.song.name, part: false, from: '0:00', to: clock(loudEnd(S.song), 1) };
  if (what) o.what = what; if (o.what === 'clip' && !sel) o.what = 'mix'; if (!FORMATS[o.format] || ok[o.format] === false) o.format = 'mp3';
  const s = A.sheet('', { cls: 'exp' }), full = loudEnd(S.song), missing = ['m4a', 'opus'].filter(k => !ok[k]).map(k => FORMATS[k].name.split(' ')[0]);
  const fit = () => { const f = FORMATS[o.format]; o.rate = near(o.rate, f.rates); if (f.kbps) o.kbps = near(o.kbps, f.kbps); else o.bits = near(o.bits, f.bits); };
  const span = () => { if (o.what === 'clip') return [sel.start, sel.start + sel.dur]; if (!o.part) return [0, full]; const a = readTime(o.from), b = readTime(o.to); return a === null || b === null || b - a < 0.05 || a >= full ? null : [a, Math.min(b, full)]; };
  const heard = () => { const solo = S.song.tracks.some(t => t.solo); return S.song.tracks.filter(t => !t.mute && (!solo || t.solo) && S.song.clips.some(c => c.track === t.id && !c.muted)); };
  function ui() {
    fit(); const f = FORMATS[o.format], proj = o.what === 'project', field = (label, c, cls = '') => `<label class="${cls}"><span>${label}</span>${c}</label>`;
    s.innerHTML = `<h2>Export</h2><div class="seg" id="what" role="group" aria-label="What to export">${[['mix', 'Mix'], ['tracks', 'Tracks'], ...(sel ? [['clip', 'Clip']] : []), ['project', 'Project']].map(([k, n]) => `<button data-w="${k}" class="${o.what === k ? 'on' : ''}" aria-pressed="${o.what === k}">${n}</button>`).join('')}</div>
      <p>${{ mix: 'The whole song as one file.', tracks: `Each track as its own file, all the same length, in a zip. ${heard().length} track${heard().length === 1 ? '' : 's'} will be included.`, clip: `Only “${esc(sel?.name || '')}”, with its track’s effects.`, project: 'An .offcut file with every track, clip, note and sound. Open it in Offcut on any device to keep editing.' }[o.what]}</p>
      ${proj ? `<div class="grid2">${field('File name', `<input type="text" id="xname" maxlength="80" value="${esc(o.name)}">`, 'full')}${field('Sounds inside', choose('xproj', [['flac', 'Compact (24-bit FLAC)'], ['wav', 'Exact copy (32-bit, large)']], o.projectAudio), 'full')}</div>` : `<div class="chips" role="group" aria-label="Presets">${PRESETS.map(([n, p], i) => `<button data-p="${i}" class="${Object.entries(p).every(([k, v]) => String(o[k]) === String(v) || (o.what === 'tracks' && k === 'level')) ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="grid2">${field('Format', choose('xformat', Object.entries(FORMATS).filter(([k]) => ok[k] !== false).map(([k, v]) => [k, v.name]), o.format))}
      ${f.kbps ? field('Bitrate', choose('xkbps', f.kbps.map(k => [k, k + ' kbps']), o.kbps)) : field('Bit depth', choose('xbits', f.bits.map(b => [b, b === 32 ? '32-bit float' : b + '-bit']), o.bits))}
      ${field('Sample rate', choose('xrate', f.rates.map(r => [r, r / 1000 + ' kHz']), o.rate))}${field('Channels', choose('xchannels', [[2, 'Stereo'], [1, 'Mono']], o.channels))}
      ${o.what === 'tracks' ? '' : field('Loudness', choose('xlevel', LEVELS, o.level))}${field('Fade out', choose('xfade', [[0, 'None'], [1, '1 second'], [2, '2 seconds'], [4, '4 seconds'], [8, '8 seconds']], o.fade))}
      ${o.what === 'clip' ? '' : field('Length', choose('xpart', [[0, 'Whole song'], [1, 'Part of it']], +o.part)) + (o.part ? `<div class="row">${field('From', `<input type="text" id="xfrom" value="${esc(o.from)}">`, 'grow')}${field('To', `<input type="text" id="xto" value="${esc(o.to)}">`, 'grow')}</div>` : o.what === 'mix' ? '' : '<span></span>')}
      ${field('File name', `<input type="text" id="xname" maxlength="80" value="${esc(o.name)}">`, 'full')}${field('Title', `<input type="text" id="xtitle" maxlength="120" value="${esc(o.title)}">`)}${field('Artist', `<input type="text" id="xartist" maxlength="120" value="${esc(o.artist)}">`)}</div>${missing.length ? `<p style="font-size:.75rem">${missing.join(' and ')} export isn’t available in this browser.</p>` : ''}`}
      <div class="sum"><span></span><button class="go">Export</button></div>`; sum();
  }
  function sum() {
    const r = span(), go = s.querySelector('.sum .go'), out = s.querySelector('.sum span'); go.disabled = o.what === 'project' ? !S.song.clips.length : !r || !heard().length && o.what !== 'clip' || !full && o.what !== 'clip';
    if (o.what === 'project') { const secs = [...new Set(S.song.clips.map(c => c.buf))].reduce((n, id) => { const b = buffers.get(id); return n + (b ? b.length * b.numberOfChannels : 0); }, 0); out.textContent = `About ${mb(secs * (o.projectAudio === 'wav' ? 4 : 1.9))}`; return; }
    if (!full && o.what !== 'clip') { out.textContent = 'Every clip is turned off.'; return; } if (!r) { out.textContent = 'Check the start and end times.'; return; }
    const f = FORMATS[o.format], secs = r[1] - r[0], one = f.kbps ? secs * o.kbps * 125 : secs * o.rate * o.channels * o.bits / 8 * (o.format === 'flac' ? 0.6 : 1); out.textContent = `${clock(secs, 1)}, about ${mb(one * (o.what === 'tracks' ? heard().length : 1))}`;
  }
  s.onchange = e => { const k = e.target.id; if (!/^x/.test(k)) return; const n = k.slice(1), v = e.target.value;
    if (n === 'part') o.part = v === '1'; else if (n === 'proj') o.projectAudio = v; else o[n] = ['kbps', 'bits', 'rate', 'channels', 'fade'].includes(n) ? +v : v; if (e.target.tagName === 'SELECT') { ui(); s.querySelector('#' + k)?.focus(); } else sum(); };
  s.oninput = e => { const n = e.target.id.slice(1); if (e.target.tagName === 'INPUT') { o[n] = e.target.value; sum(); } };
  s.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.w) { o.what = b.dataset.w; ui(); } else if (b.dataset.p) { Object.assign(o, PRESETS[b.dataset.p][1]); ui(); } else if (b.classList.contains('go')) { const r = span(); put(Object.fromEntries(['what', 'format', 'kbps', 'bits', 'rate', 'channels', 'level', 'fade', 'artist', 'projectAudio'].map(k => [k, o[k]]))); make(o, r, heard(), sel); } };
  ui();
}
const arrays = b => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice());
async function one(b, o, tags, tell, signal) {
  const lufs = +o.level, r = await encode(arrays(b), b.sampleRate, { format: o.format, bits: o.bits, kbps: o.kbps, tags, mono: o.channels === 1, fade: o.fade, level: isFinite(lufs) ? 'lufs' : o.level, lufs }, tell, signal);
  if (!r.pcm) return r;
  const blob = await new Promise((ok, no) => { const k = new Worker('js/mp3-worker.js'), stop = () => { k.terminate(); no(new DOMException('Stopped', 'AbortError')); }; signal.addEventListener('abort', stop); k.onerror = e => { k.terminate(); no(new Error(e.message)); }; k.onmessage = ({ data }) => { if (data.blob) { k.terminate(); signal.removeEventListener('abort', stop); ok(data.blob); } else tell(data.progress); }; k.postMessage({ ch: r.pcm, rate: b.sampleRate, kbps: o.kbps }, r.pcm.map(c => c.buffer)); });
  return { blob: new Blob([id3(tags), blob], { type: 'audio/mpeg' }), note: r.note };
}
async function make(o, range, tracks, sel) {
  const base = safe(o.name || S.song.name), ext = '.' + (EXT[o.format] || o.format), tags = { title: o.title.trim(), artist: o.artist.trim() };
  engine.pause(); const w = A.working(o.what === 'project' ? 'Saving your project' : 'Exporting', o.what === 'project' ? 'Packing every sound' : 'Mixing'), song = S.song;
  try {
    if (o.what === 'project') { const blob = await packProject(song, buffers, { exact: o.projectAudio === 'wav', onProgress: w.set, signal: w.signal }); return w.signal.aborted || A.done(blob, base + '.offcut', 'Open this file in Offcut on any device to keep working on it.'); }
    const opt = { rate: o.rate, from: range[0], to: range[1] };
    if (o.what === 'tracks') {
      const files = [], n = tracks.length; for (const [i, t] of tracks.entries()) {
        w.set(i / n, `Track ${i + 1} of ${n}: ${t.name}`); const b = await renderSong({ ...song, tracks: song.tracks.map(x => ({ ...x, solo: false, mute: x.id !== t.id })), clips: song.clips.map(c => c) }, p => w.set((i + p * 0.5) / n), { ...opt, limit: false }); if (w.signal.aborted) return;
        files.push({ name: `${String(i + 1).padStart(2, '0')} ${safe(t.name)}${ext}`, blob: (await one(b, { ...o, level: 'as' }, { ...tags, title: `${tags.title} (${t.name})` }, p => w.set((i + 0.5 + p * 0.5) / n), w.signal)).blob });
      }
      w.set(0.99, 'Putting them in one zip'); const blob = await zip(files); return w.signal.aborted || A.done(blob, base + ' tracks.zip', `${n} file${n === 1 ? '' : 's'} at the levels in your mix.`);
    }
    const clip = o.what === 'clip', src = clip ? { ...song, tracks: song.tracks.filter(t => t.id === sel.track).map(t => ({ ...t, mute: false, solo: false })), clips: [{ ...sel, muted: false }] } : song;
    const b = await renderSong(src, p => w.set(p * 0.5), opt); if (w.signal.aborted) return; const r = await one(b, o, tags, p => w.set(0.5 + p * 0.5, 'Writing the file'), w.signal); if (w.signal.aborted) return;
    const db = 20 * Math.log10(r.note.gain), info = r.note.limited ? 'It’s as loud as it can be without clipping, which is quieter than the loudness you picked.' : Math.abs(db) > 0.05 ? `Level changed by ${db > 0 ? '+' : '−'}${Math.abs(db).toFixed(1)} dB.` : '';
    A.done(r.blob, base + (clip ? ` ${safe(sel.name)}` : '') + ext, info);
  } catch (e) { fail(e); }
}

// ---------- Settings ----------
export const GRIDS = [['auto', 'Auto'], ['bar', '1 bar'], ['1', '1/4'], ['2', '1/8'], ['3', '1/8 T'], ['4', '1/16'], ['8', '1/32']];
const TABS = [['display', 'Display'], ['editing', 'Editing'], ['recording', 'Recording'], ['export', 'Export'], ['storage', 'Storage'], ['sync', 'Sync'], ['server', 'Server'], ['about', 'About']];
const opt = (label, note, c) => `<label class="opt"><span>${label}${note ? `<small>${note}</small>` : ''}</span>${c}</label>`, pickOne = (k, list) => choose('o-' + k, list, set[k]).replace('<select', `<select data-k="${k}"`), sw = k => `<input type="checkbox" class="sw" role="switch" data-k="${k}" ${set[k] ? 'checked' : ''}>`;
export async function settingsPage(tab = 'display', given = '') {
  let sure = false; const away = ['server', 'sync'];
  if (A.inClaude && away.includes(tab)) tab = 'display';
  const s = A.sheet(`<h2>Settings</h2><div class="set"><div class="parts tabs" role="group" aria-label="Sections">${TABS.filter(t => !(A.inClaude && away.includes(t[0]))).map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</div><div class="scroll"><section></section></div></div>`, { cls: 'page' }), box = s.querySelector('section');
  const demo = p => `--a:${p.bg};--b:${p.up};--t:${p.ink}`, mini = t => `<span class="mini">${[[5, 60, 0], [22, 70, 1], [0, 46, 3]].map(([x, w, c]) => `<u style="margin-left:${x}%;width:${w}%;background:${t.clips[c]}"></u>`).join('')}<em style="background:${t.accent}"></em></span>`;
  const own = () => { const was = pick.id; pick.id = 'own'; const t = chosen(), p = palette(t); pick.id = was; return `<button data-t="own" style="${demo(p)}" class="${was === 'own' ? 'on' : ''}" aria-pressed="${was === 'own'}">${mini(t)}Your own</button>`; };
  const views = {
    display: () => `${opt('Interface size', 'Automatic fits your screen and whether you use touch or a mouse.', pickOne('size', [['auto', 'Automatic'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['xl', 'Extra large']]))}
      ${opt('Track height', 'Automatic shares the space between your tracks.', pickOne('lanes', [['auto', 'Automatic'], ['short', 'Short'], ['medium', 'Medium'], ['tall', 'Tall']]))}
      ${opt('Clip style', '', pickOne('clips', [['detail', 'Detailed'], ['solid', 'Solid color']]))}${opt('Ruler', 'The numbers above the tracks.', pickOne('ruler', [['time', 'Minutes and seconds'], ['bars', 'Bars']]))}${opt('Animations', '', sw('motion'))}
      <h3>Theme</h3><div class="themes">${THEMES.map(t => `<button data-t="${t.id}" style="${demo(palette(t))}" class="${pick.id === t.id ? 'on' : ''}" aria-pressed="${pick.id === t.id}">${mini(t)}${t.name}</button>`).join('')}${own()}</div>
      <div id="mine" class="row" ${pick.id === 'own' ? '' : 'hidden'}><label class="soft grow">Background<input type="color" id="cbg" value="${pick.bg}"></label><label class="soft grow">Accent<input type="color" id="cac" value="${pick.accent}"></label></div>`,
    editing: () => `${opt('Grid', 'Where clips snap. Automatic gets finer as you zoom in.', pickOne('grid', GRIDS))}${opt('Follow the playhead', 'Scroll the timeline while playing.', sw('follow'))}${opt('Click track', 'Ticks on every beat while playing.', sw('metro'))}${opt('Click volume', '', `<input type="range" data-k="click" min="0" max="1" step="0.01" value="${set.click}">`)}`,
    recording: () => `${opt('Count in', 'Clicks before recording starts.', pickOne('count', [[0, 'Off'], [1, '1 bar'], [2, '2 bars']]))}${opt('Microphone', '', `<span id="mics" style="flex:none">${choose('o-mic', [['', 'Default']], '').replace('<select', '<select data-k="mic"')}</span>`)}
      ${opt('Reduce background noise', 'Good for speech. Leave off for singing and instruments.', sw('noise'))}${opt('Cancel echo', 'Helps if you record without headphones.', sw('echo'))}${opt('Level my voice', 'Evens out loud and quiet parts as you record.', sw('agc'))}`,
    export: () => `${opt('Artist name', 'Filled in on every export.', `<input type="text" data-k="artist" maxlength="120" value="${esc(set.artist)}">`)}${opt('Default format', '', pickOne('format', Object.entries(FORMATS).filter(([k]) => can?.[k] !== false).map(([k, v]) => [k, v.name])))}${opt('Loudness', '', pickOne('level', LEVELS))}${opt('Sounds in project files', 'Exact copies are about twice as large.', pickOne('projectAudio', [['flac', 'Compact'], ['wav', 'Exact copy']]))}<div class="row" style="margin-top:.75rem"><button class="soft grow" data-do="export">Export this project</button></div>`,
    storage: () => `<div class="opt"><span>Space used<small id="space">Working it out…</small></span></div><div class="opt"><span>Protect my projects<small id="kept">Asks the browser not to clear them when space runs low.</small></span><button class="soft" data-do="keep">Protect</button></div><div class="opt"><span>Projects<small>Open, rename, duplicate or delete them.</small></span><button class="soft" data-do="projects">Manage</button></div><div class="opt"><span>Back up this project<small>Saves an .offcut file.</small></span><button class="soft" data-do="file">Save file</button></div>`,
    sync: () => sync.can === false && !sync.on ? `<div class="opt"><span>Sync your devices<small>${isSecureContext ? 'This copy of Offcut has nowhere to keep synced projects. Use offcut-studio-seven.vercel.app instead.' : 'Syncing needs an https address.'}</small></span></div>` : !sync.on ? `<p>Have the same projects, preferences and server link on every device. Everything is locked with your code before it leaves this device.</p>
      <button class="go w100" data-do="syncstart">Start syncing</button><h3>Already syncing on another device?</h3><label class="field">Sync code<input type="text" id="scode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="ABCD-2345-EFGH-6789" value="${showCode(given)}"></label><p class="err" role="alert" hidden></p><button class="soft w100" data-do="syncjoin">Use this code</button>`
      : `<div class="opt"><span><span id="syncst"></span><small id="syncnote" role="status"></small></span><button class="soft" data-do="syncnow">Sync now</button></div><div class="opt codebox"><span>Your sync code<b class="code">${showCode(sync.code)}</b><small>On your other device, open Settings, then Sync, and type it. Keep it private: anyone who has it can open and change your projects.</small></span></div>
      <div class="row wrap"><button class="soft grow" data-do="synccopy">Copy code</button><button class="soft grow" data-do="synclink">Copy link</button></div><p>Interface size, track height and microphone stay separate on each device.</p>
      <div class="opt"><span>Stop on this device<small>Your projects stay here. Save the code first if this is your only device.</small></span><button class="soft" data-do="syncstop">Stop</button></div><div class="opt"><span>Delete the online copy<small>Turns syncing off everywhere. Each device keeps its own projects.</small></span><button class="soft ${sure ? 'sure' : ''}" data-do="syncdel">${sure ? 'Delete it?' : 'Delete'}</button></div>`,
    server: () => `<div class="opt"><span>${server.on ? 'Linked' : 'Not linked'}<small id="srvst">${server.on ? `Linked to ${esc(A.where())}. Links and AI splitting are on.` : 'A free helper you run on a computer. It brings in links and splits songs with AI.'}</small></span><button class="soft" id="srvgo">${server.on ? 'Change' : 'Link a server'}</button></div><div class="opt"><span>Set up your own<small>One command on Ubuntu, Mac or Windows.</small></span><a class="soft guide" href="server.html" target="_blank" rel="noopener">Guide</a></div>`,
    about: () => `${A.canInstall() ? '<div class="opt"><span>Install Offcut<small>Full screen, and it works offline.</small></span><button class="soft" id="inst">Install</button></div>' : ''}<div class="opt"><span>Reset settings<small>Puts every setting back. Your projects and theme stay.</small></span><button class="soft" data-do="reset">Reset</button></div>
      <h3>Keyboard</h3><table class="keys2">${[['Space', 'Play or pause'], ['R', 'Record'], ['S', 'Split the clip at the playhead'], ['Ctrl D', 'Duplicate the selected clips'], ['Delete', 'Delete the selected clips'], ['Shift click', 'Select several clips or tracks'], ['Drag empty space', 'Select with a box'], ['L', 'Repeat part of the song'], ['Ctrl A', 'Select every clip'], ['Alt Up, Down', 'Move the focused track'], ['Ctrl Z', 'Undo. Add Shift to redo'], ['Ctrl S', 'Save a project file'], ['Ctrl E', 'Export'], ['Left, Right', 'Move the clip or playhead'], ['Ctrl scroll', 'Zoom'], ['Middle button', 'Drag to scroll']].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
      <details><summary>Sound credits</summary><p>Adlibs: recordings from Freesound by metrostock99, Sadiquecat, unfa, schroedel, jayfrosting, dastudiospr and wenter13 (public domain). Counting and calls: <a href="https://www.tensorflow.org/datasets/catalog/speech_commands" target="_blank" rel="noopener">Speech Commands</a> by Google, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, cleaned up and levelled. Piano, organ, guitars, bass, strings, trumpet and saxophone: <a href="https://github.com/gleitz/midi-js-soundfonts" target="_blank" rel="noopener">FluidR3 GM</a> by Frank Wen, via Benjamin Gleitzman, <a href="https://creativecommons.org/licenses/by/3.0/us/" target="_blank" rel="noopener">CC BY 3.0</a>, a selection with pitches shifted. Drum kit: <a href="https://github.com/sfzinstruments/virtuosity_drums" target="_blank" rel="noopener">Virtuosity Drums</a>, played by Austin McMahon, CC0.</p></details>`,
  };
  async function show(t) {
    tab = t; if (t === 'export') await encoders(); box.dataset.on = t; box.innerHTML = views[t](); A.fills(box); s.querySelectorAll('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-pressed', b.dataset.tab === t); if (b.dataset.tab === t) { const r = b.parentElement; r.scrollLeft = b.offsetLeft - r.clientWidth / 2 + b.offsetWidth / 2; } }); s.querySelector('.scroll').scrollTop = 0;
    if (t === 'storage') { const e = await navigator.storage?.estimate?.().catch(() => null), n = (await store.list()).length, sp = s.querySelector('#space'); if (sp) sp.textContent = `${n} project${n === 1 ? '' : 's'}${e?.usage ? `, ${mb(e.usage)} including the app` : ''}${e?.quota ? `. About ${mb(e.quota - e.usage)} still free` : ''}.`; if (await navigator.storage?.persisted?.().catch(() => false)) kept(true); }
    onNow = sync.on; if (t === 'sync') { syncState(); const c = s.querySelector('#scode'); if (c) { c.oninput = () => { if (c.selectionStart === c.value.length) c.value = showCode(tidyCode(c.value)); s.querySelector('.err').hidden = true; }; c.onkeydown = e => { if (e.key === 'Enter') join(s.querySelector('[data-do=syncjoin]')); }; } }
    if (t === 'recording') { const m = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || []).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'), h = s.querySelector('#mics'); if (h && m.some(d => d.label)) h.innerHTML = choose('o-mic', [['', 'Default'], ...m.map((d, i) => [d.deviceId, d.label || `Microphone ${i + 1}`])], set.mic).replace('<select', '<select data-k="mic"'); }
  }
  const syncState = () => { const a = s.querySelector('#syncst'), n = s.querySelector('#syncnote'); if (!a) return; a.textContent = sync.busy ? 'Syncing…' : sync.bad ? 'Not fully synced' : sync.at ? 'Up to date' : 'Syncing is on'; n.textContent = sync.note || (sync.at ? `Last synced at ${new Date(sync.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.` : 'Projects sync a little while after you change them.'); s.querySelector('[data-do=syncnow]').disabled = sync.busy; };
  let onNow = sync.on; const syncSay = () => { if (!s.isConnected || !s.querySelector('.tabs')) return bus.removeEventListener('sync', syncSay); if (tab !== 'sync') return; if (sync.on !== onNow || (!sync.on && !s.querySelector('#scode'))) { onNow = sync.on; show('sync'); } else syncState(); }; bus.addEventListener('sync', syncSay);
  const busy = async (b, words, fn) => { const was = b.textContent, err = s.querySelector('.err'); b.disabled = true; b.textContent = words; if (err) err.hidden = true; try { await fn(); return true; } catch (e) { const m = e instanceof SyncError ? e.message : 'That didn’t work. Try again.'; if (err?.isConnected) { err.textContent = m; err.hidden = false; } else A.toast(m); } finally { if (b.isConnected) { b.disabled = false; b.textContent = was; } } };
  const copy = async (v, said) => { try { await navigator.clipboard.writeText(v); A.toast(said); } catch { A.toast('This browser won’t copy. Select the code instead.'); } };
  const join = b => busy(b, 'Checking…', () => joinSync(s.querySelector('#scode').value));
  const kept = yes => { const k = s.querySelector('#kept'); if (!k) return; k.textContent = yes ? 'On. The browser won’t clear them by itself.' : 'This browser said no. Installing Offcut usually allows it.'; if (yes) k.closest('.opt').querySelector('button').hidden = true; };
  s.addEventListener('change', e => { const k = e.target.dataset.k; if (k && e.target.type !== 'range') put(k, e.target.type === 'checkbox' ? e.target.checked : k === 'count' ? +e.target.value : e.target.value.trim?.() ?? e.target.value); });
  s.addEventListener('input', e => { if (e.target.id === 'cbg' || e.target.id === 'cac') { pick[e.target.id === 'cbg' ? 'bg' : 'accent'] = e.target.value; A.recolor(); const o = s.querySelector('[data-t=own]'); o.outerHTML = own(); } else if (e.target.type === 'range') { put(e.target.dataset.k, +e.target.value); A.fills(box); } });
  s.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) return show(b.dataset.tab); if (b.dataset.t) { pick.id = b.dataset.t; A.recolor(); const y = s.querySelector('.scroll').scrollTop; await show('display'); s.querySelector('.scroll').scrollTop = y; return; }
    if (b.id === 'srvgo') A.serverSheet(); if (b.id === 'inst') A.install(); const go = b.dataset.do; if (go !== 'syncdel') sure = false;
    if (go === 'syncstart' && await busy(b, 'Starting…', startSync)) A.toast('Syncing is on. Use the code on your other devices.'); if (go === 'syncjoin' && await join(b)) A.toast('This device is syncing now.'); if (go === 'syncnow') syncNow(); if (go === 'synccopy') copy(showCode(sync.code), 'Code copied.'); if (go === 'synclink') copy(`${location.origin}/#sync=${sync.code}`, 'Link copied. Only open it on your own devices.');
    if (go === 'syncstop') { stopSync(); A.toast('This device stopped syncing.'); } if (go === 'syncdel') { if (!sure) { sure = true; show('sync'); } else { sure = false; if (await busy(b, 'Deleting…', deleteSync)) A.toast('The online copy is deleted.'); } }
    if (go === 'export') exportPage(); if (go === 'projects') projectsPage(); if (go === 'file') saveProjectFile(); if (go === 'reset') { reset(); A.toast('Settings are back to normal.'); } if (go === 'keep') kept(await navigator.storage?.persist?.().catch(() => false));
  });
  await show(tab);
}
