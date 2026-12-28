// Keeps projects, preferences and the server link the same on every device that has the sync code.
// Everything is locked with the code before it leaves the device, so the online copy is unreadable without it.
import { S, buffers, store, emit, on, engine, uid, use, blankSong } from './core.js';
import { set, put, watch, DEFAULTS } from './settings.js';
import { pick, THEMES } from './theme.js';
import { server, linkNow, useLink } from './api.js';
import { packSound, readSound } from './project.js';
import { renderPart } from './instruments.js';

const KEY = 'offcut-sync', LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', PIECE = 4e6, QUIET = 20e3, APART = 180e3; // writes are batched because the free storage plan counts them
const OWN = ['size', 'lanes', 'mic']; // these depend on the device, so they stay put
export const sync = { can: null, on: false, busy: false, note: '', bad: false, at: 0, code: '' };
export class SyncError extends Error { constructor(m, status) { super(m); this.status = status; } }
let me = null, keys = null, last = null, hooks = {}, timer = 0, due = 0, wrote = 0, looked = 0, used = Date.now(), waiting = false, stuck = {}, held = false, since = 0, tries = 0;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
const tell = o => { Object.assign(sync, o); emit('sync'); };

// ---------- Locking ----------
export const tidyCode = c => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
export const showCode = c => c.match(/.{1,4}/g)?.join('-') || '';
const newCode = () => { let c = ''; while (c.length < 16) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) c += LETTERS[b % 31]; } return c; };
const text = s => new TextEncoder().encode(s), url64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
async function unlockWith(code) {
  const raw = await crypto.subtle.importKey('raw', text(code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text('offcut-sync-1'), iterations: 210000 }, raw, 512));
  return { token: url64(bits.slice(0, 32)), aes: await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
async function lock(data, name) { const iv = crypto.getRandomValues(new Uint8Array(12)); return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text(name) }, keys.aes, data)]); }
async function unlock(data, name) { try { return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12), additionalData: text(name) }, keys.aes, data.slice(12)); } catch { throw new SyncError('Something synced couldn’t be read.'); } }
const squeeze = (d, S) => new Response(new Blob([d]).stream().pipeThrough(S)).arrayBuffer();
const packBox = async box => { const d = text(JSON.stringify(box)), z = !!window.CompressionStream; return lock(await new Blob([new Uint8Array([z ? 1 : 0]), z ? await squeeze(d, new CompressionStream('gzip')) : d]).arrayBuffer(), 'box'); };
const openBox = async data => { const d = await unlock(data, 'box'), z = new Uint8Array(d, 0, 1)[0]; return JSON.parse(new TextDecoder().decode(z ? await squeeze(d.slice(1), new DecompressionStream('gzip')) : d.slice(1))); };

// ---------- The online copy ----------
async function call(method, what, { body, headers } = {}) {
  let r; try { r = await fetch('api/sync?' + what, { method, body, headers: { ...headers, authorization: 'Bearer ' + keys.token }, cache: 'no-store', signal: AbortSignal.timeout?.(60000) }); } catch { throw new SyncError('No internet connection.', 0); }
  if (r.ok) return r; let m; try { m = (await r.json()).error; } catch {} throw new SyncError(m || 'Syncing isn’t answering right now.', r.status);
}
async function fetchBox() {
  const r = await call('GET', 'box', { headers: last ? { 'x-have': last.tag } : {} }).catch(e => { e.off = e.status === 404; throw e; }); looked = Date.now();
  if (r.status !== 204) last = { tag: r.headers.get('x-tag'), box: await openBox(await r.arrayBuffer()) };
  if (last.box.v > 1) throw new SyncError('Another device has a newer Offcut. Reload this one to update it.'); return last;
}
async function sendBox(box, tag) {
  const body = await packBox(box); if (body.size > PIECE) throw new SyncError('Your projects have too many notes to sync together.');
  const r = await (await call('PUT', 'box', { body, headers: tag ? { 'x-tag': tag } : {} })).json(); wrote = Date.now(); last = { tag: r.tag, box };
}
const pieces = s => Array.from({ length: s.n }, (_, i) => `${s.p}.${i}`);
async function sendSound(id) {
  if (me.sent?.[id]) return me.sent[id]; // sent before, when the last step didn't finish
  const b = buffers.get(id) || await store.buffer(id); if (!b) throw new SyncError('A sound is missing on this device.');
  const { blob, ...about } = await packSound(b, 16), p = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join(''), s = { p, n: Math.max(1, Math.ceil(blob.size / PIECE)), ...about };
  const names = pieces(s); if (names.length > 999) throw new SyncError('That sound is too long to sync.', 413);
  try { for (const [i, name] of names.entries()) await call('PUT', 'piece=' + name, { body: await lock(await blob.slice(i * PIECE, (i + 1) * PIECE).arrayBuffer(), name) }); }
  catch (e) { if (names.length > 1) drop(names); throw e; }
  (me.sent ||= {})[id] = s; keep(); return s;
}
async function getSound(s) { const all = []; for (const name of pieces(s)) all.push(await unlock(await (await call('GET', 'piece=' + name)).arrayBuffer(), name)); return readSound(await new Blob(all).arrayBuffer(), s); }
const drop = async names => { for (let i = 0; i < names.length; i += 100) await call('DELETE', 'piece=' + names.slice(i, i + 100).join(',')).catch(() => {}); };

// ---------- What there is to compare ----------
const made = song => { const m = new Map(); for (const c of song.clips) if (!m.get(c.buf)) m.set(c.buf, c.part || null); return m; }; // sound -> the notes that make it, if it has any
const same = (a, b) => JSON.stringify({ ...a, touched: 0 }) === JSON.stringify({ ...b, touched: 0 });
const prefsNow = () => JSON.stringify([Object.keys(DEFAULTS).filter(k => !OWN.includes(k)).sort().map(k => [k, set[k]]), { id: pick.id, bg: pick.bg, accent: pick.accent }]);
function usePrefs(json) {
  const [list, theme] = JSON.parse(json), o = {}; for (const [k, v] of list) if (k in DEFAULTS && !OWN.includes(k) && typeof v === typeof DEFAULTS[k]) o[k] = v;
  if (theme && (theme.id === 'own' || THEMES.some(t => t.id === theme.id)) && [theme.bg, theme.accent].every(c => /^#[0-9a-f]{6}$/i.test(c))) Object.assign(pick, theme); put(o); hooks.recolor();
}
const nearby = l => /^http:/.test(l.at); // an address that only works on this computer
const linkText = () => { const l = linkNow(); return l.at && l.key ? JSON.stringify(l) : ''; };
let finger = false; for (const [n, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) addEventListener(n, () => { finger = v; used = Date.now(); }, true); addEventListener('keydown', () => { used = Date.now(); }, true);
const inUse = id => id === S.song.id && (engine.playing || engine.rec || finger || !!document.querySelector('dialog[open]')); // don't swap a song out from under someone
const kind = () => matchMedia('(pointer:coarse)').matches ? 'phone' : 'computer';

// ---------- Syncing ----------
async function takeSong(song, box) { // brings one project here, sounds first
  const need = made(song), got = []; let from;
  try {
    for (const [id, part] of need) {
      if (await store.has(id)) { store.hold.add(id); got.push(id); if (await store.has(id)) continue; }
      if (!part && !box.sounds[id]) throw new SyncError('A sound is missing from the online copy.');
      store.hold.add(id); got.push(id); await store.writeBuffer(id, part ? await renderPart(part) : await getSound(box.sounds[id]));
    }
    from = (await store.get(song.id))?.touched; if (from !== undefined && from !== me.songs[song.id] && from !== song.touched) return false; // changed here meanwhile: next time round
    if (song.id === S.song.id) { if (inUse(song.id)) return false; await store.save(); if (S.song.touched !== from) return false; const at = engine.pos; await store.put(structuredClone(song)); await store.open(song.id); engine.seek(at); hooks.toast(`“${song.name}” was updated from your other device.`); }
    else await store.put(structuredClone(song));
    return true;
  } finally { for (const id of got) store.hold.delete(id); }
}
async function split(song) { // both devices changed it: this device's version becomes its own project
  const id = uid(), name = `${song.name} (${kind()} version)`.slice(0, 60), old = song.id, now = Date.now();
  if (S.song.id === old) { const turn = j => { const x = JSON.parse(j); x.id = id; x.name = name; return JSON.stringify(x); }; S.song.id = id; S.song.name = name; S.song.touched = now; S.undo = S.undo.map(turn); S.redo = S.redo.map(turn); await store.save(); emit('change'); }
  else await store.put({ ...song, id, name, touched: now });
  hooks.toast(`“${song.name}” was changed on two devices, so both versions are kept.`);
}
async function round() {
  await store.save(); const { tag, box: old } = await fetchBox(), box = structuredClone(old), first = !me.joined; let dirty = false, later = false; const trouble = [], sent = [];
  box.songs ||= {}; box.sounds ||= {}; sync.why = '';
  // Preferences and the server link: whichever side changed wins. On a new device that's the synced ones.
  let p = prefsNow(), l = linkText(); const far = box.prefs;
  if (box.prefs && (first || (p === me.prefs && box.prefs !== me.farPrefs))) { if (box.prefs !== p) { const mine = set.favs; usePrefs(box.prefs); if (first && mine) put('favs', [...new Set([...set.favs.split(','), ...mine.split(',')].filter(Boolean))].join()); p = prefsNow(); if (first && mine) { dirty ||= box.prefs !== p; box.prefs = p; } } } else if (first || p !== me.prefs) { box.prefs = p; dirty ||= p !== far; }
  const was = { prefs: p, farPrefs: box.prefs, link: me.link, farLink: me.farLink };
  if (!(l && nearby(JSON.parse(l)))) {
    const theirs = box.link || ''; if (first ? theirs && !(l && server.on) : l === me.link && theirs !== me.farLink) { if (theirs !== l) { await useLink(theirs ? JSON.parse(theirs) : {}); hooks.link(); l = theirs; } } else if (theirs !== l) { box.link = l; dirty = true; }
    was.link = l; was.farLink = box.link || '';
  }

  const here = new Map((await store.all()).filter(s => !s.demo).map(s => [s.id, s]));
  for (const [id, song] of here) { const B = me.songs[id], R = box.songs[id]; if (R && song.touched !== B && R.touched !== B && R.touched !== song.touched) { if (same(song, R)) { me.songs[id] = song.touched; continue; } if (inUse(id)) { later = true; continue; } await split(song); me.songs[id] = song.touched; } }
  if (later) here.clear(); else { here.clear(); for (const s of await store.all()) if (!s.demo) here.set(s.id, s); }
  const ids = [...new Set([...here.keys(), ...Object.keys(box.songs), ...Object.keys(me.songs)])].sort((a, b) => (box.songs[b]?.touched || 0) - (box.songs[a]?.touched || 0));
  if (!later) for (const id of ids) {
    const L = here.get(id), R = box.songs[id], B = me.songs[id], name = (L || R)?.name;
    try {
      if (L && R && L.touched === R.touched) me.songs[id] = L.touched;
      else if (R && (!L ? !(me.gone?.includes(id) && R.touched === B) : L.touched === B)) { if (inUse(id)) { later = true; continue; } tell({ note: `Getting “${name}”` }); if (await takeSong(R, box)) { me.songs[id] = R.touched; me.gone = me.gone?.filter(x => x !== id); } else later = true; }
      else if (!L && R) { delete box.songs[id]; dirty = true; sent.push([id]); }
      else if (L && !R && B === L.touched) { // deleted on another device
        if (inUse(id) || (id === S.song.id && S.song.touched !== L.touched)) { later = true; continue; } if (id === S.song.id) { const next = [...here.values()].filter(s => s.id !== id && box.songs[s.id]).sort((a, b) => b.touched - a.touched)[0]; if (!next || !await store.open(next.id)) use(blankSong()); hooks.toast(`“${name}” was deleted on your other device.`); hooks.fit(); }
        await store.remove(id, true); delete me.songs[id];
      } else if (L) {
        if (stuck[id] === L.touched) { trouble.push(name); continue; }
        for (const [buf, part] of made(L)) if (!part && !box.sounds[buf]) { tell({ note: `Sending “${name}”` }); box.sounds[buf] = await sendSound(buf); }
        box.songs[id] = L; dirty = true; sent.push([id, L.touched]);
      } else delete me.songs[id];
    } catch (e) { if (!me || [0, 401, 503].includes(e.status)) throw e; console.warn('Sync', name, e); if (e.status === 413 || e.status === 507) stuck[id] = L?.touched; trouble.push(name); sync.why = e instanceof SyncError ? e.message : ''; }
    keep();
  }
  const live = new Set(Object.values(box.songs).flatMap(s => [...made(s)].filter(([, part]) => !part).map(([b]) => b))), unused = [], loose = Object.entries(me.sent || {}).filter(([b]) => !live.has(b)).flatMap(([, s]) => pieces(s));
  for (const [b, s] of Object.entries(box.sounds)) if (!live.has(b)) { if (!me.sent?.[b]) unused.push(...pieces(s)); delete box.sounds[b]; }
  if (dirty) await sendBox(box, tag); // refused if another device got in first; then the whole round runs again
  for (const [id, t] of sent) t ? me.songs[id] = t : delete me.songs[id];
  Object.assign(me, was, { joined: true, sent: {}, gone: (me.gone || []).filter(id => box.songs[id]) }); keep(); if (dirty) loose.push(...unused); if (loose.length) await drop(loose);
  if (first && S.song.demo && Object.keys(box.songs).length) { const n = Object.values(box.songs).sort((a, b) => b.touched - a.touched)[0]; if (!engine.playing && await store.open(n.id)) hooks.fit(); }
  return { later, trouble };
}
async function run() {
  if (!me || sync.busy) { waiting ||= sync.busy; return; } if (engine.rec) return nudge(QUIET);
  clearTimeout(timer); due = 0; held = false; tell({ busy: true, note: 'Checking', bad: false }); let again = 0;
  try {
    const go = async () => { for (let i = 0; ; i++) try { return await round(); } catch (e) { if (e.status !== 409 || i > 3) throw e; last = null; await new Promise(r => setTimeout(r, 300 + Math.random() * 900)); } };
    const r = navigator.locks ? await navigator.locks.request(KEY, async () => { me = read() || me; return go(); }) : await go(); tries = 0; // one tab at a time
    tell({ busy: false, at: Date.now(), bad: r.trouble.length > 0, note: r.trouble.length ? `${r.trouble.map(n => `“${n}”`).join(', ')} couldn’t be synced. ${sync.why || ''}` : r.later ? 'Changes from another device are waiting until you stop using this project.' : '' }); if (r.later) held = true;
  } catch (e) {
    if (!me) return tell({ busy: false, note: '', bad: false }); // turned off meanwhile
    if (e.off && me.joined) { forget(); hooks.toast('The online copy was deleted, so syncing is off. Your projects are still here.'); return tell({ busy: false }); }
    console.warn('Sync', e); tell({ busy: false, bad: true, note: e instanceof SyncError ? e.message : 'Syncing had a problem. It will try again.' }); again = Math.min(60e3 * 2 ** tries++, 30 * 60e3);
  }
  if (waiting) { waiting = false; if (!again) nudge(); } if (again) nudge(again, true);
}
export function nudge(wait = QUIET, exact) { // syncs soon, but not too often
  if (!me) return; if (sync.busy && !exact) { waiting = true; return; } if (!due) since = Date.now();
  const at = exact ? Date.now() + wait : Math.min(Math.max(Date.now() + wait, wrote + APART), Math.max(since, wrote) + 300e3); if (exact && due && due < at) return;
  due = at; clearTimeout(timer); timer = setTimeout(run, Math.max(0, at - Date.now()));
}
export const syncNow = () => { stuck = {}; return run(); };
function forget() { try { localStorage.removeItem(KEY); } catch {} me = keys = last = null; clearTimeout(timer); due = 0; stuck = {}; Object.assign(sync, { on: false, code: '', note: '', bad: false, at: 0 }); }

export async function startSync() { // a new code, with this device's things as the first copy
  const code = newCode(); keys = await unlockWith(code);
  try { last = null; await sendBox({ v: 1, songs: {}, sounds: {}, prefs: '', link: '' }); } catch (e) { keys = last = null; throw e; }
  me = { code, songs: {} }; keep(); tell({ on: true, code }); navigator.storage?.persist?.().catch(() => {}); run();
}
export async function joinSync(typed) {
  const code = tidyCode(typed); if (code.length !== 16) throw new SyncError('A sync code has 16 letters and numbers.'); if (me) { if (code === me.code) return; throw new SyncError('This device is already syncing with another code. Stop that first.'); }
  keys = await unlockWith(code); last = null; try { await fetchBox(); } catch (e) { keys = last = null; if (e.status === 404) throw new SyncError('Nothing is synced with that code. Check each letter.'); throw e; }
  me = { code, songs: {} }; keep(); tell({ on: true, code }); navigator.storage?.persist?.().catch(() => {}); run();
}
export const stopSync = () => { forget(); emit('sync'); };
export async function deleteSync() { await call('DELETE', 'box'); forget(); emit('sync'); }

export async function initSync(h) {
  hooks = h; const saved = read();
  on('change', () => nudge()); on('stored', () => sync.busy || nudge()); on('link', () => nudge(1500, true)); on('prefs', () => sync.busy || nudge()); watch(k => { if (k !== 'size' && !sync.busy) nudge(); });
  on('removed', id => { if (me?.songs[id] !== undefined) { (me.gone ||= []).push(id); keep(); nudge(); } });
  document.addEventListener('visibilitychange', () => { if (!me) return; if (document.hidden) { if (due && Date.now() - wrote > QUIET) run(); } else if (Date.now() - looked > 15e3) run(); });
  addEventListener('focus', () => { used = Date.now(); if (me && Date.now() - looked > 60e3) run(); }); addEventListener('online', () => me && run());
  addEventListener('storage', e => { if (e.key !== KEY) return; if (!e.newValue && me) { forget(); emit('sync'); } });
  setInterval(() => { if (held && me && !sync.busy && !inUse(S.song.id)) run(); }, 3e3);
  setInterval(() => { if (me && !document.hidden && Date.now() - used < 600e3 && Date.now() - looked > 110e3 && !engine.playing) run(); }, 20e3); // looks for news while someone is here
  if (isSecureContext && crypto.subtle) try { sync.can = !!(await (await fetch('api/sync', { cache: 'no-store', signal: AbortSignal.timeout?.(8000) })).json()).sync; } catch { sync.can = saved ? true : navigator.onLine ? false : null; } else sync.can = false;
  if (saved?.code && !me) { me = saved; me.songs ||= {}; keys = await unlockWith(me.code); tell({ on: true, code: me.code }); run(); } else emit('sync');
}
