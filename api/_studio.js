// Keeps each synced studio: one "box" (projects, settings, server link) and the pieces of its sounds.
// Everything arrives already encrypted. The sync code never gets here, only a token made from it.
import { createHash } from 'node:crypto';
const num = (k, d) => Number(process.env[k]) || d, MB = 1e6;
const EACH = num('SYNC_MB_EACH', 250) * MB, ALL = num('SYNC_MB_ALL', 900) * MB, STUDIOS = num('SYNC_STUDIOS', 10); // sized for the free storage plan
const PIECE = 4.2 * MB, FRESH = 10 * 60e3;
const say = (status, error) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
const gone = e => /not.?found|does not exist/i.test(e?.name + e?.message), clash = e => /precondition|already exists/i.test(e?.name + ' ' + e?.message);

export function studio({ get, put, del, list }) {
  let seen = null; // what's stored, listed rarely because listing counts against the plan
  async function stock(maxAge = FRESH) {
    if (seen && Date.now() - seen.at < maxAge) return seen;
    const files = new Map(); let cursor;
    do { const r = await list({ prefix: 'b/', limit: 1000, cursor }); for (const b of r.blobs) files.set(b.pathname, b.size); cursor = r.hasMore ? r.cursor : null; } while (cursor);
    return seen = { at: Date.now(), files };
  }
  const total = (s, prefix = '') => { let n = 0; for (const [k, v] of s.files) if (k.startsWith(prefix)) n += v; return n; };
  async function body(req) {
    if (+req.headers.get('content-length') > PIECE) return null;
    const b = Buffer.from(await req.arrayBuffer()); return b.length > 28 && b.length <= PIECE ? b : null;
  }
  const opts = { access: 'private', contentType: 'application/octet-stream', addRandomSuffix: false };

  async function handle(req) {
    const q = new URL(req.url, 'http://x').searchParams, token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (!q.has('box') && !q.has('piece')) return req.method === 'GET' ? Response.json({ sync: true }) : say(400, 'Nothing to do.');
    if (!/^[\w-]{43}$/.test(token)) return say(401, 'That sync code isn’t right.');
    const mine = `b/${createHash('sha256').update(token).digest('hex')}/`, box = mine + 'box', names = (q.get('piece') || '').split(',');
    if (q.has('piece') && (names.length > 100 || !names.every(n => /^[a-z0-9]{16,40}\.\d{1,3}$/.test(n)))) return say(400, 'That isn’t a sound.');
    const path = q.has('box') ? box : mine + names[0];

    if (req.method === 'GET') {
      const r = await get(path, { access: 'private', ...(q.has('box') && { useCache: false, ifNoneMatch: req.headers.get('x-have') || undefined }) }).catch(e => { if (gone(e)) return null; throw e; });
      if (!r) return say(404, 'Nothing is synced with that code.');
      const headers = { 'cache-control': 'no-store', 'x-tag': r.blob.etag };
      if (r.statusCode === 304) return new Response(null, { status: 204, headers });
      return new Response(r.stream, { headers: { ...headers, 'content-type': 'application/octet-stream' } });
    }
    if (req.method === 'PUT') {
      const data = await body(req); if (!data) return say(413, 'That’s too big to sync.');
      if (q.has('box')) {
        const tag = req.headers.get('x-tag');
        if (!tag) { const s = await stock(60e3), n = [...s.files.keys()].filter(k => k.endsWith('/box')).length; if (!s.files.has(box) && n >= STUDIOS) return say(507, 'Syncing is full right now, so new sync codes can’t be made.'); }
        try { const r = await put(box, data, { ...opts, cacheControlMaxAge: 60, ...(tag && { allowOverwrite: true, ifMatch: tag }) }); seen?.files.set(box, data.length); return Response.json({ tag: r.etag }, { headers: { 'cache-control': 'no-store' } }); }
        catch (e) { if (clash(e) || gone(e)) return say(409, 'Another device synced first.'); throw e; }
      }
      let s = await stock(); if (!s.files.has(box) || total(s, mine) + data.length > EACH || total(s) + data.length > ALL) s = await stock(30e3);
      if (!s.files.has(box)) return say(404, 'Nothing is synced with that code.');
      if (total(s, mine) + data.length > EACH || total(s) + data.length > ALL) return say(507, 'There’s no online space left.');
      await put(path, data, { ...opts, allowOverwrite: true }); s.files.set(path, data.length); return Response.json({ ok: true });
    }
    if (req.method === 'DELETE') {
      if (q.has('piece')) { const all = names.map(n => mine + n); await del(all); for (const p of all) seen?.files.delete(p); return Response.json({ ok: true }); }
      const s = await stock(0), all = [...s.files.keys()].filter(k => k.startsWith(mine)); await del(box); // the box first, so other devices see that syncing ended
      for (let i = 0; i < all.length; i += 100) await del(all.slice(i, i + 100)); for (const p of all) s.files.delete(p); return Response.json({ ok: true });
    }
    return say(405, 'That isn’t possible.');
  }
  return async req => { try { return await handle(req); } catch (e) { console.error('sync', req.method, e?.name, e?.message); return say(503, /suspend|quota|limit/i.test(e?.name + e?.message) ? 'Online storage has reached its monthly limit. Your projects are safe on this device.' : 'Syncing isn’t answering right now.'); } };
}
