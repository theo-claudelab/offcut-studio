// Everything the person can set, kept on this device.
const KEY = 'offcut-settings';
export const DEFAULTS = {
  size: 'auto', lanes: 'auto', clips: 'detail', motion: true, ruler: 'time', grid: 'auto', follow: true,
  count: 1, metro: false, click: 0.35, mic: '', echo: false, noise: false, agc: false, sort: 'recent',
  what: 'mix', format: 'mp3', kbps: 256, bits: 24, rate: 44100, channels: 2, level: 'as', fade: 0, artist: '', projectAudio: 'flac', favs: '',
};
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const set = { ...DEFAULTS, ...saved() };
for (const k in DEFAULTS) if (typeof set[k] !== typeof DEFAULTS[k]) set[k] = DEFAULTS[k];
const watchers = [];
export const watch = fn => watchers.push(fn);
export function put(k, v) { if (typeof k === 'object') Object.assign(set, k); else set[k] = v; try { localStorage.setItem(KEY, JSON.stringify(set)); } catch {} applySize(); watchers.forEach(f => f(k)); }
export const reset = () => put({ ...DEFAULTS, favs: set.favs }); // favorite loops aren't a setting to put back

const still = matchMedia('(prefers-reduced-motion:reduce)');
export const calm = { get matches() { return still.matches || !set.motion; } };
// One number scales the whole interface. Pages use it through rem, canvases through ui.u.
export const ui = { u: 1 };
const SIZES = { small: 0.86, medium: 1, large: 1.18, xl: 1.38 };
export function autoSize() {
  const w = innerWidth, short = Math.min(w, innerHeight);
  if (matchMedia('(pointer:coarse)').matches) return short < 360 ? 0.92 : short < 600 ? 1 : 1.08;
  return w < 1100 ? 0.92 : w < 2200 ? 1 : 1.18;
}
export function applySize() {
  const r = document.documentElement; r.style.fontSize = (SIZES[set.size] || autoSize()) * 100 + '%'; ui.u = parseFloat(getComputedStyle(r).fontSize) / 16 || 1; r.classList.toggle('calm', calm.matches);
  const w = innerWidth / ui.u, h = innerHeight / ui.u, one = w >= 1080 || (h < 480 && w >= 640), flag = (n, on) => r.classList.toggle(n, on); // layout depends on how much fits, so it follows the interface size too
  flag('one', one); flag('brief', one && w < 1080); flag('snug', one && w < 1300); flag('narrow', w < 416 || (one && w < 800)); flag('tiny', w < 330);
}
applySize(); addEventListener('resize', () => { const was = ui.u; applySize(); if (was !== ui.u) watchers.forEach(f => f('size')); });
still.addEventListener?.('change', applySize);
