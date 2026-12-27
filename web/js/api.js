// Talks to the studio server, when there is one. Everything else in the app works without it.
import { toWav, decode } from './core.js';
export const home = () => { try { return localStorage.getItem('offcut-server') || ''; } catch { return ''; } }; // where the studio server is, if not here
const at = p => home() ? home() + '/' + p : p;
export const server = { on: false, links: false, stems: false, checked: false };
export async function checkServer() {
  try {
    const r = await fetch(at('api/health'), { signal: AbortSignal.timeout?.(6000) }), j = await r.json();
    if (j.app === 'offcut') Object.assign(server, { on: true, links: j.links, stems: j.stems }); else server.on = false;
  } catch { server.on = server.links = server.stems = false; }
  server.checked = true; return server;
}
export class UserError extends Error {}
async function call(path, init) {
  let r; try { r = await fetch(at(path), init); } catch (e) { if (e.name === 'AbortError') throw e; throw new UserError('Lost touch with the studio server. Is it still running?'); }
  if (!r.ok) { let m; try { m = (await r.json()).error; } catch {} throw new UserError(m || 'The studio server had a problem.'); }
  return r;
}
async function follow(job, onProgress, signal) {
  let misses = 0;
  while (job.state === 'working') {
    onProgress?.(job.progress, job.stage); await new Promise(r => setTimeout(r, 600));
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    try { job = await (await call(`api/jobs/${job.id}`)).json(); misses = 0; } catch (e) { if (++misses > 4) throw e; }
  }
  if (job.state === 'error') throw new UserError(job.error);
  return job.result;
}
const remote = async m => ({ kind: 'remote', id: m.id, title: m.title, duration: m.duration, video: m.video, url: at(`api/media/${m.id}/preview`),
  peaks: Float32Array.from(await (await call(`api/media/${m.id}/peaks`)).json(), v => v / 255), peakRate: 100 });
export async function importLink(url, onProgress, signal) {
  const job = await (await call('api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) })).json();
  return remote(await follow(job, onProgress, signal));
}
export async function importUpload(file, title, onProgress, signal) {
  onProgress?.(0.02, 'Sending it to the studio server');
  const job = await (await call(`api/upload?name=${encodeURIComponent(title)}`, { method: 'POST', body: file, signal })).json();
  return remote(await follow(job, onProgress, signal));
}
export async function cutRemote(id, a, b) { return decode(await (await call(`api/media/${id}/cut?start=${a.toFixed(3)}&end=${b.toFixed(3)}`)).arrayBuffer()); }
export async function aiStems(buffer, names, onProgress, signal) {
  onProgress(0.01, 'Sending the sound over');
  const job = await (await call('api/stems', { method: 'POST', body: toWav(buffer), signal })).json();
  const res = await follow(job, (p, s) => onProgress(p * 0.95, s), signal), out = {};
  for (const n of names) out[n] = await decode(await (await call(`api/stems/${res.id}/${n}`)).arrayBuffer());
  return out;
}
export function quickStems(buffer, onProgress, signal) {
  return new Promise((ok, no) => {
    const w = new Worker('js/split-worker.js'), left = buffer.getChannelData(0).slice(), right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).slice() : null;
    signal?.addEventListener('abort', () => { w.terminate(); no(new DOMException('Stopped', 'AbortError')); });
    w.onerror = () => { w.terminate(); no(new UserError('This clip was too much for your phone. Try a shorter piece.')); };
    w.onmessage = ({ data }) => {
      if (data.progress !== undefined) return onProgress(data.progress, 'Sorting the sound');
      w.terminate(); const out = {};
      for (const [n, [l, r]] of Object.entries(data.parts)) { const b = out[n] = new AudioBuffer({ length: l.length, numberOfChannels: 2, sampleRate: buffer.sampleRate }); b.copyToChannel(l, 0); b.copyToChannel(r, 1); }
      ok(out);
    };
    w.postMessage({ left, right, rate: buffer.sampleRate }, right ? [left.buffer, right.buffer] : [left.buffer]);
  });
}
