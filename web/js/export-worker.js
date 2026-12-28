// Levels and encodes a finished mix away from the page, so the page stays smooth.
import { finish, wav, aiff, flac, oggOpus, m4a } from './encode.js';
const pack = { wav, aiff, flac };
async function modern(ch, rate, { format, kbps, tags }, tell) { // AAC and Opus use the browser's own encoder
  const opus = format === 'opus', packets = []; let desc = null, bad = null; const n = ch[0].length, C = ch.length;
  const enc = new AudioEncoder({ output: (c, meta) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); packets.push({ data, samples: Math.round((c.duration || 20000) * 48 / 1000) }); const d = meta?.decoderConfig?.description; if (d) desc = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d); }, error: e => { bad = e; } });
  enc.configure({ codec: opus ? 'opus' : 'mp4a.40.2', sampleRate: rate, numberOfChannels: C, bitrate: kbps * 1000 });
  const step = rate, tail = opus ? 4800 : 0; for (let i = 0; i < n + tail; i += step) { const len = Math.min(step, n + tail - i), d = new Float32Array(len * C); ch.forEach((c, k) => d.set(c.subarray(Math.min(n, i), Math.min(n, i + len)), k * len)); const a = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: len, numberOfChannels: C, timestamp: Math.round(i / rate * 1e6), data: d }); enc.encode(a); a.close(); while (enc.encodeQueueSize > 8 && !bad) await new Promise(r => setTimeout(r, 4)); if (bad) throw bad; tell(i / n); }
  await enc.flush(); enc.close(); if (bad) throw bad;
  const skip = desc && desc[0] === 79 ? desc[10] | desc[11] << 8 : 312; // OpusHead says how much start-up sound to drop
  return opus ? oggOpus(packets, n, C, tags, skip) : m4a(packets.map(p => p.data), desc || new Uint8Array(2), rate, C, n, tags);
}
onmessage = async ({ data: { ch, rate, opts } }) => {
  try {
    const tell = p => postMessage({ progress: Math.min(1, p) }), r = finish(ch, rate, opts), note = { gain: r.gain, limited: r.limited };
    if (opts.format === 'mp3') return postMessage({ pcm: r.ch, note }, r.ch.map(c => c.buffer)); // the MP3 worker takes it from here
    const blob = pack[opts.format] ? pack[opts.format](r.ch, rate, opts.bits, opts.tags, tell) : await modern(r.ch, rate, opts, tell);
    postMessage({ blob, note });
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
