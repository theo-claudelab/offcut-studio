// Colours for the whole app, page and canvases alike.
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), str = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = hex(a), y = hex(b); return str(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = h => { const [r, g, b] = hex(h).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const COLORS = ['#ff7a59', '#ffd166', '#ff9ecb', '#7fd1f7', '#8be0b4', '#c9b6ff', '#ffb347', '#f4ede4'];
export const WINE = [...COLORS];
export const THEMES = [
  { id: 'graphite', name: 'Graphite', bg: '#1a1b1e', low: '#111214', up: '#25272b', up2: '#373a40', ink: '#eceae6', dim: '#a8a9ae', accent: '#e8734f', hi: '#d8b465', clips: ['#e07f60', '#d8b465', '#cc8fb0', '#6fabd0', '#7dba97', '#a497d6', '#d3965a', '#b9b6ae'] },
  { id: 'wine', name: 'Wine', bg: '#24101b', low: '#1a0a13', up: '#371a2a', up2: '#4d273c', ink: '#fff1e6', dim: '#cfaeb8', accent: '#ff6a4d', hi: '#ffd166', clips: WINE },
  { id: 'reef', name: 'Reef', bg: '#07303b', accent: '#ff8a5c', hi: '#7df0d4', clips: ['#ff8a5c', '#7df0d4', '#ffe08a', '#5cc8f2', '#ffb3c7', '#a5e887', '#b9c4ff', '#e8f6f2'] },
  { id: 'forest', name: 'Forest', bg: '#14291b', accent: '#f4b13e', hi: '#c5e86c', clips: ['#f4b13e', '#c5e86c', '#f08a5d', '#8fd6b5', '#f5dfa0', '#7fc4d8', '#e7a3b5', '#eef0dc'] },
  { id: 'arcade', name: 'Arcade', bg: '#1b1550', accent: '#ff4fa0', hi: '#4df3e3', clips: ['#ff6fb0', '#4df3e3', '#ffe94f', '#8f9dff', '#ff9d5c', '#7dff9b', '#d59bff', '#eef0ff'] },
  { id: 'mono', name: 'Mono', bg: '#141414', accent: '#f2f2f2', hi: '#bdbdbd', clips: ['#f2f2f2', '#c9c9c9', '#9d9d9d', '#dedede', '#b2b2b2', '#8c8c8c', '#d3d3d3', '#a8a8a8'] },
  { id: 'daylight', name: 'Daylight', bg: '#ffffff', accent: '#ff5a36', hi: '#ffd23f', clips: ['#ff7f61', '#ffd23f', '#ff9cc2', '#6cc5f5', '#77d6a2', '#b9a5fa', '#ffab4a', '#c4cbd6'] },
  { id: 'bubblegum', name: 'Bubblegum', bg: '#ffd6e6', accent: '#e0246f', hi: '#fff07a', clips: ['#ff7fae', '#fff07a', '#7fdcd2', '#a9b6ff', '#ffb07c', '#d7a2f5', '#a5e88f', '#ffffff'] },
];
export const C = {}; // what the canvases draw with
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const pick = read('offcut-theme', { id: 'graphite', bg: '#1d2b53', accent: '#ff9a3c' });
export const chosen = () => THEMES.find(t => t.id === pick.id) || { id: 'own', bg: pick.bg, accent: pick.accent, hi: contrast(pick.accent, '#ffd166') > 1.35 ? '#ffd166' : '#8be0b4', clips: [pick.accent, ...WINE.filter(c => contrast(c, pick.accent) > 1.05 || c !== pick.accent)].slice(0, 8).map((c, i) => i ? c : lum(c) < 0.18 ? mix(c, '#ffffff', 0.45) : c) };
export function palette(t) {
  const dark = contrast(t.bg, '#ffffff') > contrast(t.bg, '#1c1016'), ink = t.ink || (dark ? mix('#ffffff', t.bg, 0.05) : mix('#1c1016', t.bg, 0.05)), best = c => contrast(c, '#1f0f17') >= contrast(c, '#ffffff') ? '#1f0f17' : '#ffffff';
  let dim = 0.3; while (dim > 0 && contrast(mix(ink, t.bg, dim), t.up || mix(t.bg, ink, 0.1)) < 4.6) dim -= 0.05;
  return { bg: t.bg, low: t.low || mix(t.bg, dark ? '#000000' : ink, dark ? 0.32 : 0.06), up: t.up || mix(t.bg, ink, dark ? 0.1 : 0.1), up2: t.up2 || mix(t.bg, ink, dark ? 0.21 : 0.2), ink, dim: t.dim || mix(ink, t.bg, Math.max(0, dim)), accent: t.accent, hi: t.hi, on: '#1f0f17', onA: best(t.accent), dark };
}
export function applyTheme(save) {
  const t = chosen(), p = palette(t), root = document.documentElement; Object.assign(C, p); COLORS.splice(0, 8, ...t.clips);
  for (const k of ['bg', 'low', 'up', 'up2', 'ink', 'dim', 'accent', 'hi', 'on', 'onA']) root.style.setProperty('--' + k, p[k]);
  COLORS.forEach((c, i) => root.style.setProperty('--k' + i, c)); root.style.colorScheme = p.dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', p.bg); if (save) try { localStorage.setItem('offcut-theme', JSON.stringify(pick)); } catch {}
}
applyTheme();
