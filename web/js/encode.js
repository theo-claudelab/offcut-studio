// Audio file formats, loudness and zip archives. Pure functions: no page elements, so a worker can use them.
const ascii = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255), utf8 = s => new TextEncoder().encode(s);
export const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const be32 = v => new Uint8Array([v >>> 24, v >>> 16, v >>> 8, v]), be16 = v => new Uint8Array([v >>> 8, v]), le32 = v => new Uint8Array([v, v >>> 8, v >>> 16, v >>> 24]);
const clamp1 = v => v > 1 ? 1 : v < -1 ? -1 : v;
const VENDOR = 'Offcut';

// ---------- Level ----------
// Integrated loudness in LUFS (ITU-R BS.1770: two filters, then 400 ms blocks with gating).
export function loudness(ch, rate) {
  const biquad = (b, a, x) => { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
  let K = Math.tan(Math.PI * 1681.974450955533 / rate), Q = 0.7071752369554196; const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416; let d = 1 + K / Q + K * K;
  const b1 = [(Vh + Vb * K / Q + K * K) / d, 2 * (K * K - Vh) / d, (Vh - Vb * K / Q + K * K) / d], a1 = [1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d];
  K = Math.tan(Math.PI * 38.13547087602444 / rate); Q = 0.5003270373238773; d = 1 + K / Q + K * K; const b2 = [1, -2, 1], a2 = [1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d];
  const hop = Math.round(rate / 10), n = Math.floor(ch[0].length / hop), steps = new Float64Array(n);
  for (const c of ch) { const y = biquad(b2, a2, biquad(b1, a1, c)); for (let i = 0; i < n; i++) { let e = 0; for (let j = i * hop; j < (i + 1) * hop; j++) e += y[j] * y[j]; steps[i] += e / hop; } }
  const blocks = []; for (let i = 0; i + 4 <= n; i++) blocks.push((steps[i] + steps[i + 1] + steps[i + 2] + steps[i + 3]) / 4);
  const L = e => -0.691 + 10 * Math.log10(e), mean = a => a.reduce((s, v) => s + v, 0) / a.length, loud = blocks.filter(e => L(e) > -70); if (!loud.length) return -Infinity;
  const gate = L(mean(loud)) - 10; return L(mean(loud.filter(e => L(e) > gate)));
}
export const peak = ch => { let m = 0; for (const c of ch) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > m) m = v; } return m; };
// Changes the level, fades the end and folds to mono. Never pushes the peak above -1 dB when raising the level.
export function finish(ch, rate, { level = 'as', lufs = -14, fade = 0, mono = false } = {}) {
  if (mono && ch.length > 1) { const m = new Float32Array(ch[0].length); for (let i = 0; i < m.length; i++) m[i] = (ch[0][i] + ch[1][i]) / 2; ch = [m]; }
  let gain = 1; const top = peak(ch), room = top ? 10 ** (-1 / 20) / top : 1;
  if (level === 'peak') gain = room; else if (level === 'lufs') { const l = loudness(ch.length > 1 ? ch : [ch[0], ch[0]], rate); if (isFinite(l)) gain = Math.min(room, 10 ** ((lufs - l) / 20)); }
  const n = ch[0].length, f = Math.min(n, Math.round(fade * rate));
  if (gain !== 1 || f) for (const c of ch) { for (let i = 0; i < n; i++) c[i] *= gain; for (let i = 0; i < f; i++) { const k = 1 - (i + 1) / f; c[n - f + i] *= k * k * (3 - 2 * k); } }
  return { ch, gain, limited: level === 'lufs' && gain === room };
}
// Whole-number samples. 16-bit gets a touch of noise so quiet fades don't turn gritty.
function ints(c, bits, dither = bits === 16) { const top = 2 ** (bits - 1), out = new Int32Array(c.length); for (let i = 0; i < c.length; i++) { const v = clamp1(c[i]) * (top - 1) + (dither && c[i] ? Math.random() - Math.random() : 0); out[i] = Math.max(-top, Math.min(top - 1, Math.round(v))); } return out; }

// ---------- WAV and AIFF ----------
export function wav(ch, rate, bits = 16, tags = {}) {
  const n = ch[0].length, C = ch.length, by = bits / 8, size = n * C * by, info = [];
  for (const [k, v] of [['INAM', tags.title], ['IART', tags.artist]]) if (v) { const t = join([utf8(v), new Uint8Array(1)]); info.push(ascii(k), le32(t.length), t, new Uint8Array(t.length % 2)); }
  const list = info.length ? (b => join([ascii('LIST'), le32(b.length + 4), ascii('INFO'), b]))(join(info)) : new Uint8Array(0);
  const h = new DataView(new ArrayBuffer(44)), put = (o, s) => ascii(s).forEach((x, i) => h.setUint8(o + i, x)), pad = size % 2;
  put(0, 'RIFF'); h.setUint32(4, 36 + size + pad + list.length, true); put(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, bits === 32 ? 3 : 1, true); h.setUint16(22, C, true); h.setUint32(24, rate, true); h.setUint32(28, rate * C * by, true); h.setUint16(32, C * by, true); h.setUint16(34, bits, true); put(36, 'data'); h.setUint32(40, size, true);
  return new Blob([h.buffer, pcm(ch, bits, true), new Uint8Array(pad), list], { type: 'audio/wav' });
}
function pcm(ch, bits, little) {
  const n = ch[0].length, C = ch.length;
  if (bits === 32) { const o = new Float32Array(n * C); ch.forEach((c, k) => { for (let i = 0; i < n; i++) o[i * C + k] = c[i]; }); return new Uint8Array(o.buffer); }
  const by = bits / 8, o = new Uint8Array(n * C * by);
  ch.forEach((c, k) => { const s = ints(c, bits); for (let i = 0, p = k * by; i < n; i++, p += C * by) { const v = s[i]; if (by === 2) { o[p + (little ? 0 : 1)] = v; o[p + (little ? 1 : 0)] = v >> 8; } else { o[p + (little ? 0 : 2)] = v; o[p + 1] = v >> 8; o[p + (little ? 2 : 0)] = v >> 16; } } });
  return o;
}
export function aiff(ch, rate, bits = 16, tags = {}) {
  const chunk = (id, d) => join([ascii(id), be32(d.length), d, new Uint8Array(d.length % 2)]), n = ch[0].length;
  const e = Math.floor(Math.log2(rate)), ext = new Uint8Array(10); ext.set(be16(16383 + e)); ext.set(be32(rate * 2 ** (31 - e)), 2); // the rate, as an 80-bit float
  const text = [['NAME', tags.title], ['AUTH', tags.artist]].filter(t => t[1]).map(([k, v]) => chunk(k, utf8(v)));
  const body = join([ascii('AIFF'), chunk('COMM', join([be16(ch.length), be32(n), be16(bits), ext])), ...text, chunk('SSND', join([new Uint8Array(8), pcm(ch, bits, false)]))]);
  return new Blob([ascii('FORM'), be32(body.length), body], { type: 'audio/aiff' });
}

// ---------- FLAC ----------
const crc8 = new Uint8Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 128 ? i << 1 ^ 7 : i << 1; return i; }), crc16 = new Uint16Array(256).map((_, i) => { i <<= 8; for (let k = 0; k < 8; k++) i = i & 32768 ? i << 1 ^ 0x8005 : i << 1; return i; });
class Bits {
  constructor(n) { this.b = new Uint8Array(n); this.n = 0; this.cur = 0; this.fill = 0; }
  put(v, n) { while (n > 0) { const k = Math.min(n, 8 - this.fill); n -= k; this.cur = this.cur << k | (v >>> n & (1 << k) - 1); this.fill += k; if (this.fill === 8) { if (this.n === this.b.length) { const b = new Uint8Array(this.n * 2); b.set(this.b); this.b = b; } this.b[this.n++] = this.cur; this.cur = this.fill = 0; } } }
  zeros(n) { while (n > 24) { this.put(0, 24); n -= 24; } this.put(0, n); }
  align() { if (this.fill) this.put(0, 8 - this.fill); }
}
const comments = tags => { const list = [['TITLE', tags.title], ['ARTIST', tags.artist]].filter(t => t[1]).map(([k, v]) => utf8(`${k}=${v}`)), v = utf8(VENDOR); return join([le32(v.length), v, le32(list.length), ...list.flatMap(t => [le32(t.length), t])]); };
// Picks the simplest prediction that leaves the least behind, then stores what's left as Rice codes.
function plan(x, n) {
  let r = x.slice(0, n), best = null;
  for (let order = 0; order <= 4 && order < n; order++) {
    if (order) { const s = new Int32Array(n); for (let i = n - 1; i >= order; i--) s[i] = r[i] - r[i - 1]; r = s; }
    let sum = 0; for (let i = order; i < n; i++) sum += Math.abs(r[i]); if (!best || sum < best.sum) best = { order, sum, r };
  }
  let P = 0; while (P < 6 && n % (2 << P) === 0 && n >> (P + 1) > 32) P++; const parts = 1 << P, len = n >> P, ks = []; let bits = 0;
  for (let p = 0; p < parts; p++) { const a = p ? p * len : best.order, b = (p + 1) * len, m = b - a; let s = 0; for (let i = a; i < b; i++) s += Math.abs(best.r[i]) * 2; let k = m && s > m ? Math.floor(Math.log2(s / m)) : 0, cost = 1 / 0; for (let t = Math.max(0, k - 1); t <= Math.min(30, k + 1); t++) { let c = m * (t + 1); for (let i = a; i < b; i++) c += (best.r[i] << 1 ^ best.r[i] >> 31) >>> t; if (c < cost) { cost = c; k = t; } } ks.push(k); bits += cost + 5; }
  let flat = true; for (let i = 1; i < n && flat; i++) flat = x[i] === x[0]; return { x, ...best, P, len, ks, flat, bits: flat ? 0 : bits };
}
function subframe(w, s, n, bps) {
  if (s.flat) { w.put(0, 8); return w.put(s.x[0], bps); }
  if (s.bits >= n * bps) { w.put(2, 8); for (let i = 0; i < n; i++) w.put(s.x[i], bps); return; }
  w.put((8 | s.order) << 1, 8); for (let i = 0; i < s.order; i++) w.put(s.x[i], bps); w.put(1, 2); w.put(s.P, 4);
  s.ks.forEach((k, p) => { w.put(k, 5); for (let i = p ? p * s.len : s.order; i < (p + 1) * s.len; i++) { const u = (s.r[i] << 1 ^ s.r[i] >> 31) >>> 0; w.zeros(u >>> k); w.put(1, 1); if (k) w.put(u, k); } });
}
export function flac(ch, rate, bits = 16, tags = {}, onProgress, dither) {
  const N = 4096, n = ch[0].length, C = ch.length, s = ch.map(c => ints(c, bits, dither)), out = [], block = (type, d, last) => { const h = be32(d.length); h[0] = type | (last ? 128 : 0); return join([h, d]); };
  const info = new Bits(34); info.put(N, 16); info.put(N, 16); info.put(0, 24); info.put(0, 24); info.put(rate, 20); info.put(C - 1, 3); info.put(bits - 1, 5); info.put(Math.floor(n / 2 ** 32), 4); info.put(n % 2 ** 32 | 0, 32); for (let i = 0; i < 4; i++) info.put(0, 32);
  out.push(ascii('fLaC'), block(0, info.b), block(4, comments(tags), true));
  for (let f = 0, at = 0; at < n; f++, at += N) {
    const len = Math.min(N, n - at), w = new Bits(len * C * 3 + 64), a = plan(s[0].subarray(at, at + len), len); let subs = [[a, bits]], mode = 0;
    if (C === 2) {
      const L = s[0].subarray(at, at + len), R = s[1].subarray(at, at + len), S = new Int32Array(len), M = new Int32Array(len); for (let i = 0; i < len; i++) { S[i] = L[i] - R[i]; M[i] = L[i] + R[i] >> 1; }
      const r = plan(R, len), d = plan(S, len), m = plan(M, len), o = [[a.bits + r.bits, 1, [[a, bits], [r, bits]]], [a.bits + d.bits, 8, [[a, bits], [d, bits + 1]]], [d.bits + r.bits, 9, [[d, bits + 1], [r, bits]]], [m.bits + d.bits, 10, [[m, bits], [d, bits + 1]]]].sort((p, q) => p[0] - q[0])[0]; mode = o[1]; subs = o[2];
    }
    w.put(0xfff8, 16); w.put(len === N ? 12 : 7, 4); w.put(0, 4); w.put(mode, 4); w.put(bits === 16 ? 4 : 6, 3); w.put(0, 1);
    if (f < 128) w.put(f, 8); else { let k = f < 2048 ? 1 : f < 65536 ? 2 : 3; w.put(((0xff00 >> (k + 1)) & 255) | f >> 6 * k, 8); while (k--) w.put(128 | (f >> 6 * k & 63), 8); }
    if (len !== N) w.put(len - 1, 16); let c = 0; for (let i = 0; i < w.n; i++) c = crc8[c ^ w.b[i]]; w.put(c, 8);
    for (const [p, b] of subs) subframe(w, p, len, b); w.align(); c = 0; for (let i = 0; i < w.n; i++) c = (c << 8 ^ crc16[c >> 8 ^ w.b[i]]) & 65535; w.put(c, 16);
    out.push(w.b.slice(0, w.n)); if (f % 64 === 0) onProgress?.(at / n);
  }
  return new Blob(out, { type: 'audio/flac' });
}

// ---------- MP3 tag ----------
export function id3(tags) {
  const fr = (id, t) => { const s = new Uint8Array(3 + t.length * 2); s.set([1, 255, 254]); for (let i = 0; i < t.length; i++) { s[3 + i * 2] = t.charCodeAt(i); s[4 + i * 2] = t.charCodeAt(i) >> 8; } return join([ascii(id), be32(s.length), new Uint8Array(2), s]); };
  const b = join([['TIT2', tags.title], ['TPE1', tags.artist]].filter(t => t[1]).map(t => fr(...t))), n = b.length; return n ? join([ascii('ID3'), new Uint8Array([3, 0, 0, n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127]), b]) : b;
}

// ---------- Opus in Ogg ----------
const oggCrc = new Uint32Array(256).map((_, i) => { i <<= 24; for (let k = 0; k < 8; k++) i = i < 0 ? i << 1 ^ 0x04c11db7 : i << 1; return i; });
export function oggOpus(packets, total, channels, tags = {}, skip = 312) { // packets: [{ data, samples }] at 48 kHz
  const out = [], serial = Math.random() * 2 ** 31 | 0; let seq = 0;
  const page = (list, gran, flag) => { const lace = list.flatMap(p => [...Array(p.length / 255 | 0).fill(255), p.length % 255]), g = new Uint8Array(8); new DataView(g.buffer).setBigInt64(0, BigInt(gran), true); const pg = join([ascii('OggS'), new Uint8Array([0, flag]), g, le32(serial), le32(seq++), new Uint8Array(4), new Uint8Array([lace.length, ...lace]), ...list]); let c = 0; for (let i = 0; i < pg.length; i++) c = c << 8 ^ oggCrc[c >>> 24 ^ pg[i]]; pg.set(le32(c), 22); out.push(pg); };
  page([join([ascii('OpusHead'), new Uint8Array([1, channels, skip, skip >> 8]), le32(48000), new Uint8Array(3)])], 0, 2); page([join([ascii('OpusTags'), comments(tags)])], 0, 0);
  let list = [], lace = 0, gran = 0; packets.forEach((p, i) => { const k = (p.data.length / 255 | 0) + 1; if (list.length && (lace + k > 255 || list.length === 50)) { page(list, gran, 0); list = []; lace = 0; } list.push(p.data); lace += k; gran += p.samples; if (i === packets.length - 1) page(list, Math.min(gran, total + skip), 4); });
  return new Blob(out, { type: 'audio/ogg' });
}

// ---------- AAC in M4A ----------
export function m4a(frames, config, rate, channels, total, tags = {}) { // frames: AAC packets of 1024 samples
  const box = (t, ...p) => { const b = join(p); return join([be32(b.length + 8), ascii(t), b]); }, full = (t, ...p) => box(t, new Uint8Array(4), ...p), z = n => new Uint8Array(n), n = frames.length, size = frames.reduce((s, f) => s + f.length, 0), dur = n * 1024;
  const unity = join([be32(65536), z(12), be32(65536), z(12), be32(0x40000000)]), desc = (tag, ...p) => { const b = join(p); return join([new Uint8Array([tag, 128, 128, 128, b.length]), b]); };
  const esds = full('esds', desc(3, new Uint8Array([0, 1, 0]), desc(4, new Uint8Array([64, 21, 0, 0, 0]), be32(0), be32(Math.round(size * 8 / (dur / rate))), desc(5, config)), desc(6, new Uint8Array([2]))));
  const stsd = full('stsd', be32(1), box('mp4a', z(6), be16(1), z(8), be16(channels), be16(16), z(4), be32(rate * 65536), esds)), sizes = new Uint8Array(n * 4); frames.forEach((f, i) => sizes.set(be32(f.length), i * 4));
  const text = [['\xa9nam', tags.title], ['\xa9ART', tags.artist], ['\xa9too', VENDOR]].filter(t => t[1]).map(([k, v]) => box(k, box('data', be32(1), z(4), utf8(v)))), meta = box('udta', full('meta', full('hdlr', z(4), ascii('mdirappl'), z(9)), box('ilst', ...text)));
  const ftyp = box('ftyp', ascii('M4A '), be32(512), ascii('M4A isommp42')), moov = at => box('moov', full('mvhd', z(8), be32(rate), be32(dur), be32(65536), be16(256), z(10), unity, z(24), be32(2)),
    box('trak', box('tkhd', be32(7), z(8), be32(1), z(4), be32(dur), z(8), z(4), be16(256), z(2), unity, z(8)), box('mdia', full('mdhd', z(8), be32(rate), be32(dur), be16(0x55c4), z(2)), full('hdlr', z(4), ascii('soun'), z(12), ascii('Sound\0')),
      box('minf', full('smhd', z(4)), box('dinf', full('dref', be32(1), box('url ', be32(1)))), box('stbl', stsd, full('stts', be32(1), be32(n), be32(1024)), full('stsc', be32(1), be32(1), be32(n), be32(1)), full('stsz', be32(0), be32(n), sizes), full('stco', be32(1), be32(at)))))), meta);
  const len = moov(0).length; return new Blob([ftyp, moov(ftyp.length + len + 8), be32(size + 8), ascii('mdat'), ...frames], { type: 'audio/mp4' });
}

// ---------- Zip (nothing squeezed: audio is already packed) ----------
const crc32t = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? i >>> 1 ^ 0xedb88320 : i >>> 1; return i; });
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crc32t[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
export async function zip(files, type = 'application/zip') { // files: [{ name, blob }]
  const out = [], dir = []; let at = 0;
  for (const { name, blob } of files) { const data = new Uint8Array(await blob.arrayBuffer()), nm = utf8(name), head = join([new Uint8Array([20, 0, 0, 8, 0, 0, 0, 0, 33, 0]), le32(crc32(data)), le32(data.length), le32(data.length), new Uint8Array([nm.length, nm.length >> 8, 0, 0])]);
    out.push(ascii('PK\x03\x04'), head, nm, blob); dir.push(join([ascii('PK\x01\x02'), new Uint8Array([20, 0]), head, new Uint8Array(10), le32(at), nm])); at += 30 + nm.length + data.length; if (at > 4e9) throw new Error('too big'); }
  const d = join(dir), k = files.length; return new Blob([...out, d, ascii('PK\x05\x06'), new Uint8Array([0, 0, 0, 0, k, k >> 8, k, k >> 8]), le32(d.length), le32(at), new Uint8Array(2)], { type });
}
export async function unzip(blob) { // -> Map of name -> Blob; reads stored entries only, which is all zip() writes
  const tail = new Uint8Array(await blob.slice(-65557).arrayBuffer()), v = new DataView(tail.buffer); let e = tail.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  const size = v.getUint32(e + 12, true), at = v.getUint32(e + 16, true), d = new DataView(await blob.slice(at, at + size).arrayBuffer()), out = new Map(), txt = new TextDecoder();
  for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50;) { const nl = d.getUint16(p + 28, true), len = d.getUint32(p + 20, true), off = d.getUint32(p + 42, true), name = txt.decode(new Uint8Array(d.buffer, p + 46, nl)); if (d.getUint16(p + 10, true)) throw new Error('squeezed zip'); const h = new DataView(await blob.slice(off, off + 30).arrayBuffer()), from = off + 30 + h.getUint16(26, true) + h.getUint16(28, true); out.set(name, blob.slice(from, from + len)); p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true); }
  return out;
}
