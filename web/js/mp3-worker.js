importScripts('../vendor/lamejs.iife.js');
onmessage = ({ data: { left, right, rate, kbps } }) => {
  const enc = new lamejs.Mp3Encoder(2, rate, kbps), out = [], N = 1152 * 20;
  const i16 = f => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return o; };
  for (let i = 0; i < left.length; i += N) {
    out.push(new Uint8Array(enc.encodeBuffer(i16(left.subarray(i, i + N)), i16(right.subarray(i, i + N)))));
    if (i % (N * 10) === 0) postMessage({ progress: i / left.length });
  }
  out.push(new Uint8Array(enc.flush())); postMessage({ blob: new Blob(out, { type: 'audio/mpeg' }) });
};
