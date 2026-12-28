importScripts('../vendor/lamejs.iife.js');
onmessage = ({ data: { ch, rate, kbps } }) => {
  const enc = new lamejs.Mp3Encoder(ch.length, rate, kbps), out = [], N = 1152 * 20;
  const i16 = f => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return o; };
  for (let i = 0; i < ch[0].length; i += N) {
    out.push(new Uint8Array(enc.encodeBuffer(...ch.map(c => i16(c.subarray(i, i + N))))));
    if (i % (N * 10) === 0) postMessage({ progress: i / ch[0].length });
  }
  out.push(new Uint8Array(enc.flush())); postMessage({ blob: new Blob(out, { type: 'audio/mpeg' }) });
};
