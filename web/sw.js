// Makes Offcut installable and usable offline. App files come from the network first so updates arrive; instrument sounds never change, so they come from the saved copy.
const APP = 'offcut-app-11', SOUNDS = 'offcut-sounds-1';
const SHELL = ['./', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'fonts/unbounded.woff2', 'fonts/figtree.woff2', 'vendor/lamejs.iife.js', ...['app', 'api', 'core', 'demo', 'encode', 'export-worker', 'icons', 'instruments', 'loops', 'looplib', 'mp3-worker', 'pages', 'player', 'project', 'recorder-worklet', 'settings', 'space', 'spacepage', 'split-worker', 'stretch-worker', 'theme', 'timeline', 'trimmer', 'sync'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== APP && x !== SOUNDS).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), key = u.origin + u.pathname, sound = u.pathname.includes('/sounds/');
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  const net = () => fetch(e.request).then(r => { if (r.status === 200) { const copy = r.clone(); e.waitUntil(caches.open(sound ? SOUNDS : APP).then(c => c.put(key, copy))); } return r; });
  e.respondWith(sound ? caches.match(key).then(r => r || net()) : net().catch(async () => (await caches.match(key)) || Response.error()));
});
