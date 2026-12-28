// Changes how long a sound takes without changing its pitch (WSOLA): short overlapping pieces are laid out closer
// together or further apart, and each one is nudged to where it lines up best with the piece before it.
export function stretch(ch, sr, rate) {
  const n = ch[0].length, hop = Math.round(sr * 0.04), N = hop * 2, reach = Math.round(sr * 0.014), D = 4, total = Math.max(1, Math.round(n / rate));
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N);
  const mono = new Float32Array(n); for (const c of ch) for (let i = 0; i < n; i++) mono[i] += c[i];
  const m = n / D | 0, low = new Float32Array(m); for (let i = 0; i < m; i++) { let s = 0; for (let k = 0; k < D; k++) s += mono[i * D + k]; low[i] = s; } // a small copy for the rough search
  const match = (x, len, a, b, count, step) => { // how alike the sound at a and at b are
    if (b < 0 || a < 0) return -2; const end = Math.min(count, len - a, len - b); if (end < count / 4) return -2; let xy = 0, yy = 1e-9; for (let i = 0; i < end; i += step) { const q = x[b + i]; xy += x[a + i] * q; yy += q * q; } return xy / Math.sqrt(yy);
  };
  const out = ch.map(() => new Float32Array(total)); let prev = 0;
  for (let k = -1; k * hop < total; k++) {
    const want = Math.round((k * hop + hop) * rate - hop); let at = want; // the middle of each piece stays exactly in time
    if (k >= 0) {
      const next = prev + hop; let best = -3, r = reach / D | 0, w = Math.round(want / D), nx = Math.round(next / D);
      for (let d = -r; d <= r; d++) { const v = match(low, m, nx, w + d, hop / D | 0, 1) - Math.abs(d) * 1e-7; if (v > best) { best = v; at = (w + d) * D; } }
      if (best > -2) { const mid = at; best = -3; for (let d = -D; d <= D; d++) { const v = match(mono, n, next, mid + d, hop, 3); if (v > best) { best = v; at = mid + d; } } } else at = want;
    }
    prev = at; const o = k * hop;
    for (let c = 0; c < ch.length; c++) { const x = ch[c], y = out[c]; for (let i = Math.max(0, -o, -at), e = Math.min(N, total - o, n - at); i < e; i++) y[o + i] += x[at + i] * win[i]; }
  }
  return out;
}
if (typeof self !== 'undefined' && typeof window === 'undefined' && self.postMessage) self.onmessage = ({ data: { ch, sr, rate } }) => { const out = stretch(ch, sr, rate); self.postMessage(out, out.map(c => c.buffer)); };
